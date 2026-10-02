/**
 * gsap-config tests — lazy GSAP/plugin loading and official registration.
 *
 * Production crash 2026-10-02: gsap/ScrollSmoother was dynamically imported
 * but NEVER registered with core — ScrollSmoother.create() threw
 * "TypeError: p is not a function" and GSAP warned
 * "Please gsap.registerPlugin(ScrollSmoother)" on every landing visit.
 *
 * Contract (GSAP official requirement): every dynamically loaded plugin must
 * be registered with core BEFORE use, and registration must happen only after
 * all imports resolve (a plugin imported but unregistered is a crash, not a
 * degradation).
 */

import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    config: vi.fn(),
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
import { getScrollSmoother, getSplitText, initGsap } from '@/landing/gsap-config';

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

  it('GC.3 — getters are null-safe before load completes (SSR/test degradation)', async () => {
    // A fresh module evaluation would start with nulls; here we assert the
    // getters never throw regardless of load state.
    expect(() => {
      renderHook(() => getSplitText());
      renderHook(() => getScrollSmoother());
    }).not.toThrow();
    await waitFor(() => expect(getScrollSmoother()).not.toBeNull());
  });
});
