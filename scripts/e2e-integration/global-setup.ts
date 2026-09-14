/**
 * Playwright globalSetup for F2-P0 integration tests.
 *
 * Runs AFTER `webServer` (start-frontend.mjs) is ready — Playwright's strict
 * order. By that point `prepare-stack.ts` (invoked by start-frontend) has
 * already done the heavy work: hardhat node, contract deploy, env file write.
 * globalSetup skips those steps and only spawns the runtime services that
 * legitimately need to start AFTER next dev is reachable:
 *   - VRF bot (listens to RandomnessRequested on chain)
 *   - Wallet bridges (HTTP servers on :8901/:8902 for eth_accounts gating)
 *   - Worker (WebSocket + HTTP, depends on env file written by prepare-stack)
 *
 * If `.env.integration` is somehow missing (e.g. someone invokes
 * `playwright test` directly without webServer), we fail loud — the only
 * way to recover is to start-frontend (which runs prepare-stack).
 *
 * On any failure, attempts cleanup and rethrows.
 */

import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { killGracefully, readPids, spawnDetached, waitForHttp } from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: setup orchestration trace */

// ESM: the root package.json declares `"type": "module"`, so Playwright loads this
// file as an ES module, where `__dirname` does not exist. Deriving the root from
// `import.meta.url` keeps the anchor on this file instead of `process.cwd()`.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Operator pk = hardhat #2 (matches OPERATOR_ADDR in deploy-stack).
const OPERATOR_PK = '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a';

// Player keys (must match wallet-mock.ts).
const PLAYER_A_PK = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const PLAYER_B_PK = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';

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
  console.log('[globalSetup] starting F2-P0 runtime services');

  // 1. Read env file written by prepare-stack.ts. start-frontend.mjs invoked
  // prepare-stack BEFORE spawning next dev, so by the time Playwright runs
  // globalSetup the file must exist (otherwise webServer would have failed
  // before tests started).
  const envPath = join(REPO_ROOT, '.env.integration');
  if (!existsSync(envPath)) {
    throw new Error(
      `[globalSetup] ${envPath} does not exist. ` +
        'prepare-stack.ts (invoked by start-frontend.mjs) should have written it before this runs. ' +
        'Likely cause: running playwright test without webServer (use `pnpm test:e2e:integration`).',
    );
  }
  const envContent = readFileSync(envPath, 'utf8');
  const parsedEnv: Record<string, string> = {};
  for (const line of envContent.split('\n')) {
    const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
    if (match) parsedEnv[match[1]] = match[2];
  }
  if (!parsedEnv.VRF_ADDRESS) {
    throw new Error(
      `[globalSetup] ${envPath} is missing VRF_ADDRESS. prepare-stack output is malformed.`,
    );
  }
  console.log('[globalSetup] env file present — deploy phase already done by prepare-stack');

  // Promote env file values into process.env so spawned children inherit
  // them (matches the previous behaviour where globalSetup wrote and loaded
  // the file in one shot).
  for (const [key, value] of Object.entries(parsedEnv)) {
    process.env[key] = value;
  }

  // Generate a fresh 32-byte hex auth token for this test run. The token is
  // passed to the wallet-bridge processes via --auth-token CLI arg AND
  // BRIDGE_AUTH_TOKEN env var (defense-in-depth — both paths are accepted).
  // The env file is also updated so test workers (which read process.env)
  // and any other consumer can retrieve it.
  const authToken = randomBytes(32).toString('hex');
  process.env.BRIDGE_AUTH_TOKEN = authToken;
  appendFileSync(envPath, `\nBRIDGE_AUTH_TOKEN=${authToken}\n`, 'utf8');
  console.log('[globalSetup] bridge auth token generated and written to env file');

  // PID file was initialized by prepare-stack (which clearPidFile'd it
  // before spawning hardhat-node). We append more children below.

  try {
    // 2. VRF bot — listens to RandomnessRequested on the deployed VRF coordinator
    console.log('[globalSetup] spawning VRF bot...');
    spawnDetached(
      'vrf-bot',
      'pnpm',
      [
        'exec',
        'tsx',
        join(REPO_ROOT, 'scripts', 'e2e-integration', 'vrf-bot.ts'),
        '--vrf',
        parsedEnv.VRF_ADDRESS,
        '--pk',
        OPERATOR_PK,
      ],
      {
        cwd: REPO_ROOT,
        // Per-child log tee: vrf-bot.ts auto-installs `installLogTee('VRF_BOT_LOG_FILE')`
        // at import time. The path is wired here so the child gets exactly one
        // file (avoids leaking `VRF_BOT_LOG_FILE` to unrelated children inheriting
        // process.env). See `lib/log-tee.ts` for the Windows-stdio rationale.
        env: { ...process.env, VRF_BOT_LOG_FILE: parsedEnv.VRF_BOT_LOG_FILE },
      },
    );

    // 3. Wallet bridges (player A and player B). Direct tsx invocation
    // matches what worked for the worker spawn — bypasses pnpm exec shell
    // wrapping that swallows child stdout on Windows.
    //
    // Each bridge installs its own log tee via `installLogTee('WALLET_BRIDGE_LOG_FILE')`
    // — env is overridden per-spawn so A and B write to distinct files
    // (engram #1725 resolved by wrapping the bridge work in `async main()`
    // so console.log calls land after the event loop is fully entered).
    console.log('[globalSetup] spawning wallet bridges...');
    const bridgeLogFileA = process.env.WALLET_BRIDGE_LOG_FILE_A;
    const bridgeLogFileB = process.env.WALLET_BRIDGE_LOG_FILE_B;
    const tsxBridge = (
      port: string,
      pk: string,
      label: 'wallet-bridge-A' | 'wallet-bridge-B',
      logFile: string | undefined,
    ) => {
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
          '--auth-token',
          authToken,
        ],
        {
          cwd: REPO_ROOT,
          // Pass via env as well (defense-in-depth: bridge accepts both paths).
          env: {
            ...process.env,
            WALLET_BRIDGE_LOG_FILE: logFile ?? '',
            BRIDGE_AUTH_TOKEN: authToken,
          },
        },
      );
    };
    tsxBridge('8901', PLAYER_A_PK, 'wallet-bridge-A', bridgeLogFileA);
    tsxBridge('8902', PLAYER_B_PK, 'wallet-bridge-B', bridgeLogFileB);

    // Wait for bridges to actually be listening, not just spawned.
    // POST eth_chainId — distinguishes "server up" (200) from timeout
    // (throws). A swallowed catch would silently let setup continue with
    // a dead bridge. Auth token passed so the probe sends Authorization header.
    await probeBridge(8901, authToken);
    await probeBridge(8902, authToken);

    // 4. Spawn worker — env file is in place (prepare-stack wrote it), worker
    // reads it via tsx --env-file. Done here (NOT in webServer) because:
    //   (a) worker depends on env file written by prepare-stack
    //   (b) worker also depends on RPC + bridges being up (prior steps)
    //   (c) tsx invoked directly from worker dir avoids the pnpm CLI wrapper
    //       that swallows child stdout on Windows shell:true mode.
    console.log('[globalSetup] spawning worker...');
    const workerDir = join(REPO_ROOT, 'apps', 'worker');
    spawnDetached('worker', 'pnpm', ['exec', 'tsx', `--env-file=${envPath}`, 'src/index.ts'], {
      cwd: workerDir,
    });
    await waitForHttp('http://127.0.0.1:8080/healthz', 60_000, {
      label: 'worker',
      // The worker's own logger tees to this path (WORKER_LOG_FILE, written by
      // prepare-stack into .env.integration and promoted into process.env above).
      // Passing it turns a bare timeout into a diagnosable failure.
      logPath: process.env.WORKER_LOG_FILE,
    });
    console.log('[globalSetup] worker ready');

    console.log('[globalSetup] DONE — stack ready');
  } catch (err) {
    console.error('[globalSetup] FAILED, rolling back...', err);
    await rollbackOnFailure();
    throw err;
  }
}
