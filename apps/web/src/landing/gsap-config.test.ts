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
    // The provider calls ticker.lagSmoothing(500) after registration
    // (gsap-performance rules) — the mock must carry the ticker method.
    ticker: { lagSmoothing: vi.fn() },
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

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: { id: 'ScrollTrigger', refresh: vi.fn() },
}));

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { getScrollSmoother, getSplitText, initGsap, quickTo } from '@/landing/gsap-config';

describe('gsap-config — lazy load + official plugin registration', () => {
  it('GC.1 — registers useGSAP, SplitText and ScrollSmoother with core after load', async () => {
    await initGsap();

    expect(getScrollSmoother()).not.toBeNull();
    expect(getSplitText()).not.toBeNull();
    expect(gsap.registerPlugin).toHaveBeenCalledWith(
      useGSAP,
      SplitText,
      ScrollSmoother,
      ScrollTrigger,
    );
  });

  it('GC.6 — refreshes ScrollTrigger once document.fonts.ready resolves (F5 race)', async () => {
    // F5 race (production report): on reload the JS bundle arrives from cache
    // BEFORE the webfonts finish, GSAP/ScrollTrigger measure positions with
    // the fallback font, and the real font's swap shifts the layout —
    // misaligned triggers make the landing animations flicker and play
    // corrupted. Official remedy (GSAP docs/community): recalculate all
    // ScrollTrigger positions once fonts are ready. On direct entry the
    // chunks arrive after the fonts, so this refresh is a harmless no-op.
    vi.resetModules();
    gsapState.failRegister = false;

    let resolveReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready },
    });

    try {
      const fresh = await import('@/landing/gsap-config');
      await fresh.initGsap();
      await Promise.resolve();
      expect(vi.mocked(ScrollTrigger.refresh)).not.toHaveBeenCalled();

      resolveReady();
      await Promise.resolve();
      await Promise.resolve();
      expect(vi.mocked(ScrollTrigger.refresh)).toHaveBeenCalledTimes(1);
    } finally {
      // Restore the jsdom default so unrelated suites are unaffected.
      Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });

  it('GC.9 — fonts.ready rejection logs the structured diagnostic (defensive path)', async () => {
    // R3 review gap: the rejection handler is production observability for an
    // engine-level anomaly — without a test, a regression that drops the
    // handler would leave F5 misalignment undiagnosable. Spec says fonts.ready
    // only resolves; this pins the defensive branch anyway.
    vi.resetModules();
    gsapState.failRegister = false;
    vi.mocked(ScrollTrigger.refresh).mockClear();

    let rejectReady!: (reason: unknown) => void;
    const ready = new Promise<void>((_resolve, reject) => {
      rejectReady = reject;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready },
    });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const fresh = await import('@/landing/gsap-config');
      await fresh.initGsap();
      rejectReady(new Error('engine anomaly'));
      await Promise.resolve();
      await Promise.resolve();

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const payload = JSON.parse(String(warnSpy.mock.calls[0][0]));
      expect(payload.action).toBe('fonts_ready_refresh_failed');
      expect(payload.error).toBe('engine anomaly');
      // The refresh must NOT fire on the rejection path.
      expect(vi.mocked(ScrollTrigger.refresh)).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });

  it('GC.7 — environments without document.fonts still load GSAP cleanly', async () => {
    vi.resetModules();
    gsapState.failRegister = false;
    Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });

    try {
      const fresh = await import('@/landing/gsap-config');
      await expect(fresh.initGsap()).resolves.toBeUndefined();
      expect(fresh.getScrollSmoother()).not.toBeNull();
    } finally {
      Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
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

  it('GC.8 — non-finite initialValue seed is rejected (first no-op still skipped)', async () => {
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
