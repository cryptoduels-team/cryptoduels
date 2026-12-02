/**
 * Builds and writes `.env.integration.saigon` for the worker + test fixtures.
 *
 * Extracted from global-setup.saigon.ts to keep that orchestrator under the
 * 400-line ceiling and to make the env contract independently testable.
 * `buildSaigonEnvLines` is pure (inputs → string[]); `writeSaigonEnv` is the
 * thin I/O wrapper that atomically writes the file and hydrates process.env.
 *
 * SECURITY: private keys are intentionally NOT included. The operator pk reaches
 * the worker via spawn `env:` (memory-only); player pks reach the bridges via
 * `--pk-env`. Nothing here is persisted to disk as a secret.
 */

import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SaigonEnvParams {
  readonly repoRoot: string;
  readonly vaultAddress: string;
  readonly usdcAddress: string;
  readonly resolverAddress: string;
  readonly operatorAddress: string;
  readonly playerAAddress: string;
  readonly playerBAddress: string;
  readonly vrfAddress: string;
  readonly rpcUrl: string;
  readonly chainId: number;
  readonly workerPort: number;
  readonly bridgePortA: number;
  readonly bridgePortB: number;
  /** Bot address when PRIVATE_KEY_BOT was provided; undefined = bot disabled. */
  readonly botAddress?: string;
}

export function buildSaigonEnvLines(p: SaigonEnvParams): string[] {
  // Worker log mirror — Playwright's globalSetup does NOT forward the worker
  // child's stdout once setup returns, so SIWE auth:failed payloads and
  // matchmaking traces would be invisible without this. Path MUST stay inside
  // the worker cwd (apps/worker/) because logger.ts enforces containment
  // (isInsideRoot). Parity with prepare-stack.ts (engram #1707).
  const workerLogFile = join(p.repoRoot, 'apps', 'worker', '.worker-diag.log').replace(/\\/g, '/');
  return [
    '# F2-P0 Saigon integration — written by global-setup.saigon.ts',
    '# NOTE: Private keys are intentionally NOT written here. Operator pk reaches',
    '# the worker via spawn env: option; player pks reach bridges via --pk-env.',
    `SAIGON_VAULT_ADDRESS=${p.vaultAddress}`,
    `SAIGON_USDC_ADDRESS=${p.usdcAddress}`,
    `SAIGON_RESOLVER_ADDRESS=${p.resolverAddress}`,
    `SAIGON_OPERATOR_ADDRESS=${p.operatorAddress}`,
    `SAIGON_PLAYER_A_ADDRESS=${p.playerAAddress}`,
    `SAIGON_PLAYER_B_ADDRESS=${p.playerBAddress}`,
    `SAIGON_RPC_URL=${p.rpcUrl}`,
    `SAIGON_CHAIN_ID=${p.chainId}`,
    '',
    '# Worker config — points at Saigon real (OPERATOR_PRIVATE_KEY via env: at spawn)',
    `PORT=${p.workerPort}`,
    `CHAIN_ID=${p.chainId}`,
    `RONIN_RPC_URL=${p.rpcUrl}`,
    `VAULT_ADDRESS=${p.vaultAddress}`,
    `USDC_ADDRESS=${p.usdcAddress}`,
    `VRF_ADDRESS=${p.vrfAddress}`,
    // NonceManager is fail-closed (D2): without Redis the worker boots fatal
    // and /healthz never answers — the pre-flight 60s budget dies. A local
    // Redis (Memurai on 6379) is part of the harness contract since the
    // single-door lobby flow took the two-signature path.
    'REDIS_URL=redis://127.0.0.1:6379',
    'NODE_ENV=test',
    // SIWE auth domain — the frontend signs with window.location.host =
    // localhost:3000 under `next start`. Without this the worker's siweDomains
    // default (cryptoduels.gg,www.cryptoduels.gg,preview.cryptoduels.gg, exact
    // hosts) rejects it → auth:failed → WS never
    // connects → queue:join never sent → matchmaking never pairs. Parity with
    // prepare-stack.ts (PR #448 / engram #1703).
    'SIWE_DOMAINS=localhost:3000',
    // Verbose SIWE auth log — exposes which gate failed in auth:failed payloads;
    // double-guarded against production in the verifier. Parity (#1707).
    'SIWE_VERBOSE_AUTH_LOG=true',
    `WORKER_LOG_FILE=${workerLogFile}`,
    '',
    // Matchmaking bot (constitution #8: OFFER, never inject). Enabled only
    // when PRIVATE_KEY_BOT was provided to globalSetup; the bot pk reaches
    // the worker via spawn env: option (memory-only, same as operator).
    `BOT_ENABLED=${p.botAddress ? 'true' : 'false'}`,
    ...(p.botAddress ? [`BOT_ADDRESS=${p.botAddress}`] : []),
    '',
    '# Wallet bridges (Saigon ports, distinct from hardhat 8901/8902)',
    `WALLET_BRIDGE_PORT_A=${p.bridgePortA}`,
    `WALLET_BRIDGE_PORT_B=${p.bridgePortB}`,
    '',
  ];
}

/**
 * Atomically writes the env file (tmp + rename) and hydrates process.env so the
 * current globalSetup process and the spawned children both see the values.
 * Returns the lines written (for the caller's trace log).
 */
export function writeSaigonEnv(
  params: SaigonEnvParams,
  envPath: string,
  tmpPath: string,
): readonly string[] {
  const lines = buildSaigonEnvLines(params);
  writeFileSync(tmpPath, lines.join('\n'), 'utf8');
  renameSync(tmpPath, envPath);
  for (const line of lines) {
    const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
    if (match) process.env[match[1]] = match[2];
  }
  return lines;
}
