/**
 * Auto-fulfil policy for the VRF QA path (ADR-0033 S3, ADR-0034).
 *
 * Lives apart from `env-validator.ts` on purpose: that module builds the frozen
 * config singleton at import time, which exits the process when required variables
 * are missing. A policy this small must be testable without standing up a whole
 * environment.
 *
 * Why an allow-list and not a deny-list. `fulfillPending()` exists only on a mock
 * coordinator — no production coordinator has it, not Ronin's and not ours. A
 * deny-list enumerating the coordinators we know about is a list that goes stale
 * the day a new coordinator appears, and a stale entry here means the QA path
 * calls a function that does not exist. Naming the one coordinator that may be
 * auto-fulfilled makes the trap impossible by construction: anything not named is
 * refused, including every coordinator we have not invented yet.
 */

/** Separator accepted in `VRF_QA_COORDINATOR`, so a list stays a single env value. */
const LIST_SEPARATOR = /[,\s]+/;

/**
 * Whether the worker may call `fulfillPending()` after `createDuel`.
 *
 * @param requested              the `VRF_AUTO_FULFILL_QA` flag
 * @param configuredCoordinator  the coordinator the sweep is pointed at
 * @param allowList              coordinators known to expose `fulfillPending()`
 *                               (mock/local only), as a comma or space separated
 *                               list. Empty means "none", which is the default.
 */
export function resolveVrfAutoFulfillQa(
  requested: boolean,
  configuredCoordinator: string,
  allowList = '',
): boolean {
  if (!requested) return false;
  const target = configuredCoordinator.trim().toLowerCase();
  if (target === '') return false;
  return allowList
    .split(LIST_SEPARATOR)
    .map((entry) => entry.trim().toLowerCase())
    .some((allowed) => allowed !== '' && allowed === target);
}
