/**
 * Auto-fulfil policy for the VRF QA path (ADR-0033 S3).
 *
 * Lives apart from `env-validator.ts` on purpose: that module builds the frozen
 * config singleton at import time, which exits the process when required variables
 * are missing. A policy this small must be testable without standing up a whole
 * environment.
 */
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';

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
  canonicalCoordinators: readonly string[] = CANONICAL_VRF_COORDINATORS,
): boolean {
  if (!requested || configuredCoordinator === '') return false;
  const target = configuredCoordinator.toLowerCase();
  return !canonicalCoordinators.some((canonical) => canonical.toLowerCase() === target);
}

/** The coordinators Ronin operates. Neither exposes `fulfillPending()`. */
export const CANONICAL_VRF_COORDINATORS: readonly string[] = [
  ADDRESSES.mainnet.vrf,
  ADDRESSES.saigon.vrf,
];
