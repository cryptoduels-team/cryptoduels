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
const activeIds = new Set<string>();

function guardedEmit(fn: () => string): string {
  if (activeIds.size >= MAX_TOASTS) {
    sileo.clear('bottom-right');
    activeIds.clear();
  }
  const id = fn();
  activeIds.add(id);
  // Auto-cleanup after Sileo's configured duration (5s) + animation buffer
  setTimeout(() => activeIds.delete(id), 6000);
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
    if (activeIds.size >= MAX_TOASTS) {
      sileo.clear('bottom-right');
      activeIds.clear();
    }
    const id = sileo.warning({ title, description, duration: null });
    activeIds.add(id);
    // No auto-cleanup — must be dismissed manually
    return id;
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
    // Track by promise — single toast lifecycle
    const trackId = `tx-${Date.now()}`;
    activeIds.add(trackId);
    promise.finally(() => activeIds.delete(trackId));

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
    activeIds.delete(id);
    sileo.dismiss(id);
  },

  /** Clear all toasts. */
  clear(): void {
    activeIds.clear();
    sileo.clear('bottom-right');
  },
} as const;
