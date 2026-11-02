/**
 * Withdraw flow use case — pure decision functions.
 *
 * Encapsulates the withdraw flow's preconditions without knowing about
 * wagmi, React, or the state machine. The hook (adapter) calls this
 * to determine WHAT to do next, then performs the action with wagmi
 * + dispatches the state machine.
 */

// ── Types ───────────────────────────────────────────────────────────────────

/** Facts required by the withdraw flow preflight. */
export interface WithdrawPreconditions {
  address: `0x${string}` | undefined;
  publicClient: unknown;
  vaultAddress: `0x${string}` | undefined;
}

/** Result of the withdraw preflight check. `null` means all good. */
export type PreflightGuardResult = string | null;

// ── Preflight guard (pure — no I/O, no clock, no side effects) ──────────────

/**
 * Validate preconditions and return the first blocking error message,
 * or `null` when all conditions are satisfied.
 *
 * This is a pure decision function: given facts (address, client, config),
 * it deterministically decides whether the flow may proceed.
 */
export function preflightGuard(facts: WithdrawPreconditions): PreflightGuardResult {
  if (!facts.address) return 'Billetera no conectada';
  if (!facts.publicClient) {
    return 'Error de conexión con la red. Recarga la página e intenta de nuevo.';
  }
  if (!facts.vaultAddress) {
    return 'Configuración incompleta: dirección Vault no configurada';
  }
  return null;
}
