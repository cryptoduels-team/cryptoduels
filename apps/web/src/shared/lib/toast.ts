/**
 * Toast notifications for CryptoDuels — the ONE Sileo isolation boundary.
 *
 * Import `toast` (or the `notify*` helpers) from this module, never from
 * `'sileo'` directly. Everything that knows about Sileo lives here, so the
 * dependency can be swapped (e.g. for Sonner) without touching call sites.
 *
 * WHY SILEO LOADS LAZILY (measured 2026-11-08): `sileo` imports the full
 * `motion` component from `motion/react`, so a static import here pulled
 * motion's DOM feature set (66 KB gzip) into the first load of the ten `(app)`
 * routes — for a module whose only job is to *emit* a toast nobody has asked
 * for yet. The container is lazy too (`LazyToaster`); with both, Sileo and
 * motion are a chunk that arrives with the first toast instead of with the page.
 *
 * The public API stays synchronous on purpose: every method still returns a
 * toast id immediately. That id is a LOCAL id, mapped to Sileo's real one as
 * soon as the chunk lands; `dismiss()` before that point is remembered and
 * applied on arrival. Nothing outside this file observes the difference, and
 * no call site needs to await anything.
 *
 * If the chunk ever fails to load, toasts are lost but nothing throws: a toast
 * is feedback, never a step in a fund flow. The failure is logged once per
 * attempt and the next toast retries the import.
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
import { logEvent } from '@/shared/lib/log-event';

/** Max concurrent toasts to prevent stacking overload. */
const MAX_TOASTS = 3;

/** Sileo's configured visible duration (5 s) plus an animation buffer. */
const AUTO_CLEANUP_MS = 6_000;

/** Sileo's module, loaded on first use and reused for the page lifetime. */
type SileoModule = typeof import('sileo');

let sileoModule: Promise<SileoModule> | null = null;

/** The loaded module, once it arrives — so the common case stays synchronous. */
let loadedSileo: SileoModule | null = null;

/** Load (once) the Sileo chunk. A failure clears the cache so the next toast retries. */
function loadSileo(): Promise<SileoModule> {
  if (loadedSileo !== null) return Promise.resolve(loadedSileo);
  sileoModule ??= import('sileo').catch((err: unknown) => {
    sileoModule = null;
    // Structured telemetry, not console: a chunk that fails to load is an
    // operational event, and it must survive the visitor navigating away.
    logEvent(
      'toast_chunk_load_failed',
      { reason: err instanceof Error ? err.message : String(err) },
      'warn',
    );
    throw err;
  });
  void sileoModule.then((mod) => {
    loadedSileo = mod;
  });
  return sileoModule;
}

/**
 * Run `fn` against Sileo — synchronously once the chunk is in, on arrival before
 * that. No call site ever waits on a microtask for a toast.
 */
function withSileo(fn: (sileo: SileoModule['sileo']) => void, onFailure: () => void): void {
  if (loadedSileo !== null) {
    fn(loadedSileo.sileo);
    return;
  }
  void loadSileo()
    .then((mod) => fn(mod.sileo))
    .catch(onFailure);
}

/** One emitted toast: its local id, Sileo's id once known, and dismissal intent. */
interface EmittedToast {
  realId: string | null;
  dismissed: boolean;
}

/** Local id → emitted toast, so a dismissal issued before the chunk lands is not lost. */
const emitted = new Map<string, EmittedToast>();

/** FIFO of active local ids — oldest first, so the cap evicts the oldest. */
const activeIds: string[] = [];

let localIdSequence = 0;

function nextLocalId(): string {
  localIdSequence += 1;
  return `toast-${localIdSequence}`;
}

/** Remove a local id from the FIFO and the pending map (dismissed or auto-expired). */
function forget(id: string): void {
  const index = activeIds.indexOf(id);
  if (index !== -1) activeIds.splice(index, 1);
  emitted.delete(id);
}

/** Dismiss one toast by local id, whether or not Sileo has loaded yet. */
function dismissLocal(id: string): void {
  const entry = emitted.get(id);
  forget(id);
  if (entry === undefined) {
    // Not one of ours: hand it to Sileo in case it predates this module's map.
    withSileo(
      (sileo) => sileo.dismiss(id),
      () => undefined,
    );
    return;
  }
  entry.dismissed = true;
  if (entry.realId !== null) {
    const realId = entry.realId;
    withSileo(
      (sileo) => sileo.dismiss(realId),
      () => undefined,
    );
  }
}

/** Drop the oldest toasts until there is room for one more. */
function capStack(): void {
  while (activeIds.length >= MAX_TOASTS) {
    const oldest = activeIds[0];
    if (oldest === undefined) return;
    dismissLocal(oldest);
  }
}

/**
 * Emit one toast under the stack cap.
 *
 * @param emit — creates the toast on the loaded module and returns Sileo's id
 * @param autoCleanup — schedule FIFO cleanup after the visible duration;
 *   false for sticky toasts, which are dismissed manually
 * @returns the local toast id, usable with `dismiss()`
 */
function guardedEmit(emit: (sileo: SileoModule['sileo']) => string, autoCleanup = true): string {
  capStack();
  const id = nextLocalId();
  const entry: EmittedToast = { realId: null, dismissed: false };
  emitted.set(id, entry);
  activeIds.push(id);
  if (autoCleanup) {
    setTimeout(() => forget(id), AUTO_CLEANUP_MS);
  }

  withSileo(
    (sileo) => {
      if (entry.dismissed) return;
      entry.realId = emit(sileo);
    },
    () => forget(id),
  );

  return id;
}

/**
 * Load the Sileo chunk ahead of the first toast.
 *
 * Optional — every emit loads it anyway — but it removes the only observable
 * cost of loading lazily: the first toast of a session waiting one chunk
 * request. Nothing calls it on mount on purpose — warming the chunk for every
 * visitor of an interactive route was measured at 21 KB gzip for toasts most
 * sessions never show. The tests use it to make the proxy assertions
 * synchronous; a call site may use it when it knows a toast is imminent.
 *
 * Resolves even when the import fails; a toast is feedback, never a fund step.
 */
export function preloadToasts(): Promise<void> {
  return loadSileo().then(
    () => undefined,
    () => undefined,
  );
}

export const toast = {
  /** Green success toast. */

  success(title: string, description?: string): string {
    return guardedEmit((sileo) => sileo.success({ title, description }));
  },

  error(title: string, description?: string): string {
    return guardedEmit((sileo) => sileo.error({ title, description }));
  },

  /** Amber warning toast. */
  warning(title: string, description?: string): string {
    return guardedEmit((sileo) => sileo.warning({ title, description }));
  },

  /** Blue info toast. */
  info(title: string, description?: string): string {
    return guardedEmit((sileo) => sileo.info({ title, description }));
  },

  /**
   * Sticky warning — does NOT auto-dismiss. Returns the id for manual dismiss.
   * Use for persistent states like WS disconnect.
   */
  sticky(title: string, description?: string): string {
    return guardedEmit((sileo) => sileo.warning({ title, description, duration: null }), false);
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
    return guardedEmit((sileo) => sileo.show({ title, ...options }));
  },

  /**
   * Promise toast — cycles loading → success / error.
   * Ideal for on-chain transactions (deposit, withdraw, approve).
   *
   * Returns the caller's promise unchanged, so callers keep full control of
   * their flow; the toast is decoration that may arrive a tick later.
   */
  promise<T>(
    promise: Promise<T>,
    loadingTitle: string,
    successFn?: (data: T) => { title: string; description?: string },
    errorFn?: (err: unknown) => { title: string; description?: string },
  ): Promise<T> {
    const trackId = nextLocalId();
    const entry: EmittedToast = { realId: null, dismissed: false };
    emitted.set(trackId, entry);
    activeIds.push(trackId);
    promise.finally(() => forget(trackId)).catch(() => undefined);

    withSileo(
      (sileo) => {
        if (entry.dismissed) return;
        sileo.promise(promise, {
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
      () => forget(trackId),
    );

    return promise;
  },

  /** Alias of `promise` — the name `toast-demo` and the tests call. */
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
    return guardedEmit((sileo) =>
      sileo.action({ title, description, button: { title: buttonTitle, onClick } }),
    );
  },

  /** Dismiss a specific toast by id. */
  dismiss(id: string): void {
    dismissLocal(id);
  },

  /** Clear all toasts and reset the FIFO. */
  clear(): void {
    activeIds.length = 0;
    for (const entry of emitted.values()) {
      entry.dismissed = true;
    }
    emitted.clear();
    withSileo(
      (sileo) => sileo.clear('bottom-right'),
      () => undefined,
    );
  },
} as const;

/** Named alias of `toast.notify` for call sites that prefer a bare function. */
export const notify = toast.notify;
