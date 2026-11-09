/** toast.ts — wrapper sobre sileo. Mock entero del módulo sileo y verifica
 *  que cada helper proxy invoca el método correcto + guarda+limpia activeIds
 *  según el MAX_TOASTS guard. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sileoMock } = vi.hoisted(() => ({
  sileoMock: {
    success: vi.fn((opts: { title: string }) => `id-success-${opts.title}`),
    error: vi.fn((opts: { title: string }) => `id-error-${opts.title}`),
    warning: vi.fn(
      (opts: { title: string; duration?: null }) =>
        `id-warning-${opts.duration === null ? 'sticky-' : ''}${opts.title}`,
    ),
    info: vi.fn((opts: { title: string }) => `id-info-${opts.title}`),
    action: vi.fn((opts: { title: string }) => `id-action-${opts.title}`),
    // Real sileo.promise takes (promise, opts). The mock signature MUST match
    // both args, otherwise calls.at(-1)?.[1] (the opts arg) is unreachable at
    // the type level (tuple length 1 → no element at index 1).
    promise: vi.fn(<T>(p: Promise<T>, _opts?: Record<string, unknown>) => p),
    dismiss: vi.fn(),
    clear: vi.fn(),
  },
}));

vi.mock('sileo', () => ({ sileo: sileoMock }));

beforeEach(() => {
  vi.resetModules();
  Object.values(sileoMock).forEach((fn) => {
    if (typeof fn === 'function' && 'mockReset' in fn) (fn as ReturnType<typeof vi.fn>).mockReset();
  });
  sileoMock.success.mockImplementation((opts) => `id-success-${opts.title}`);
  sileoMock.error.mockImplementation((opts) => `id-error-${opts.title}`);
  sileoMock.warning.mockImplementation(
    (opts) => `id-warning-${opts.duration === null ? 'sticky-' : ''}${opts.title}`,
  );
  sileoMock.info.mockImplementation((opts) => `id-info-${opts.title}`);
  sileoMock.action.mockImplementation((opts) => `id-action-${opts.title}`);
  sileoMock.promise.mockImplementation((p) => p);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function importFreshToast() {
  const mod = await import('@/shared/lib/toast');
  // sileo is loaded lazily on first emit; wait for it so the assertions below
  // can stay synchronous (they assert the proxy call, not the timing).
  await mod.preloadToasts();
  return mod.toast;
}

describe('toast — variant helpers proxy sileo', () => {
  it('TST.1 — success() invokes sileo.success with title+description, returns an id', async () => {
    const toast = await importFreshToast();
    const id = toast.success('Victoria', 'Has ganado');
    expect(sileoMock.success).toHaveBeenCalledWith({
      title: 'Victoria',
      description: 'Has ganado',
    });
    // The id is our own opaque handle, not sileo's: the chunk may not have
    // loaded when the caller gets it. It must still be usable with dismiss().
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
    toast.dismiss(id);
    expect(sileoMock.dismiss).toHaveBeenCalledWith('id-success-Victoria');
  });

  it('TST.2 — error() invokes sileo.error and supports omitted description', async () => {
    const toast = await importFreshToast();
    toast.error('Fallo');
    expect(sileoMock.error).toHaveBeenCalledWith({ title: 'Fallo', description: undefined });
  });

  it('TST.3 — warning() invokes sileo.warning', async () => {
    const toast = await importFreshToast();
    toast.warning('Atención', 'Allowance baja');
    expect(sileoMock.warning).toHaveBeenCalledWith({
      title: 'Atención',
      description: 'Allowance baja',
    });
  });

  it('TST.4 — info() invokes sileo.info', async () => {
    const toast = await importFreshToast();
    toast.info('Info', 'Detalles');
    expect(sileoMock.info).toHaveBeenCalledWith({ title: 'Info', description: 'Detalles' });
  });
});

describe('toast — guardedEmit MAX_TOASTS guard', () => {
  it('TST.5 — 4th emit at MAX=3 dismisses the OLDEST toast, never the whole stack', async () => {
    const toast = await importFreshToast();
    toast.success('a');
    toast.success('b');
    toast.success('c');
    expect(sileoMock.dismiss).not.toHaveBeenCalled();
    toast.success('d'); // 4th — evicts 'a' (oldest), keeps b/c visible
    expect(sileoMock.dismiss).toHaveBeenCalledTimes(1);
    expect(sileoMock.dismiss).toHaveBeenCalledWith('id-success-a');
    expect(sileoMock.clear).not.toHaveBeenCalled();
    expect(sileoMock.success).toHaveBeenCalledTimes(4);
  });

  it('TST.6 — setTimeout 6000ms removes ID from activeIds (next emit does not over-clear)', async () => {
    const toast = await importFreshToast();
    toast.success('a');
    toast.success('b');
    toast.success('c');
    // Advance past 6000ms cleanup window
    vi.advanceTimersByTime(6001);
    // Now activeIds should be empty; the 4th emit must NOT evict anything
    toast.success('d');
    expect(sileoMock.dismiss).not.toHaveBeenCalled();
    expect(sileoMock.clear).not.toHaveBeenCalled();
  });
});

describe('toast — sticky', () => {
  it('TST.7 — sticky() calls sileo.warning with duration:null', async () => {
    const toast = await importFreshToast();
    const id = toast.sticky('WS desconectado', 'Reintentando');
    expect(sileoMock.warning).toHaveBeenCalledWith({
      title: 'WS desconectado',
      description: 'Reintentando',
      duration: null,
    });
    // Sticky is the one flow that dismisses by an id it kept: it must reach sileo.
    toast.dismiss(id);
    expect(sileoMock.dismiss).toHaveBeenCalledWith('id-warning-sticky-WS desconectado');
  });

  it('TST.8 — sticky() at MAX evicts the oldest toast before emitting', async () => {
    const toast = await importFreshToast();
    toast.success('a');
    toast.success('b');
    toast.success('c');
    toast.sticky('stuck');
    expect(sileoMock.dismiss).toHaveBeenCalledWith('id-success-a');
    expect(sileoMock.clear).not.toHaveBeenCalled();
    expect(sileoMock.warning).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'stuck', duration: null }),
    );
  });
});

describe('toast — txPending', () => {
  it('TST.9 — txPending happy: sileo.promise invoked with promise + success/error handlers', async () => {
    const toast = await importFreshToast();
    const promise = Promise.resolve('ok');
    toast.txPending(promise, 'Depositando');
    expect(sileoMock.promise).toHaveBeenCalledWith(
      promise,
      expect.objectContaining({
        loading: { title: 'Depositando' },
      }),
    );
  });

  it('TST.10 — default successFn returns "Transacción confirmada"', async () => {
    const toast = await importFreshToast();
    toast.txPending(Promise.resolve('ok'), 'load');
    const args = sileoMock.promise.mock.calls.at(-1)?.[1] as {
      success: (d: unknown) => { title: string };
    };
    expect(args.success('ignored')).toMatchObject({ title: 'Transacción confirmada' });
  });

  it('TST.11 — default errorFn formats Error and non-Error inputs', async () => {
    const toast = await importFreshToast();
    toast.txPending(Promise.resolve('ok'), 'load');
    const args = sileoMock.promise.mock.calls.at(-1)?.[1] as {
      error: (e: unknown) => { title: string; description: string };
    };
    expect(args.error(new Error('boom'))).toMatchObject({
      title: 'Transacción fallida',
      description: 'boom',
    });
    expect(args.error('plain-string')).toMatchObject({
      title: 'Transacción fallida',
      description: 'plain-string',
    });
  });
});

describe('toast — action + dismiss + clear', () => {
  it('TST.12 — action() invokes sileo.action with button { title, onClick }', async () => {
    const toast = await importFreshToast();
    const onClick = vi.fn();
    toast.action('Allowance baja', 'Renovar', onClick, 'detalles');
    expect(sileoMock.action).toHaveBeenCalledWith({
      title: 'Allowance baja',
      description: 'detalles',
      button: { title: 'Renovar', onClick },
    });
  });

  it('TST.13 — dismiss() + clear() proxy sileo and reset activeIds', async () => {
    const toast = await importFreshToast();
    const id = toast.success('a');
    toast.dismiss(id);
    // The local id is translated to sileo's own id before dismissing.
    expect(sileoMock.dismiss).toHaveBeenCalledWith('id-success-a');
    toast.success('b');
    toast.success('c');
    toast.success('d');
    toast.clear();
    expect(sileoMock.clear).toHaveBeenCalledWith('bottom-right');
    // After clear, the next 3 emits must NOT trigger another clear
    sileoMock.clear.mockClear();
    toast.success('e');
    toast.success('f');
    toast.success('g');
    expect(sileoMock.clear).not.toHaveBeenCalled();
  });

  it('TST.14 — dismiss() before the chunk lands still dismisses on arrival', async () => {
    // Not preloaded: this is the first emit of a fresh module, so the sileo
    // import is still in flight when dismiss() is called.
    const { toast: fresh, preloadToasts } = await import('@/shared/lib/toast');
    const id = fresh.sticky('Descriptor tardío');
    fresh.dismiss(id);
    // Nothing has reached sileo yet, and nothing may throw.
    expect(sileoMock.warning).not.toHaveBeenCalled();

    await preloadToasts();
    await Promise.resolve();
    await Promise.resolve();

    // The intent was remembered: sileo never even created the toast.
    expect(sileoMock.warning).not.toHaveBeenCalled();
    expect(sileoMock.dismiss).not.toHaveBeenCalled();
  });
});
