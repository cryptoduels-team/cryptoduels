/**
 * Toast notifications for CryptoDuels — the ONE Sileo isolation boundary.
 *
 * Import `toast` (or the `notify*` helpers) from this module, never from
 * `'sileo'` directly. Everything that knows about Sileo lives here, so the
 * dependency can be swapped (e.g. for Sonner) without touching call sites.
 *
 * Stack policy: at most MAX_TOASTS visible. When the cap is reached the
 * OLDEST toast is dismissed — never `clear()` the whole stack, because
 * sequential toasts (approve → deposit → success) must be able to coexist.
 *
 * @example
 *   toast.success('Victoria', 'Has ganado el duelo!');
 *   toast.txPending(depositTx(), 'Depositando USDC...');
 *   notify('Desconectado', { type: 'error', duration: null });
 */
import type { SileoOptions } from 'sileo';
import { sileo } from 'sileo';

/** Max concurrent toasts to prevent stacking overload. */
const MAX_TOASTS = 3;

/** Sileo's configured visible duration (5 s) plus an animation buffer. */
const AUTO_CLEANUP_MS = 6_000;

/** FIFO of active toast ids — oldest first, so the cap evicts the oldest. */
const activeIds: string[] = [];

/** Drop the oldest toasts until there is room for one more. */
function capStack(): void {
  while (activeIds.length >= MAX_TOASTS) {
    const oldest = activeIds.shift();
    if (oldest) sileo.dismiss(oldest);
  }
}

/** Remove an id from the FIFO (dismissed or auto-expired). */
function forget(id: string): void {
  const index = activeIds.indexOf(id);
  if (index !== -1) activeIds.splice(index, 1);
}

/**
 * Emit one toast under the stack cap.
 *
 * @param emit — creates the toast and returns its Sileo id
 * @param autoCleanup — schedule FIFO cleanup after the visible duration;
 *   false for sticky toasts, which are dismissed manually
 */
function guardedEmit(emit: () => string, autoCleanup = true): string {
  capStack();
  const id = emit();
  activeIds.push(id);
  if (autoCleanup) {
    setTimeout(() => forget(id), AUTO_CLEANUP_MS);
  }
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
   * Sticky warning — does NOT auto-dismiss. Returns the id for manual dismiss.
   * Use for persistent states like WS disconnect.
   */
  sticky(title: string, description?: string): string {
    return guardedEmit(() => sileo.warning({ title, description, duration: null }), false);
  },

  /**
   * Generic toast: full control over type, duration and description.
   *
   * @example
   *   notify('Resultado no coincide', { type: 'error', duration: null });
   */
  notify(
    title: string,
    options?: Omit<SileoOptions, 'title'> & {
      description?: string;
      type?: SileoOptions['type'];
    },
  ): string {
    return guardedEmit(() => sileo.show({ title, ...options }));
  },

  /**
   * Promise toast — cycles loading → success / error.
   * Ideal for on-chain transactions (deposit, withdraw, approve).
   */
  promise<T>(
    promise: Promise<T>,
    loadingTitle: string,
    successFn?: (data: T) => { title: string; description?: string },
    errorFn?: (err: unknown) => { title: string; description?: string },
  ): Promise<T> {
    const trackId = `tx-${Date.now()}`;
    activeIds.push(trackId);
    promise.finally(() => forget(trackId)).catch(() => undefined);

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

  /** Alias of `promise` — kept for existing deposit/withdraw call sites. */
  txPending<T>(
    promise: Promise<T>,
    loadingTitle: string,
    successFn?: (data: T) => { title: string; description?: string },
    errorFn?: (err: unknown) => { title: string; description?: string },
  ): Promise<T> {
    return toast.promise(promise, loadingTitle, successFn, errorFn);
  },

  /** Toast with an action button. */
  action(title: string, buttonTitle: string, onClick: () => void, description?: string): string {
    return guardedEmit(() =>
      sileo.action({ title, description, button: { title: buttonTitle, onClick } }),
    );
  },

  /** Dismiss a specific toast by id. */
  dismiss(id: string): void {
    forget(id);
    sileo.dismiss(id);
  },

  /** Clear all toasts and reset the FIFO. */
  clear(): void {
    activeIds.length = 0;
    sileo.clear('bottom-right');
  },
} as const;

/** Named alias of `toast.notify` for call sites that prefer a bare function. */
export const notify = toast.notify;

/** Named alias of `toast.promise` for async flows. */
export const notifyPromise = toast.promise;

/** Named alias of `toast.dismiss`. */
export const dismissToast = toast.dismiss;
