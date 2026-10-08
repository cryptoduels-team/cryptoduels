/**
 * Pure deploy-preflight rules.
 *
 * WHY this exists: `hardhat deploy` signs real transactions with the operator
 * key. The failure it guards against is not exotic — it is running the deploy
 * against the wrong target (a local node, an unset network, a fork) or on
 * mainnet without a second, deliberate confirmation. The `hardhat` network in
 * `hardhat.config.ts` shares chainId 2020 with mainnet, so the chain id alone
 * can never be the identity check.
 *
 * The decision is a pure function so it is testable without a chain, a key or
 * a network. The CLI in `preflight-deploy.ts` is only I/O around it.
 *
 * @module scripts/deploy-preflight.lib
 */

/** Networks a deploy is allowed to target. Anything else is refused. */
export const DEPLOY_TARGETS = ['saigon', 'mainnet'] as const;

export type DeployTarget = (typeof DEPLOY_TARGETS)[number];

/** Canonical chain id per target (Ronin Saigon / Ronin mainnet). */
export const TARGET_CHAIN_ID: Record<DeployTarget, number> = {
  saigon: 202_601,
  mainnet: 2_020,
};

export interface PreflightInput {
  /** The network name taken from the CLI argument, e.g. `saigon`. */
  readonly network: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export type PreflightResult =
  | { readonly ok: true; readonly target: DeployTarget; readonly chainId: number }
  | { readonly ok: false; readonly reason: string };

/**
 * Decide whether a deploy may start.
 *
 * Rules, in order (each is a hard stop):
 *   1. The target must be one of {@link DEPLOY_TARGETS}. A typo, `hardhat`,
 *      `localhost` or an empty argument is refused: there is no "default
 *      network" for something that signs transactions.
 *   2. `DEPLOYER_PRIVATE_KEY` must be present. Without it hardhat would start
 *      and fail later, halfway through a run.
 *   3. Mainnet (real funds) additionally requires `CONFIRM_MAINNET_DEPLOY=true`
 *      — an explicit, deliberate act, the same pattern `ENGINE_CALIBRATION_MODE`
 *      uses for the other irreversible switch.
 */
export function evaluateDeployPreflight(input: PreflightInput): PreflightResult {
  const { network, env } = input;

  if (!(DEPLOY_TARGETS as readonly string[]).includes(network)) {
    return {
      ok: false,
      reason: `Refusing to deploy: unknown target "${network}". Allowed targets: ${DEPLOY_TARGETS.join(', ')}.`,
    };
  }
  const target = network as DeployTarget;

  if (!env.DEPLOYER_PRIVATE_KEY) {
    return { ok: false, reason: 'Refusing to deploy: DEPLOYER_PRIVATE_KEY is not set.' };
  }

  if (target === 'mainnet' && env.CONFIRM_MAINNET_DEPLOY !== 'true') {
    return {
      ok: false,
      reason:
        'Refusing to deploy to MAINNET without CONFIRM_MAINNET_DEPLOY=true — this signs real-fund transactions.',
    };
  }

  return { ok: true, target, chainId: TARGET_CHAIN_ID[target] };
}

// ── RPC identity check ───────────────────────────────────────────────

/** Outcome of verifying that the configured RPC serves the expected chain. */
export type RpcChainCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Ask the RPC for its chain id and refuse when it is not the expected one.
 *
 * `fetchImpl` is injected so the decision — including the parse and the
 * comparison — is testable without a live node. Any transport or parse failure
 * is a refusal: an unverified RPC is exactly what this guard exists to stop.
 *
 * Every request carries an `AbortSignal.timeout(timeoutMs)`: a hung RPC must
 * fail the preflight, not hang it forever waiting for a socket.
 */
export async function verifyRpcChainId(
  rpcUrl: string,
  expected: number,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10_000,
): Promise<RpcChainCheck> {
  let reported: number;
  try {
    const res = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, reason: `RPC responded HTTP ${res.status}` };
    const json = (await res.json()) as { result?: string; error?: { message?: string } };
    if (!json.result) return { ok: false, reason: json.error?.message ?? 'no result field' };
    reported = Number.parseInt(json.result, 16);
    if (!Number.isFinite(reported)) {
      return { ok: false, reason: `unparseable chain id "${json.result}"` };
    }
  } catch (err) {
    return { ok: false, reason: `could not reach the RPC: ${(err as Error).message}` };
  }

  if (reported !== expected) {
    return { ok: false, reason: `expected chainId ${expected} but the RPC reports ${reported}` };
  }
  return { ok: true };
}
