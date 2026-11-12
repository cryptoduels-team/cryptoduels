/**
 * Auto-fulfil policy for the VRF QA path (ADR-0033 S3).
 *
 * Lives apart from `env-validator.ts` on purpose: that module builds the frozen
 * config singleton at import time, which exits the process when required variables
 * are missing. A policy this small must be testable without standing up a whole
 * environment.
 */

/**
 * Whether the worker may call `fulfillPending()` after `createDuel`.
 *
 * A canonical Ronin coordinator has no `fulfillPending()`, so the flag is forced
 * off when the configured coordinator is one of them. The address check, not the
 * environment variable, is what makes the production trap impossible — production
 * shipped with `VRF_AUTO_FULFILL_QA=true` against the canonical Saigon coordinator
 * (see `docs/runbooks/vrf-coordinator-mismatch.md`).
 */
export function resolveVrfAutoFulfillQa(
  requested: boolean,
  configuredCoordinator: string,
  canonicalCoordinators: readonly string[],
): boolean {
  if (!requested || configuredCoordinator === '') return false;
  const target = configuredCoordinator.toLowerCase();
  return !canonicalCoordinators.some((canonical) => canonical.toLowerCase() === target);
}
