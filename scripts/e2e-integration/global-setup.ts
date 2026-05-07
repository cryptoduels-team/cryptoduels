/**
 * Playwright globalSetup for F2-P0 integration tests.
 *
 * Orchestrates the local stack:
 *   1. Spawns `hardhat node` detached on :8545
 *   2. Waits for RPC ready
 *   3. Deploys MockUSDC + MockVRFCoordinator + GameResolver + Vault
 *   4. Mints 1000 USDC to player A and player B
 *   5. Spawns VRF bot listening on RandomnessRequested
 *   6. Spawns two wallet bridges (:8901 PA, :8902 PB)
 *   7. Writes addresses + ports into `.env.integration` at repo root
 *   8. Tracks all child PIDs in /tmp/cryptoduels-e2e-integration.pids
 *
 * On any failure, attempts cleanup and rethrows.
 */

import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deployStack } from './lib/deploy-stack';
import {
  clearPidFile,
  killGracefully,
  readPids,
  spawnDetached,
  waitForHttp,
  waitForRpc,
} from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: setup orchestration trace */

const RPC_URL = 'http://localhost:8545';
const REPO_ROOT = resolve(__dirname, '..', '..');

// Operator pk = hardhat #2 (matches OPERATOR_ADDR in deploy-stack).
const OPERATOR_PK =
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a';

// Player keys (must match wallet-mock.ts).
const PLAYER_A_PK =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const PLAYER_B_PK =
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';

async function probeBridge(port: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://localhost:${port}/rpc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', id: 1 }),
      });
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`wallet-bridge :${port} not responding after 30s (last: ${String(lastError)})`);
}

async function rollbackOnFailure(): Promise<void> {
  for (const { pid } of readPids()) {
    await killGracefully(pid, 1000);
  }
}

export default async function globalSetup(): Promise<void> {
  console.log('[globalSetup] starting F2-P0 integration stack');
  clearPidFile();

  try {
    // 1. hardhat node — `--hostname 0.0.0.0` so it accepts both IPv4 and
    // IPv6 localhost resolutions (Chromium prefers ::1 on Windows).
    console.log('[globalSetup] spawning hardhat node...');
    spawnDetached(
      'hardhat-node',
      'pnpm',
      ['exec', 'hardhat', 'node', '--hostname', '0.0.0.0'],
      { cwd: join(REPO_ROOT, 'contracts') },
    );
    await waitForRpc(RPC_URL, 30_000);
    console.log('[globalSetup] hardhat node ready');

    // 2. Deploy stack
    const addresses = await deployStack();

    // 3. VRF bot
    console.log('[globalSetup] spawning VRF bot...');
    spawnDetached('vrf-bot', 'pnpm', [
      'exec',
      'tsx',
      join(REPO_ROOT, 'scripts', 'e2e-integration', 'vrf-bot.ts'),
      '--vrf',
      addresses.vrf,
      '--pk',
      OPERATOR_PK,
    ], {
      cwd: REPO_ROOT,
    });

    // 4. Wallet bridges (player A and player B). Direct tsx invocation
    // matches what worked for the worker spawn — bypasses pnpm exec shell
    // wrapping that swallows child stdout on Windows.
    console.log('[globalSetup] spawning wallet bridges...');
    const tsxBridge = (port: string, pk: string, label: 'wallet-bridge-A' | 'wallet-bridge-B') => {
      spawnDetached(
        label,
        'pnpm',
        [
          'exec',
          'tsx',
          join(REPO_ROOT, 'scripts', 'e2e-integration', 'wallet-bridge.ts'),
          '--port',
          port,
          '--pk',
          pk,
        ],
        { cwd: REPO_ROOT },
      );
    };
    tsxBridge('8901', PLAYER_A_PK, 'wallet-bridge-A');
    tsxBridge('8902', PLAYER_B_PK, 'wallet-bridge-B');

    // Wait for bridges to actually be listening, not just spawned.
    // POST eth_chainId — distinguishes "server up" (200) from timeout
    // (throws). A swallowed catch would silently let setup continue with
    // a dead bridge.
    await probeBridge(8901);
    await probeBridge(8902);

    // 4.5 Write env file (worker reads from this, then we spawn it)
    const envPath = join(REPO_ROOT, '.env.integration');
    const env = [
      '# F2-P0 integration stack — written by globalSetup',
      `VAULT_ADDRESS=${addresses.vault}`,
      `USDC_ADDRESS=${addresses.usdc}`,
      `VRF_ADDRESS=${addresses.vrf}`,
      `RESOLVER_ADDRESS=${addresses.resolver}`,
      `FEE_RON_ADDRESS=${addresses.feeRon}`,
      `FEE_TREASURY_ADDRESS=${addresses.feeTreasury}`,
      `FEE_OPS_ADDRESS=${addresses.feeOps}`,
      `OPERATOR_ADDRESS=${addresses.operator}`,
      `DEPLOYER_ADDRESS=${addresses.deployer}`,
      '',
      '# Worker config — points to local stack',
      `RONIN_RPC_URL=${RPC_URL}`,
      `OPERATOR_PRIVATE_KEY=${OPERATOR_PK}`,
      `CHAIN_ID=31337`,
      'NODE_ENV=test',
      '',
      '# Wallet bridges',
      'WALLET_BRIDGE_PORT_A=8901',
      'WALLET_BRIDGE_PORT_B=8902',
      '',
    ].join('\n');
    writeFileSync(envPath, env, 'utf8');

    // Load env into process so tests reading from process.env see them
    for (const line of env.split('\n')) {
      const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
      if (match) process.env[match[1]] = match[2];
    }

    // 5. Spawn worker — env file is now in place, worker reads it via
    // tsx --env-file. Done here (NOT in webServer) to avoid deadlock:
    // the worker depends on globalSetup output, so it cannot live in
    // webServer (which runs in parallel with globalSetup).
    //
    // We invoke tsx directly from the worker dir to avoid the pnpm CLI
    // wrapper hiding child stdout on Windows shell:true mode.
    console.log('[globalSetup] spawning worker...');
    const workerDir = join(REPO_ROOT, 'apps', 'worker');
    spawnDetached(
      'worker',
      'pnpm',
      ['exec', 'tsx', `--env-file=${envPath}`, 'src/index.ts'],
      { cwd: workerDir },
    );
    await waitForHttp('http://localhost:8080/healthz', 60_000);
    console.log('[globalSetup] worker ready');

    console.log('[globalSetup] DONE — stack ready');
  } catch (err) {
    console.error('[globalSetup] FAILED, rolling back...', err);
    await rollbackOnFailure();
    throw err;
  }
}
