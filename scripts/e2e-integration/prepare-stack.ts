/**
 * Stack preparation for F2-P0 hardhat integration tests.
 *
 * Runs from `start-frontend.mjs` BEFORE `next dev` is spawned. The reason this
 * lives here (and not in `globalSetup.ts`) is Playwright's execution order:
 * webServer is launched FIRST, the runner waits for `webServer.url` to be
 * reachable, and ONLY THEN runs globalSetup. If globalSetup were responsible
 * for writing the deploy addresses to disk, `next dev` would compile with
 * empty `NEXT_PUBLIC_USDC_ADDRESS` / `NEXT_PUBLIC_VAULT_ADDRESS` and the
 * deposit UI would be permanently broken inside the integration browser
 * (engram-#1099 root cause).
 *
 * Steps:
 *   1. Spawn `hardhat node` detached (tracked in PID file for globalTeardown)
 *   2. Wait for RPC ready
 *   3. Deploy MockUSDC + MockVRFCoordinator + GameResolver + Vault + mints
 *   4. Write `.env.integration` with deploy addresses + worker config
 *
 * globalSetup detects the existing env file and skips this work, only doing
 * VRF bot / wallet bridges / worker spawn (which legitimately need to run
 * after webServer is ready).
 */

import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployStack } from './lib/deploy-stack';
import { clearPidFile, spawnDetached, waitForRpc } from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: prepare-stack progress trace */

const RPC_URL = 'http://127.0.0.1:8545';
// ESM: the root package.json declares `"type": "module"`, so tsx runs this file as
// an ES module, where `__dirname` does not exist. Anchoring on `import.meta.url`
// keeps the root derived from this file rather than from `process.cwd()`.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// @security WELL-KNOWN hardhat default account #2 private key. NOT a real
// secret — published in hardhat docs and used by every hardhat-based dev
// stack on the planet. Mirrors globalSetup.ts so the worker spawned later
// authenticates with the same key the vault was initialized for. Has zero
// value outside the ephemeral local hardhat node spawned for tests.
const OPERATOR_PK_HARDHAT_WELL_KNOWN =
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a';

async function main(): Promise<void> {
  console.log('[prepare-stack] starting F2-P0 deploy phase');
  clearPidFile();

  // 1. hardhat node — bound to 127.0.0.1. An earlier `--hostname 0.0.0.0`
  //     claimed "IPv4+IPv6 localhost", but 0.0.0.0 is IPv4-only: Node >=17
  //     resolves localhost verbatim and can return ::1 first, so the worker and
  //     the vrf-bot could not reach the node. Every client URL is pinned to
  //     127.0.0.1 as well, so no name resolution takes part.
  // can kill it cleanly regardless of which process spawned it.
  console.log('[prepare-stack] spawning hardhat node...');
  spawnDetached('hardhat-node', 'pnpm', ['exec', 'hardhat', 'node', '--hostname', '127.0.0.1'], {
    cwd: join(REPO_ROOT, 'contracts'),
  });
  await waitForRpc(RPC_URL, 30_000);
  console.log('[prepare-stack] hardhat node ready');

  // 2. Deploy stack — same call globalSetup used to do. Returns the addresses
  // we need to write to the env file.
  const addresses = await deployStack();

  // 3. Write env file. Contains BOTH deploy addresses (consumed by Next.js
  // via remap to NEXT_PUBLIC_* in start-frontend.mjs) and worker config
  // (consumed by globalSetup when it spawns the worker with --env-file).
  const envPath = join(REPO_ROOT, '.env.integration');
  const env = [
    '# F2-P0 integration stack — written by prepare-stack.ts',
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
    // The worker treats an empty REDIS_URL as "no Redis" (`bootstrap.ts:112`): with no
    // value here the integration worker ran with `redis = null`, so locks, queues,
    // dedup and rate limiting were never exercised end to end. Point it at the local
    // Memurai (`node scripts/dev/redis-local.mjs start`), which is loopback-only and
    // disposable — never at the Railway instance.
    `REDIS_URL=${process.env.INTEGRATION_REDIS_URL ?? 'redis://127.0.0.1:6379'}`,
    `OPERATOR_PRIVATE_KEY=${OPERATOR_PK_HARDHAT_WELL_KNOWN}`,
    `CHAIN_ID=31337`,
    'NODE_ENV=test',
    // SIWE auth domain — frontend signs with `window.location.host` which
    // resolves to `localhost:3000` under `next start` in integration. Without
    // this override the worker's `siweDomains` default
    // (`cryptoduels.gg,www.cryptoduels.gg,preview.cryptoduels.gg`, exact hosts)
    // rejects the message → `auth:failed` → close → reconnect loop, the
    // "Conectando al servidor…" symptom of engram #1703.
    'SIWE_DOMAINS=localhost:3000',
    // Verbose SIWE auth log — integration-only debug flag. Exposes which check
    // failed (nonce/sig/domain/chain/uri/expiration) in `auth:failed` payload
    // so spec 03 cascade can be diagnosed when the SIWE_DOMAINS fix alone is
    // not enough (engram #1707). The verifier double-guards this against
    // `nodeEnv === 'production'` — even with the flag on, prod stays uniform.
    'SIWE_VERBOSE_AUTH_LOG=true',
    // Worker log file mirror — Playwright's globalSetup does NOT reliably
    // forward the worker child's stdout to the test reporter (engram #1707).
    // With this file path set, every structured log line is appended to disk
    // (in addition to stdout). The integration test runner can then tail
    // `apps/worker/.worker-diag.log` to inspect SIWE `auth:failed` verbose
    // payloads and other worker-side diagnostics that would otherwise be invisible.
    //
    // Path MUST be inside the worker's cwd (`apps/worker/`) because the worker
    // is spawned with `cwd: workerDir` in global-setup.ts and `logger.ts`
    // enforces path containment (`isInsideRoot(resolved, process.cwd())`) for
    // security. A path at REPO_ROOT was rejected silently as `path_outside_safe_roots`,
    // disabling the tee and leaving spec-03 cascade diagnostics blind (Layer 17).
    `WORKER_LOG_FILE=${join(REPO_ROOT, 'apps', 'worker', '.worker-diag.log').replace(/\\/g, '/')}`,
    // VRF bot + wallet bridges stdout tee — Windows stdio pipe is unreliable
    // through the `shell: true + detached: true` cmd.exe wrapper used by
    // spawnDetached, so each sidecar auto-tees via `installLogTee()` (see
    // `lib/log-tee.ts`). Paths live under `apps/worker/` because spawn cwd is
    // `REPO_ROOT` and the tee enforces path containment to cwd-or-tmp.
    // global-setup.ts maps each path into the per-spawn env so processes only
    // see their own target. Two distinct files for bridges A and B keep their
    // line streams separable (single-file would interleave writes).
    `VRF_BOT_LOG_FILE=${join(REPO_ROOT, 'apps', 'worker', '.vrf-bot.log').replace(/\\/g, '/')}`,
    `WALLET_BRIDGE_LOG_FILE_A=${join(REPO_ROOT, 'apps', 'worker', '.wallet-bridge-a.log').replace(/\\/g, '/')}`,
    `WALLET_BRIDGE_LOG_FILE_B=${join(REPO_ROOT, 'apps', 'worker', '.wallet-bridge-b.log').replace(/\\/g, '/')}`,
    '',
    '# Wallet bridges (spawned by globalSetup AFTER next dev is ready)',
    'WALLET_BRIDGE_PORT_A=8901',
    'WALLET_BRIDGE_PORT_B=8902',
    '',
  ].join('\n');
  writeFileSync(envPath, env, 'utf8');
  console.log(`[prepare-stack] wrote ${envPath}`);
  console.log('[prepare-stack] DONE — deploy phase complete');
}

main()
  .then(() => {
    // EXPLICIT exit. spawnDetached(hardhat-node) attaches stdout/stderr data
    // listeners that keep this process's event loop alive even after main()
    // resolves. Without process.exit(0), the parent spawnSync hangs forever
    // waiting for our pipes to close. The detached hardhat-node child stays
    // alive (detached:true) — globalTeardown reaps it from the PID file.
    process.exit(0);
  })
  .catch((err) => {
    console.error('[prepare-stack] FAILED', err);
    process.exit(1);
  });
