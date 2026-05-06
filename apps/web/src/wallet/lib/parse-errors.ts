/**
 * Pure error-parsing functions extracted from useDepositFlow and useWithdrawFlow.
 * Maps viem/wagmi write errors to user-friendly Spanish messages.
 */

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 * Used by the deposit flow (approve + deposit steps).
 *
 * Discriminator priority (most specific first — see WALLET-CONSTITUTION §11):
 *   1. User cancellation (definitive — short-circuit even if other discriminators match).
 *   2. Gas insufficiency (separate from contract logic — message names the resource).
 *   3. Custom Vault errors (`InsufficientBalance`, `PlayerInDuel`) — actionable.
 *   4. Generic `reverted` (fallback with reason extraction).
 * Custom errors come BEFORE generic `reverted` because real viem errors typically
 * contain BOTH strings; checking `reverted` first masked actionable user state.
 */
export function parseWriteError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('insufficient funds')) {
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
 * Same discriminator priority as `parseWriteError`: custom errors before generic
 * `reverted` so real viem errors with both strings don't mask actionable state.
 */
export function parseWithdrawError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('insufficient funds')) {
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
