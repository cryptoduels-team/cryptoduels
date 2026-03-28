/**
 * Toast notifications for CryptoDuels.
 *
 * Centralized wrapper around Sileo. Import `toast` from this module,
 * not from 'sileo' directly — keeps the dependency isolated and
 * provides domain-specific helpers.
 *
 * @example
 *   toast.success('Victoria', 'Has ganado el duelo!');
 *   toast.txPending(depositTx(), 'Depositando USDC...');
 */
import { sileo } from 'sileo';

/** Max concurrent toasts to prevent stacking overload. */
const MAX_TOASTS = 3;
let activeCount = 0;

function guardedEmit(fn: () => string): string {
  if (activeCount >= MAX_TOASTS) sileo.clear('bottom-right');
  activeCount++;
  const id = fn();
  // Auto-decrement after default duration (6s) + buffer
  setTimeout(() => {
    activeCount = Math.max(0, activeCount - 1);
  }, 7_000);
  return id;
}

export const toast = {
  /** Green success toast. */
  success(title: string, description?: string): string {
    return guardedEmit(() => sileo.success({ title, description }));
  },

  /** Red error toast. */
  error(title: string, description?: string): string {
    return guardedEmit(() => sileo.error({ title, description }));
  },

  /** Amber warning toast. */
  warning(title: string, description?: string): string {
    return guardedEmit(() => sileo.warning({ title, description }));
  },

  /** Blue info toast. */
  info(title: string, description?: string): string {
    return guardedEmit(() => sileo.info({ title, description }));
  },

  /**
   * Sticky warning — does NOT auto-dismiss. Returns ID for manual dismiss.
   * Use for persistent states like WS disconnect.
   */
  sticky(title: string, description?: string): string {
    activeCount++;
    return sileo.warning({ title, description, duration: null });
  },

  /**
   * Promise toast — cycles through loading -> success / error.
   * Ideal for on-chain transactions (deposit, withdraw, approve).
   */
  txPending<T>(
    promise: Promise<T>,
    loadingTitle: string,
    successFn?: (data: T) => { title: string; description?: string },
    errorFn?: (err: unknown) => { title: string; description?: string },
  ): Promise<T> {
    activeCount++;
    return sileo.promise(promise, {
      loading: { title: loadingTitle },
      success: successFn ?? (() => ({ title: 'Transacción confirmada' })),
      error:
        errorFn ??
        ((err) => ({
          title: 'Transacción fallida',
          description: err instanceof Error ? err.message : String(err),
        })),
    });
  },

  /** Toast with action button. */
  action(
    title: string,
    buttonTitle: string,
    onClick: () => void,
    description?: string,
  ): string {
    return guardedEmit(() =>
      sileo.action({ title, description, button: { title: buttonTitle, onClick } }),
    );
  },

  /** Dismiss a specific toast by ID. */
  dismiss(id: string): void {
    activeCount = Math.max(0, activeCount - 1);
    sileo.dismiss(id);
  },

  /** Clear all toasts. */
  clear(): void {
    activeCount = 0;
    sileo.clear('bottom-right');
  },
} as const;
