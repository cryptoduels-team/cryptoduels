/**
 * Playwright globalSetup for F2-P0 Saigon variant — Phase B + player RON pre-flight.
 *
 * Extends Phase A (env vars, balance/bytecode pre-flight, chain pinning, atomic
 * env file write) with OPERATOR_ROLE check, worker spawn, 2 wallet bridges
 * (`--pk-env`), player RON balance pre-flight, and rollback on failure.
 */

import { randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { type Address, createPublicClient, formatUnits, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
// Relative path (not the `@cryptoduels/shared` alias) — `scripts/` is not a
// pnpm workspace member so the alias does not resolve here. Verified empirically.
import { ADDRESSES } from '../../packages/shared/src/constants/addresses';
import { writeSaigonEnv } from './lib/saigon-env';
import { fundBot } from './lib/bot-funding';
import {
  assertOperatorRole,
  recoverStuckFixtures,
  recoverStuckQueueEntries,
} from './lib/saigon-preflight-recovery';
import {
  clearPidFile,
  ensurePortFree,
  killGracefully,
  readPids,
  spawnDetached,
  waitForHttp,
} from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: setup orchestration trace */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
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

function readPk(pkVarName: string): `0x${string}` {
  const pk = assertEnvVar(pkVarName);
  if (!pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(`${pkVarName} must be a 0x-prefixed 32-byte hex string (66 chars).`);
  }
  return pk as `0x${string}`;
}

function deriveAddress(pkVarName: string): Address {
  const pk = assertEnvVar(pkVarName);
  if (!pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(`${pkVarName} must be a 0x-prefixed 32-byte hex string (66 chars).`);
  }
  return privateKeyToAccount(pk as `0x${string}`).address;
}

async function rollbackOnFailure(): Promise<void> {
  for (const { pid } of readPids()) {
    await killGracefully(pid, 1000);
  }
}

/** Probe wallet-bridge with POST eth_chainId — distinguishes broken from ECONNREFUSED. */
async function probeBridge(port: number, authToken: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (authToken) headers['authorization'] = `Bearer ${authToken}`;
      const res = await fetch(`http://localhost:${port}/rpc`, {
        method: 'POST',
        headers,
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
    const operatorPk = readPk('PRIVATE_KEY_OPERATOR');
    const playerAPk = readPk('PRIVATE_KEY_PLAYER_A');
    const playerBPk = readPk('PRIVATE_KEY_PLAYER_B');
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

    const [operatorRon, playerARon, playerBRon, playerAUsdc, playerBUsdc, vaultBytecode] =
      await Promise.all([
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


    // 3b. Self-healing: free fixture players left `inDuel` by a dropped/late VRF
    // callback from a prior run, else createDuel reverts PlayerInDuel and poisons
    // the whole run (engram tech-debt/saigon-e2e/stuck-duel-recovery; reuses PR #480).
    await recoverStuckFixtures({
      publicClient: client,
      operatorPk: operatorPk as `0x${string}`,
      chainId: SAIGON_CHAIN_ID,
      rpcUrl,
      vault: vaultAddress,
      playerAddresses: [playerAAddress, playerBAddress],
      log: (m: string) => console.log(`[globalSetup.saigon] recovery: ${m}`),
    });

    // 3c. KG-5 preflight: sweep live queue entries left by any prior run —
    // an escrowed entry shifts every later balance-window assertion (v18:
    // loser delta 0n, W2 +1M phantom return inside the window).
    await recoverStuckQueueEntries({
      publicClient: client,
      playerPks: [playerAPk, playerBPk],
      chainId: SAIGON_CHAIN_ID,
      rpcUrl,
      vault: vaultAddress,
      log: (m: string) => console.log(`[globalSetup.saigon] queue-cleanup: ${m}`),
    });

    // 3d. Bot funding (constitution #8 parity): when PRIVATE_KEY_BOT is set,
    // derive its address, top up RON from the operator and escrow the tier-1
    // stake — the bot must be able to SETTLE the pairing for an offer to fire.
    const botPk = process.env.PRIVATE_KEY_BOT;
    let botAddress: Address | undefined;
    if (botPk?.startsWith('0x') && botPk.length === 66) {
      botAddress = privateKeyToAccount(botPk as `0x${string}`).address;
      await fundBot({
        publicClient: client,
        operatorPk: operatorPk,
        botPk: botPk as `0x${string}`,
        chainId: SAIGON_CHAIN_ID,
        rpcUrl,
        vault: vaultAddress,
        usdc: usdcAddress,
        log: (m: string) => console.log(`[globalSetup.saigon] bot: ${m}`),
      });
      console.log(`[globalSetup.saigon] bot = ${botAddress} (enabled)`);
    } else {
      console.log('[globalSetup.saigon] bot disabled — PRIVATE_KEY_BOT not set');
    }

    // 4. Write `.env.integration.saigon` + hydrate process.env. Env contract
    // (incl. SIWE_DOMAINS fix + diagnostics) lives in lib/saigon-env.ts (unit-tested).
    writeSaigonEnv(
      {
        repoRoot: REPO_ROOT,
        vaultAddress,
        usdcAddress,
        resolverAddress,
        operatorAddress,
        playerAAddress,
        playerBAddress,
        vrfAddress,
        rpcUrl,
        chainId: SAIGON_CHAIN_ID,
        workerPort: WORKER_PORT,
        bridgePortA: BRIDGE_PORT_A,
        bridgePortB: BRIDGE_PORT_B,
        botAddress,
      },
      ENV_OUT_PATH,
      ENV_TMP_PATH,
    );

    // Generate a fresh 32-byte hex auth token for this test run. The token is
    // passed to the wallet-bridge processes via --auth-token CLI arg AND
    // BRIDGE_AUTH_TOKEN env var (defense-in-depth — both paths are accepted).
    // Appended to the env file so test workers (which read process.env) see it.
    const authToken = randomBytes(32).toString('hex');
    process.env.BRIDGE_AUTH_TOKEN = authToken;
    appendFileSync(ENV_OUT_PATH, `\nBRIDGE_AUTH_TOKEN=${authToken}\n`, 'utf8');
    console.log('[globalSetup.saigon] bridge auth token generated and written to env file');

    // 5. Spawn 2 wallet bridges with --pk-env (no key in argv). Use shell:true
    // on Windows so the pnpm exec wrapper resolves correctly; non-windows uses
    // direct spawn.
    // Port guard: reap orphans from a prior interrupted run. Else our spawn hits
    // EADDRINUSE and dies while waitForHttp is fooled by the zombie's 200 → false
    // ready (engram saigon-e2e/matchmaking-siwe-domains). Ports are harness-dedicated.
    await Promise.all([WORKER_PORT, BRIDGE_PORT_A, BRIDGE_PORT_B].map((p) => ensurePortFree(p)));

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
          '--auth-token',
          authToken,
        ],
        {
          cwd: REPO_ROOT,
          // Pass via env as well (defense-in-depth: bridge accepts both paths).
          env: {
            ...process.env,
            BRIDGE_AUTH_TOKEN: authToken,
            // Forward crashes to a durable file: the detached shell wrapper
            // swallows stdout (engram lib/log-tee), so a bridge that dies
            // between probeBridge-OK and the first test hit was invisible —
            // the exact 'bridge unreachable' flake of the CDP series.
            WALLET_BRIDGE_LOG_FILE: join(
              REPO_ROOT,
              'apps',
              'worker',
              label === 'wallet-bridge-A' ? '.wallet-bridge-a.log' : '.wallet-bridge-b.log',
            ),
          },
        },
      );
    };
    spawnBridge(BRIDGE_PORT_A, 'PRIVATE_KEY_PLAYER_A', 'wallet-bridge-A');
    spawnBridge(BRIDGE_PORT_B, 'PRIVATE_KEY_PLAYER_B', 'wallet-bridge-B');
    await probeBridge(BRIDGE_PORT_A, authToken); // POST handshake — see probeBridge docs
    await probeBridge(BRIDGE_PORT_B, authToken);

    // 6. Spawn worker — only when the harness owns it.
    // This setup starts its own worker, which needs a local Redis. When the UI is
    // pointed at a worker deployed elsewhere, a second one would put two processes
    // against the same vault and would fail for lack of Redis.
    //
    // "Remote" is decided by the same rule the CSP already uses in
    // apps/web/src/security/csp/csp.ts: a socket whose origin is not local. A test
    // on the scheme alone gets both edge cases wrong — `wss://localhost` is local,
    // and `ws://10.0.0.5` is not.
    const wsOverride = process.env.E2E_WORKER_WS_URL;
    const isRemoteWorker =
      typeof wsOverride === 'string' && /^wss?:\/\/(?!localhost|127\.0\.0\.1)/.test(wsOverride);

    if (isRemoteWorker) {
      console.log(
        `[globalSetup.saigon] E2E_WORKER_WS_URL=${wsOverride} — skipping local worker spawn (remote harness)`,
      );
    } else {
      console.log('[globalSetup.saigon] spawning worker...');
      const workerDir = join(REPO_ROOT, 'apps', 'worker');
      const workerChild = spawnDetached(
        'worker',
        'pnpm',
        ['exec', 'tsx', `--env-file=${ENV_OUT_PATH}`, 'src/index.ts'],
        {
          cwd: workerDir,
          env: {
            ...process.env,
            OPERATOR_PRIVATE_KEY: operatorPk,
            // Bot pk reaches the worker memory-only, same trust chain as the
            // operator key (env file is secret-free by design).
            ...(botAddress !== undefined ? { BOT_PRIVATE_KEY: botPk as `0x${string}` } : {}),
          },
        },
      );
      await waitForHttp(`http://localhost:${WORKER_PORT}/healthz`, 60_000);
      // Liveness backstop: confirm OUR worker answers /healthz, not a surviving
      // zombie. If the wrapper already exited, the spawn lost the port race — fail loud.
      await new Promise((r) => setTimeout(r, 500));
      if (workerChild.exitCode !== null) {
        throw new Error(
          `Worker exited (code ${workerChild.exitCode}) yet :${WORKER_PORT}/healthz answered — ` +
            `a process other than our spawn owns the port. Run \`netstat -ano | findstr :${WORKER_PORT}\` ` +
            'and kill the orphan, then re-run.',
        );
      }
      console.log('[globalSetup.saigon] worker ready');
    }

    console.log('[globalSetup.saigon] DONE — env written, worker + bridges up, ready for specs');
  } catch (err) {
    console.error('[globalSetup.saigon] FAILED, rolling back...', err);
    await rollbackOnFailure();
    throw err;
  }
}
