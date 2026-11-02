/**
 * Deposit flow use case — pure decision functions.
 *
 * Encapsulates the deposit flow's preconditions and step decision
 * without knowing about wagmi, React, or the state machine.
 * The hook (adapter) calls these to determine WHAT to do next,
 * then performs the action with wagmi + dispatches the state machine.
 */

// ── Types ───────────────────────────────────────────────────────────────────

/** Facts required by the deposit flow preflight and step decision. */
export interface DepositPreconditions {
  address: `0x${string}` | undefined;
  publicClient: unknown;
  usdcAddress: `0x${string}` | undefined;
  vaultAddress: `0x${string}` | undefined;
  usdcBalance: bigint | undefined;
  currentAllowance?: bigint;
  amount: bigint;
}

/** Result of the deposit preflight check. `null` means all good. */
export type PreflightGuardResult = string | null;

/** Which action to take after preflight — a decision, not an effect. */
export type NextDepositStep = 'approve' | 'deposit';

// ── Preflight guard (pure — no I/O, no clock, no side effects) ──────────────

/**
 * Validate preconditions and return the first blocking error message,
 * or `null` when all conditions are satisfied.
 *
 * This is a pure decision function: given facts (address, client, config,
 * balance), it deterministically decides whether the flow may proceed.
 */
export function preflightGuard(facts: DepositPreconditions): PreflightGuardResult {
  if (!facts.address) return 'Billetera no conectada';
  if (!facts.publicClient) {
    return 'Error de conexión con la red. Recarga la página e intenta de nuevo.';
  }
  if (!facts.usdcAddress || !facts.vaultAddress) {
    return 'Configuración incompleta: dirección de contrato no configurada';
  }
  if (facts.usdcBalance !== undefined && facts.amount > facts.usdcBalance) {
    return 'Saldo USDC insuficiente';
  }
  return null;
}

// ── Step decision (pure — deterministic, no side effects) ───────────────────

/**
 * Determine the next action step given current state and allowance.
 *
 * Returns `'approve'` when the allowance is insufficient, `'deposit'` otherwise.
 */
export function computeNextDepositStep(
  currentAllowance: bigint | undefined,
  amount: bigint,
): NextDepositStep {
  return currentAllowance === undefined || currentAllowance < amount ? 'approve' : 'deposit';
}
