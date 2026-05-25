/**
 * Pure error-parsing functions extracted from useDepositFlow and useWithdrawFlow.
 * Maps viem/wagmi write errors to user-friendly Spanish messages.
 */

import { BaseError, InsufficientFundsError, UserRejectedRequestError } from 'viem';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Walk the viem BaseError cause chain looking for a specific error class.
 * Returns the first match or null if the error is not a BaseError descendant.
 *
 * @security Cause-chain walk is the only reliable way to detect viem error types.
 * Substring matching on the top-level message fails when errors are wrapped
 * (e.g. ContractFunctionExecutionError(UserRejectedRequestError)) or when the
 * verbose message does not contain the expected substring (e.g.
 * InsufficientFundsError says "The total cost..." not "insufficient funds").
 */
function walkViem<T extends BaseError>(
  err: unknown,
  predicate: (e: BaseError) => e is T,
): T | null {
  if (!(err instanceof BaseError)) return null;
  return (err.walk(predicate) as T | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 * Used by the deposit flow (approve + deposit steps).
 *
 * Discriminator priority (most specific first — see WALLET-CONSTITUTION §11):
 *   1. User cancellation — walk cause chain (path A) + substring (path B).
 *   2. Gas insufficiency — walk cause chain (path A) + substring (path B).
 *      viem InsufficientFundsError.message says "The total cost..." NOT "insufficient funds".
 *   3. Custom Vault errors (`InsufficientBalance`, `PlayerInDuel`) — actionable.
 *   4. Generic `reverted` (fallback with reason extraction).
 *   5. Generic fallback — "Error desconocido" for unrecognised inputs.
 *
 * Two error-arrival paths:
 *   Path A (direct): viem BaseError reaches catch directly → use walk().
 *   Path B (bridge): wallet-bridge serialises to plain Error(message) → substring match.
 *
 * @security walk() call is the money-path discriminator. All branches must be tested.
 */
export function parseWriteError(err: unknown): string {
  // @security Path A — direct viem errors: walk the cause chain.
  if (walkViem(err, (e): e is UserRejectedRequestError => e instanceof UserRejectedRequestError)) {
    return 'Transacción cancelada por el usuario';
  }
  if (walkViem(err, (e): e is InsufficientFundsError => e instanceof InsufficientFundsError)) {
    return 'RON insuficiente para gas';
  }

  if (err instanceof Error) {
    // Path B — bridge-flattened errors arrive as plain Error with the viem verbose message.
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    // viem InsufficientFundsError verbose: "The total cost (gas * gas fee + value)
    // of executing this transaction exceeds the balance of the account."
    if (err.message.includes('insufficient funds') || err.message.includes('total cost')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo USDC insuficiente en el vault';
    }
    if (err.message.includes('PlayerInDuel')) {
      return 'Ya tienes un duelo activo';
    }
    if (err.message.includes('reverted')) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      const reason = match?.[1]?.trim();
      return reason ? `Contrato rechazó: ${reason}` : 'Transacción revertida';
    }
  }

  return 'Error desconocido. Intenta nuevamente.';
}

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 * Used by the withdraw flow.
 *
 * Same discriminator priority as `parseWriteError`: cause-chain walk first,
 * then substring fallback for bridge-flattened errors.
 *
 * @security walk() call is the money-path discriminator. All branches must be tested.
 */
export function parseWithdrawError(err: unknown): string {
  // @security Path A — direct viem errors: walk the cause chain.
  if (walkViem(err, (e): e is UserRejectedRequestError => e instanceof UserRejectedRequestError)) {
    return 'Transacción cancelada por el usuario';
  }
  if (walkViem(err, (e): e is InsufficientFundsError => e instanceof InsufficientFundsError)) {
    return 'RON insuficiente para gas';
  }

  if (err instanceof Error) {
    // Path B — bridge-flattened errors.
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('insufficient funds') || err.message.includes('total cost')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo insuficiente en el vault';
    }
    if (err.message.includes('reverted')) {
      return 'Transacción revertida por el contrato';
    }
  }

  return 'Error desconocido. Intenta nuevamente.';
}
