import { describe, expect, it } from 'vitest';
import { runTracked, settleAll, sleepWithSignal } from './async-utils.js';

describe('settleAll — resolves when every promise settles or the timeout fires', () => {
  it('SA.1 — resolves immediately on an empty set', async () => {
    const start = Date.now();
    await settleAll(new Set(), 1_000);
    expect(Date.now() - start).toBeLessThan(100);
  });

  it('SA.2 — resolves once all promises settle, before the timeout', async () => {
    const done: Promise<unknown>[] = [
      Promise.resolve('a'),
      Promise.reject(new Error('b')).catch(() => 'b'),
    ];
    const start = Date.now();
    await settleAll(new Set(done), 5_000);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it('SA.3 — resolves at the timeout when a promise never settles', async () => {
    const never = new Promise<unknown>(() => {});
    const start = Date.now();
    await settleAll(new Set([never]), 50);
    expect(Date.now() - start).toBeGreaterThanOrEqual(40);
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  it('SA.4 — a rejected promise counts as settled, not as a failure', async () => {
    // Rejection must not leave `remaining` short of zero or throw out of
    // settleAll: the caller is waiting for a drain, not for a result.
    const rejected = Promise.reject(new Error('boom'));
    rejected.catch(() => {});
    await expect(settleAll(new Set([rejected]), 5_000)).resolves.toBeUndefined();
  });
});

describe('sleepWithSignal — a sleep that can be aborted', () => {
  it('SW.1 — resolves after the delay when not aborted', async () => {
    const start = Date.now();
    await sleepWithSignal(30, new AbortController().signal);
    expect(Date.now() - start).toBeGreaterThanOrEqual(20);
  });

  it('SW.2 — rejects immediately when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(sleepWithSignal(5_000, controller.signal)).rejects.toThrow('AbortError');
  });

  it('SW.3 — rejects when aborted during the sleep, without waiting it out', async () => {
    const controller = new AbortController();
    const start = Date.now();
    const sleeping = sleepWithSignal(5_000, controller.signal);
    setTimeout(() => controller.abort(), 20);
    await expect(sleeping).rejects.toThrow('AbortError');
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});

describe('runTracked — track a promise in a set until it settles', () => {
  it('RT.1 — the promise is in the set while running and gone after', async () => {
    const inflight = new Set<Promise<unknown>>();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });

    const running = runTracked(inflight, () => gate.then(() => 'done'));
    expect(inflight.size).toBe(1);

    release();
    await expect(running).resolves.toBe('done');
    expect(inflight.size).toBe(0);
  });

  it('RT.2 — a rejecting operation still clears the set and propagates', async () => {
    const inflight = new Set<Promise<unknown>>();
    await expect(runTracked(inflight, () => Promise.reject(new Error('boom')))).rejects.toThrow(
      'boom',
    );
    expect(inflight.size).toBe(0);
  });
});
