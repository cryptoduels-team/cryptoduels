/**
 * Pure error-parsing functions extracted from useDepositFlow and useWithdrawFlow.
 * Maps viem/wagmi write errors to user-friendly Spanish messages.
 */

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 * Used by the deposit flow (approve + deposit steps).
 */
export function parseWriteError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('reverted')) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      return match ? `Contrato rechazó: ${match[1]}` : 'Transacción revertida';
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
  }
  return 'Error desconocido. Intenta nuevamente.';
}

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 * Used by the withdraw flow.
 */
export function parseWithdrawError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo insuficiente en el vault';
    }
    if (err.message.includes('insufficient funds')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('reverted')) {
      return 'Transacción revertida por el contrato';
    }
  }
  return 'Error desconocido. Intenta nuevamente.';
}
