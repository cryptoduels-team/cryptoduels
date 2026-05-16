/**
 * Playwright globalSetup for F2-P0 Saigon variant — Phase B + player RON pre-flight.
 *
 * Extends Phase A (env vars, balance/bytecode pre-flight, chain pinning, atomic
 * env file write) with OPERATOR_ROLE check, worker spawn, 2 wallet bridges
 * (`--pk-env`), player RON balance pre-flight, and rollback on failure.
 */

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
// Relative path (not the `@cryptoduels/shared` alias) — `scripts/` is not a
// pnpm workspace member so the alias does not resolve here. Verified empirically.
import { ADDRESSES } from '../../packages/shared/src/constants/addresses';
import {
  type Address,
  createPublicClient,
  formatUnits,
  http,
  keccak256,
  stringToHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  clearPidFile,
  killGracefully,
  readPids,
  spawnDetached,
  waitForHttp,
} from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: setup orchestration trace */

const REPO_ROOT = resolve(__dirname, '..', '..');
const DEPLOYMENTS_DIR = join(REPO_ROOT, 'contracts', 'deployments', 'saigon');
const ENV_OUT_PATH = join(REPO_ROOT, '.env.integration.saigon');
const ENV_TMP_PATH = `${ENV_OUT_PATH}.tmp`;

const SAIGON_CHAIN_ID = ADDRESSES.saigon.chainId;
const SAIGON_RPC_URL_DEFAULT = 'https://saigon-testnet.roninchain.com/rpc';

/** Minimum balances required before tests run. Tuned to one full lifecycle plus headroom. */
const MIN_OPERATOR_RON = 500_000_000_000_000_000n; // 0.5 RON in wei
const MIN_PLAYER_USDC = 100_000_000n; // 100 USDC (6 decimals)
/**
 * Player RON floor: 0.1 RON covers ~10-100 txs on Saigon L2 (priority_fee floor
 * 20 gwei + small basefee). Each player signs approve+deposit per scenario
 * (~13 txs across the 4 active specs + buffer). Gap detected by run #1 — the
 * specs reverted on the first `approve()` with "gas required exceeds allowance"
 * because players had USDC but zero RON. Per engram tech-debt/saigon-e2e-player-ron-funding.
 */
const MIN_PLAYER_RON = 100_000_000_000_000_000n; // 0.1 RON in wei

const REQUIRED_PRIVATE_KEYS = [
  'PRIVATE_KEY_OPERATOR',
  'PRIVATE_KEY_PLAYER_A',
  'PRIVATE_KEY_PLAYER_B',
] as const;

/** Saigon-dedicated bridge ports (different from hardhat 8901/8902 — avoid collision). */
const BRIDGE_PORT_A = 8911;
const BRIDGE_PORT_B = 8912;
const WORKER_PORT = 8080;

interface DeploymentArtifact {
  readonly address: Address;
}

function readDeploymentAddress(name: string): Address {
  const filePath = join(DEPLOYMENTS_DIR, `${name}.json`);
  const raw = readFileSync(filePath, 'utf8');
  const artifact = JSON.parse(raw) as Partial<DeploymentArtifact>;
  if (typeof artifact.address !== 'string' || !/^0x[a-fA-F0-9]{40}$/.test(artifact.address)) {
    throw new Error(`${filePath} missing valid "address" field`);
  }
  return artifact.address as Address;
}

function assertEnvVar(name: string): string {
  const value = process.env[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(
      `Missing ${name}. Populate .env.integration.saigon at the repo root (see .env.integration.saigon.example) and source it before running pnpm test:e2e:integration:saigon.`,
    );
  }
  return value;
}

/**
 * Verify the deployment JSON address matches `ADDRESSES.{chain}` from the shared
 * single-source-of-truth. Drift between the two = silent fund-loss risk per
 * `packages/shared/src/constants/addresses.ts` header note. Abort early with a
 * specific message instead of letting tests run against the wrong contracts.
 */
function assertAddressMatch(
  label: string,
  propertyKey: 'vault' | 'gameResolver',
  fromDeploy: Address,
  fromShared: Address,
): void {
  if (fromDeploy.toLowerCase() !== fromShared.toLowerCase()) {
    throw new Error(
      `Drift detected: ${label} in deployments/saigon/ (${fromDeploy}) != ADDRESSES.saigon.${propertyKey} (${fromShared}). Update packages/shared/src/constants/addresses.ts OR re-deploy.`,
    );
  }
}

function deriveAddress(pkVarName: string): Address {
  const pk = assertEnvVar(pkVarName);
  if (!pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(`${pkVarName} must be a 0x-prefixed 32-byte hex string (66 chars).`);
  }
  return privateKeyToAccount(pk as `0x${string}`).address;
}

/**
 * Pre-flight: operator address holds OPERATOR_ROLE on the deployed Vault.
 * Catches "wrong pk" class early — otherwise every createDuel would revert and
 * tests burn minutes on phantom VRF errors. OPERATOR_ROLE = keccak256("OPERATOR_ROLE").
 */
async function assertOperatorRole(
  client: ReturnType<typeof createPublicClient>,
  vault: Address,
  operatorAddress: Address,
): Promise<void> {
  const OPERATOR_ROLE = keccak256(stringToHex('OPERATOR_ROLE'));
  const hasRoleAbi = [
    {
      inputs: [
        { name: 'role', type: 'bytes32' },
        { name: 'account', type: 'address' },
      ],
      name: 'hasRole',
      outputs: [{ type: 'bool' }],
      stateMutability: 'view',
      type: 'function',
    },
  ] as const;

  const hasRole = (await client.readContract({
    address: vault,
    abi: hasRoleAbi,
    functionName: 'hasRole',
    args: [OPERATOR_ROLE, operatorAddress],
  })) as boolean;

  if (!hasRole) {
    throw new Error(
      `PRIVATE_KEY_OPERATOR (${operatorAddress}) does NOT hold OPERATOR_ROLE on Vault ${vault}. ` +
        'Either the operator pk is wrong, or grant the role via DEFAULT_ADMIN_ROLE before running tests.',
    );
  }
}

async function rollbackOnFailure(): Promise<void> {
  for (const { pid } of readPids()) {
    await killGracefully(pid, 1000);
  }
}

/** Probe wallet-bridge with POST eth_chainId — distinguishes broken from ECONNREFUSED. */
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
      if (res.ok) {
        const json = (await res.json()) as { result?: string };
        if (json.result !== undefined) return;
      }
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`wallet-bridge :${port} not responding after 30s (last: ${String(lastError)})`);
}

export default async function globalSetupSaigon(): Promise<void> {
  console.log('[globalSetup.saigon] starting F2-P0 Saigon variant pre-flight');
  clearPidFile();

  try {
    // 1. Read deployment addresses and assert they match the shared SSoT.
    const vaultAddress = readDeploymentAddress('CryptoDuelsVault');
    const resolverAddress = readDeploymentAddress('GameResolver');
    const sharedSaigon = ADDRESSES.saigon;
    if (sharedSaigon.vault === undefined || sharedSaigon.gameResolver === undefined) {
      throw new Error(
        'ADDRESSES.saigon.vault or .gameResolver is undefined in packages/shared. Populate after Saigon deploy.',
      );
    }
    assertAddressMatch('Vault', 'vault', vaultAddress, sharedSaigon.vault);
    assertAddressMatch('GameResolver', 'gameResolver', resolverAddress, sharedSaigon.gameResolver);
    const usdcAddress = sharedSaigon.usdc;
    const vrfAddress = sharedSaigon.vrf;
    console.log(`[globalSetup.saigon] vault    = ${vaultAddress}`);
    console.log(`[globalSetup.saigon] resolver = ${resolverAddress}`);
    console.log(`[globalSetup.saigon] usdc     = ${usdcAddress}`);
    console.log(`[globalSetup.saigon] vrf      = ${vrfAddress}`);

    // 2. Validate private key env vars (fails loud).
    for (const name of REQUIRED_PRIVATE_KEYS) {
      assertEnvVar(name);
    }
    const operatorAddress = deriveAddress('PRIVATE_KEY_OPERATOR');
    const playerAAddress = deriveAddress('PRIVATE_KEY_PLAYER_A');
    const playerBAddress = deriveAddress('PRIVATE_KEY_PLAYER_B');
    console.log(`[globalSetup.saigon] operator = ${operatorAddress}`);
    console.log(`[globalSetup.saigon] playerA  = ${playerAAddress}`);
    console.log(`[globalSetup.saigon] playerB  = ${playerBAddress}`);

    // 3. Pre-flight: chain pinning + balances + bytecode + OPERATOR_ROLE.
    const rpcUrl = process.env.SAIGON_RPC_URL ?? SAIGON_RPC_URL_DEFAULT;
    const client = createPublicClient({
      chain: {
        id: SAIGON_CHAIN_ID,
        name: 'Ronin Saigon Testnet',
        nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
        rpcUrls: { default: { http: [rpcUrl] } },
      },
      transport: http(rpcUrl),
    });

    const onChainId = await client.getChainId();
    if (onChainId !== SAIGON_CHAIN_ID) {
      throw new Error(
        `SAIGON_RPC_URL returned chainId ${onChainId}, expected ${SAIGON_CHAIN_ID}. Refusing to continue — wrong-chain reads would invalidate pre-flight and risk signing against the wrong network.`,
      );
    }

    const erc20BalanceOfAbi = [
      {
        inputs: [{ name: 'account', type: 'address' }],
        name: 'balanceOf',
        outputs: [{ type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
      },
    ] as const;

    const [operatorRon, playerARon, playerBRon, playerAUsdc, playerBUsdc, vaultBytecode] = await Promise.all([
      client.getBalance({ address: operatorAddress }),
      client.getBalance({ address: playerAAddress }),
      client.getBalance({ address: playerBAddress }),
      client.readContract({
        address: usdcAddress,
        abi: erc20BalanceOfAbi,
        functionName: 'balanceOf',
        args: [playerAAddress],
      }),
      client.readContract({
        address: usdcAddress,
        abi: erc20BalanceOfAbi,
        functionName: 'balanceOf',
        args: [playerBAddress],
      }),
      client.getCode({ address: vaultAddress }),
    ]);

    if (operatorRon < MIN_OPERATOR_RON) {
      throw new Error(
        `Operator RON balance ${formatUnits(operatorRon, 18)} < required ${formatUnits(MIN_OPERATOR_RON, 18)}. Top up via Ronin faucet.`,
      );
    }
    if (playerAUsdc < MIN_PLAYER_USDC) {
      throw new Error(
        `PlayerA USDC balance ${formatUnits(playerAUsdc, 6)} < required ${formatUnits(MIN_PLAYER_USDC, 6)}. Fund via test USDC faucet.`,
      );
    }
    if (playerBUsdc < MIN_PLAYER_USDC) {
      throw new Error(
        `PlayerB USDC balance ${formatUnits(playerBUsdc, 6)} < required ${formatUnits(MIN_PLAYER_USDC, 6)}. Fund via test USDC faucet.`,
      );
    }
    if (playerARon < MIN_PLAYER_RON) {
      throw new Error(
        `PlayerA RON balance ${formatUnits(playerARon, 18)} < required ${formatUnits(MIN_PLAYER_RON, 18)}. Players sign their own approve/deposit/withdraw — they MUST hold RON for gas. Top up from operator wallet or Ronin faucet.`,
      );
    }
    if (playerBRon < MIN_PLAYER_RON) {
      throw new Error(
        `PlayerB RON balance ${formatUnits(playerBRon, 18)} < required ${formatUnits(MIN_PLAYER_RON, 18)}. Players sign their own approve/deposit/withdraw — they MUST hold RON for gas. Top up from operator wallet or Ronin faucet.`,
      );
    }
    if (!vaultBytecode || vaultBytecode === '0x') {
      console.warn(
        `[globalSetup.saigon] WARN: Vault at ${vaultAddress} has no bytecode on Saigon. Likely drift between deployments/saigon/ and main HEAD — consider re-deploy. Continuing so the smoke spec surfaces the failure explicitly.`,
      );
    }

    // 3a. Pre-flight: OPERATOR_ROLE check — surfaces auth mismatches before
    // any createDuel attempt. Catches the "wrong pk" class of bugs cheaply.
    await assertOperatorRole(client, vaultAddress, operatorAddress);

    console.log(
      `[globalSetup.saigon] pre-flight OK · operator=${formatUnits(operatorRon, 18)} RON · A=${formatUnits(playerAUsdc, 6)} USDC + ${formatUnits(playerARon, 18)} RON · B=${formatUnits(playerBUsdc, 6)} USDC + ${formatUnits(playerBRon, 18)} RON · operator has OPERATOR_ROLE`,
    );

    // 4. Write `.env.integration.saigon` atomically (tmp + rename).
    // SECURITY: pks are intentionally NOT persisted here — operator pk reaches
    // the worker via spawn `env:` (memory-only), player pks via bridge --pk-env.
    const operatorPk = assertEnvVar('PRIVATE_KEY_OPERATOR');
    const envLines = [
      '# F2-P0 Saigon integration — written by global-setup.saigon.ts',
      '# NOTE: Private keys are intentionally NOT written here. Operator pk reaches',
      '# the worker via spawn env: option; player pks reach bridges via --pk-env.',
      `SAIGON_VAULT_ADDRESS=${vaultAddress}`,
      `SAIGON_USDC_ADDRESS=${usdcAddress}`,
      `SAIGON_RESOLVER_ADDRESS=${resolverAddress}`,
      `SAIGON_OPERATOR_ADDRESS=${operatorAddress}`,
      `SAIGON_PLAYER_A_ADDRESS=${playerAAddress}`,
      `SAIGON_PLAYER_B_ADDRESS=${playerBAddress}`,
      `SAIGON_RPC_URL=${rpcUrl}`,
      `SAIGON_CHAIN_ID=${SAIGON_CHAIN_ID}`,
      '',
      '# Worker config — points at Saigon real (OPERATOR_PRIVATE_KEY via env: at spawn)',
      `PORT=${WORKER_PORT}`,
      `CHAIN_ID=${SAIGON_CHAIN_ID}`,
      `RONIN_RPC_URL=${rpcUrl}`,
      `VAULT_ADDRESS=${vaultAddress}`,
      `USDC_ADDRESS=${usdcAddress}`,
      `VRF_ADDRESS=${vrfAddress}`,
      'NODE_ENV=test',
      '',
      '# Wallet bridges (Saigon ports, distinct from hardhat 8901/8902)',
      `WALLET_BRIDGE_PORT_A=${BRIDGE_PORT_A}`,
      `WALLET_BRIDGE_PORT_B=${BRIDGE_PORT_B}`,
      '',
    ];
    const envContent = envLines.join('\n');
    writeFileSync(ENV_TMP_PATH, envContent, 'utf8');
    renameSync(ENV_TMP_PATH, ENV_OUT_PATH);
    for (const line of envLines) {
      const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
      if (match) process.env[match[1]] = match[2];
    }

    // 5. Spawn 2 wallet bridges with --pk-env (no key in argv). Use shell:true
    // on Windows so the pnpm exec wrapper resolves correctly; non-windows uses
    // direct spawn.
    console.log('[globalSetup.saigon] spawning wallet bridges...');
    const spawnBridge = (
      port: number,
      pkEnvVar: string,
      label: 'wallet-bridge-A' | 'wallet-bridge-B',
    ): void => {
      spawnDetached(
        label,
        'pnpm',
        [
          'exec',
          'tsx',
          join(REPO_ROOT, 'scripts', 'e2e-integration', 'wallet-bridge.ts'),
          '--port',
          String(port),
          '--pk-env',
          pkEnvVar,
          '--rpc-url',
          rpcUrl,
          '--chain-id',
          String(SAIGON_CHAIN_ID),
        ],
        { cwd: REPO_ROOT },
      );
    };
    spawnBridge(BRIDGE_PORT_A, 'PRIVATE_KEY_PLAYER_A', 'wallet-bridge-A');
    spawnBridge(BRIDGE_PORT_B, 'PRIVATE_KEY_PLAYER_B', 'wallet-bridge-B');
    await probeBridge(BRIDGE_PORT_A); // POST handshake — see probeBridge docs
    await probeBridge(BRIDGE_PORT_B);

    // 6. Spawn worker. --env-file for non-secret config; OPERATOR_PRIVATE_KEY
    // injected via `env:` (memory-only, never persisted). /healthz signals ready.
    console.log('[globalSetup.saigon] spawning worker...');
    const workerDir = join(REPO_ROOT, 'apps', 'worker');
    spawnDetached(
      'worker',
      'pnpm',
      ['exec', 'tsx', `--env-file=${ENV_OUT_PATH}`, 'src/index.ts'],
      {
        cwd: workerDir,
        env: { ...process.env, OPERATOR_PRIVATE_KEY: operatorPk },
      },
    );
    await waitForHttp(`http://localhost:${WORKER_PORT}/healthz`, 60_000);
    console.log('[globalSetup.saigon] worker ready');

    console.log('[globalSetup.saigon] DONE — env written, worker + bridges up, ready for specs');
  } catch (err) {
    console.error('[globalSetup.saigon] FAILED, rolling back...', err);
    await rollbackOnFailure();
    throw err;
  }
}
