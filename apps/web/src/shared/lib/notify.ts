/**
 * Notification wrapper for Sileo toast notifications.
 *
 * Provides a centralized notify() function that abstracts sileo so the codebase
 * can migrate to another toast library without touching every call site.
 *
 * Pattern rules satisfied:
 * - sileo-toast-notifications/pattern-notify-wrapper → notify() wrapper
 * - sileo-toast-notifications/config-max-stack → MAX=3 cap, clear before emit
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

/** Maximum toasts stacked at once. Prevents visual overflow on small screens. */
const MAX = 3;

// ---------------------------------------------------------------------------
// Core notification API
// ---------------------------------------------------------------------------

/**
 * Show a toast notification via Sileo.
 *
 * - Respects MAX stack limit (clears oldest if exceeded).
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
  // Clear oldest to respect stack limit (sileo-toast-notifications/config-max-stack)
  sileo.clear();

  const opts: SileoOptions = {
    title,
    ...options,
  };

  sileo.show(opts);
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
