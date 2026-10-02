/**
 * gsap-config tests — lazy GSAP/plugin loading and official registration.
 *
 * Production crash 2026-10-02: gsap/ScrollSmoother was dynamically imported
 * but NEVER registered with core — ScrollSmoother.create() threw
 * "TypeError: p is not a function" and GSAP warned
 * "Please gsap.registerPlugin(ScrollSmoother)" on every landing visit.
 *
 * Contract (GSAP official requirement): every dynamically loaded plugin must
 * be registered with core BEFORE use, registration must happen only after all
 * imports resolve, nothing is exposed until registration succeeds (a loaded
 * but unregistered plugin is a crash, not a degradation), and a failed load
 * must be retryable instead of disabling GSAP for the session.
 */

import { describe, expect, it, vi } from 'vitest';

// Shared failure switch: lets tests force a registration failure on a FRESH
// module instance (after vi.resetModules the factory re-runs and reads this).
const gsapState = vi.hoisted(() => ({ failRegister: false }));

vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(() => {
      if (gsapState.failRegister) throw new Error('registration failed');
    }),
    config: vi.fn(),
    quickTo: vi.fn(() => vi.fn()),
  },
}));

vi.mock('@gsap/react', () => ({
  useGSAP: { id: 'useGSAP' },
}));

vi.mock('gsap/SplitText', () => ({
  SplitText: { id: 'SplitText' },
}));

vi.mock('gsap/ScrollSmoother', () => ({
  ScrollSmoother: { id: 'ScrollSmoother' },
}));

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { SplitText } from 'gsap/SplitText';
import { getScrollSmoother, getSplitText, initGsap, quickTo } from '@/landing/gsap-config';

describe('gsap-config — lazy load + official plugin registration', () => {
  it('GC.1 — registers useGSAP, SplitText and ScrollSmoother with core after load', async () => {
    await initGsap();

    expect(getScrollSmoother()).not.toBeNull();
    expect(getSplitText()).not.toBeNull();
    expect(gsap.registerPlugin).toHaveBeenCalledWith(useGSAP, SplitText, ScrollSmoother);
  });

  it('GC.2 — initGsap is idempotent: plugins still present, registration not duplicated by re-await', async () => {
    await initGsap();
    const callsAfterFirst = vi.mocked(gsap.registerPlugin).mock.calls.length;

    await initGsap();

    expect(getScrollSmoother()).not.toBeNull();
    expect(vi.mocked(gsap.registerPlugin).mock.calls.length).toBe(callsAfterFirst);
  });

  it('GC.3 — cold start: getters are null before any load and populated after', async () => {
    // Review advisory R3-weaknulltest: the cold-start null state must be
    // asserted on a FRESH module instance, not after other tests loaded it.
    vi.resetModules();
    gsapState.failRegister = false;

    const fresh = await import('@/landing/gsap-config');
    expect(fresh.getScrollSmoother()).toBeNull();
    expect(fresh.getSplitText()).toBeNull();

    await fresh.initGsap();
    expect(fresh.getScrollSmoother()).not.toBeNull();
    expect(fresh.getSplitText()).not.toBeNull();
  });

  it('GC.4 — failed registration exposes nothing and the next initGsap retries', async () => {
    // Review advisories R3-regfail (WARNING) + R3-noretry: if registerPlugin
    // throws, loaded-but-unregistered plugins must NOT become visible (that
    // is the production crash class), and the cached promise must not pin
    // that failure for the whole session — a later initGsap retries.
    vi.resetModules();
    gsapState.failRegister = true;

    const fresh = await import('@/landing/gsap-config');
    await fresh.initGsap();

    expect(fresh.getScrollSmoother()).toBeNull();
    expect(fresh.getSplitText()).toBeNull();

    gsapState.failRegister = false;
    await fresh.initGsap();

    expect(fresh.getScrollSmoother()).not.toBeNull();
    expect(fresh.getSplitText()).not.toBeNull();
  });

  it('GC.5 — quickTo skips same-value calls (GSAP resetTo warning spam)', async () => {
    // Production: 94 "rotateY not eligible for reset" warnings — quickTo
    // called with an unchanged value re-enters resetTo, which cannot match
    // the compound-transform PropTween and warns every call. The wrapper
    // must forward only value changes and seed with initialValue.
    await initGsap();
    const element = document.createElement('div');
    const setter = vi.fn((_value: number) => {});
    vi.mocked(gsap.quickTo)
      .mockClear()
      .mockReturnValue(setter as never);

    const rotate = quickTo(element, 'rotationY', { duration: 0.5 }, 0);

    rotate(0); // same as seed — skipped, setter never created a call
    rotate(0); // still skipped
    expect(setter).not.toHaveBeenCalled();

    rotate(15); // change — forwarded
    expect(setter).toHaveBeenCalledTimes(1);
    expect(setter).toHaveBeenCalledWith(15);

    rotate(15); // no change — skipped
    expect(setter).toHaveBeenCalledTimes(1);

    rotate(0); // back to seed — forwarded (real change from 15)
    expect(setter).toHaveBeenCalledTimes(2);

    // Review advisory R3-dedup-no-type-guard: non-finite values never equal
    // any tracked last and must not reach the setter.
    rotate(Number.NaN);
    rotate(Number.POSITIVE_INFINITY);
    expect(setter).toHaveBeenCalledTimes(2);
  });

  it('GC.7 — non-finite initialValue seed is rejected (first no-op still skipped)', async () => {
    // Review advisory R3-quickto-seed-unvalidated: a non-finite seed would
    // silently disable the first same-value skip. The seed must fall back to
    // null (first call forwards) — symmetric with the value path.
    await initGsap();
    const element = document.createElement('div');
    const setter = vi.fn((_value: number) => {});
    vi.mocked(gsap.quickTo)
      .mockClear()
      .mockReturnValue(setter as never);

    const rotate = quickTo(element, 'rotationY', { duration: 0.5 }, Number.NaN);

    rotate(0); // unseeded: the first call forwards (documented asymmetry fix)
    expect(setter).toHaveBeenCalledTimes(1);
    expect(setter).toHaveBeenCalledWith(0);

    rotate(0); // now tracked — skipped
    expect(setter).toHaveBeenCalledTimes(1);
  });
});
