/**
 * Notification wrapper for Sileo toast notifications.
 *
 * Provides a centralized notify() function that abstracts sileo so the codebase
 * can migrate to another toast library without touching every call site.
 *
 * Pattern rules satisfied:
 * - sileo-toast-notifications/pattern-notify-wrapper → notify() wrapper
 * - sileo-toast-notifications/config-max-stack → MAX=3 cap, dismiss oldest when exceeded
 * - sileo-toast-notifications/anti-pattern-direct-import → no direct 'sileo' import in domain code
 * - sileo-toast-notifications/pattern-promise-toasts → sileo.promise wrapper for async flows
 * - sileo-toast-notifications/pattern-dismiss-sticky → dismiss on reconnect
 *
 * NOT_IMPL gaps filled: 4 of 4
 */

import type { SileoOptions } from 'sileo';
import { sileo } from 'sileo';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum number of simultaneously visible toasts (stack cap). */
const MAX_TOASTS = 3;

/** FIFO queue of active toast ids — used to dismiss the oldest when full. */
const activeToastIds: string[] = [];

// ---------------------------------------------------------------------------
// Core notification API
// ---------------------------------------------------------------------------

/**
 * Show a toast notification via Sileo.
 *
 * - Stack cap: dismisses the OLDEST toast when MAX_TOASTS is reached.
 * - Wraps sileo() to allow migration to Sonner without touching domain code.
 *
 * @param title — Toast title (required)
 * @param options — Sileo toast options (description, type, duration, etc.)
 *
 * @example
 * ```ts
 * notify('Deposito exitoso', { description: 'Se depositaron 10 USDC', type: 'success' })
 * ```
 *
 * @example
 * ```ts
 * notify('Desconectado', { description: 'Reconectando...', type: 'error', duration: null })
 * ```
 */
export function notify(
  title: string,
  options?: Omit<SileoOptions, 'title'> & {
    description?: string;
    type?: SileoOptions['type'];
  },
) {
  // Stack cap: dismiss the OLDEST toast when full — never clear() the whole
  // stack (sequential toasts like deposit approval → success must coexist).
  while (activeToastIds.length >= MAX_TOASTS) {
    const oldest = activeToastIds.shift();
    if (oldest) sileo.dismiss(oldest);
  }

  const opts: SileoOptions = {
    title,
    ...options,
  };

  const id = sileo.show(opts);
  activeToastIds.push(id);
  return id;
}

/**
 * Promise-based toast for async flows (deposit, withdrawal, approval).
 *
 * Wraps sileo.promise to show loading → success/error transitions.
 *
 * @example
 * ```ts
 * await notifyPromise('Aprobando USDC...', () => approveUSDC(amount), {
 *   success: { title: 'Aprobación completada' },
 *   error: { title: 'Aprobación fallida' },
 * })
 * ```
 *
 * @see sileo-toast-notifications/pattern-promise-toasts
 */
export async function notifyPromise<T>(
  loadingTitle: string,
  fn: () => Promise<T>,
  options?: {
    success: SileoOptions;
    error: SileoOptions;
  },
): Promise<T> {
  // SileoPromiseOptions is not exported from sileo, so we construct it inline.
  // This is safe because sileo.promise accepts the shape directly.
  const promiseOpts = {
    loading: { title: loadingTitle, type: 'loading' as const },
    success: options?.success ?? { title: 'Completado' },
    error: options?.error ?? { title: 'Error' },
  } as {
    loading: SileoOptions;
    success: SileoOptions | ((data: T) => SileoOptions);
    error: SileoOptions | ((err: unknown) => SileoOptions);
  };

  return sileo.promise(fn, promiseOpts);
}

/**
 * Dismiss a specific toast (e.g. on reconnection).
 *
 * @param id — Toast ID to dismiss
 * @see sileo-toast-notifications/pattern-dismiss-sticky
 */
export function dismissToast(id: string) {
  sileo.dismiss(id);
}
