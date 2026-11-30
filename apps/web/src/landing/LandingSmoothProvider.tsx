'use client';

/**
 * LandingSmoothProvider — wraps landing page content in a ScrollSmoother.
 *
 * ScrollSmoother smooths native scroll by applying a CSS transform to the
 * content area, driven by an internal rAF loop. It is landing-page-only
 * (gsap-scrolltrigger rule): never used inside app/game routes.
 *
 * Touch devices: ScrollSmoother's built-in `smoothTouch` defaults to true,
 * which degrades UX on mobile (scroll feels heavy). Official guidance
 * (gsap.com/docs/ScrollSmoother): set `smoothTouch: false` on touch devices.
 *
 * Reduced motion: the smoother is skipped entirely when `prefers-reduced-motion`
 * is active (gsap-core rule).
 *
 * CLS prevention: initialization is deferred to after the first paint
 * (two rAFs) so the initial layout is stable and the wrapper's full-content
 * height → viewport-height reflow does not shift the page.
 *
 * Implementation: creates ScrollSmoother targeting `#smooth-wrapper` /
 * `#smooth-content` divs injected around children. On unmount, reverts the
 * smoother so the DOM returns to its original structure.
 *
 * @see https://gsap.com/docs/ScrollSmoother/
 */
import { useEffect, useState } from 'react';
import { getScrollSmoother, initGsap } from '@/landing/gsap-config';

interface ScrollSmootherConstructor {
  create: (config: {
    wrapper: string;
    content: string;
    smooth: number;
    normalizeScroll: boolean;
    smoothTouch: boolean;
  }) => ScrollSmootherInstance;
}

/** The slice of the instance the provider owns: unmount must be able to
 * destroy it (the class is typed at the load boundary in gsap-config). */
interface ScrollSmootherInstance {
  revert: () => void;
}

// Plugin registration lives in gsap-config.ts (single GSAP entry point,
// lazy-loaded: the static import here broke SSR/jsdom — gsap-core rules).

export interface LandingSmoothProviderProps {
  children: React.ReactNode;
}

export function LandingSmoothProvider({ children }: LandingSmoothProviderProps) {
  // Chunk-load state: null until gsap-config resolves ScrollSmoother. When the
  // late import lands, this state bump triggers the rAF init effect — without
  // it, a single-mount SPA session where the first run raced the chunk would
  // never get smooth scrolling.
  const [smoother, setSmoother] = useState<unknown>(() => getScrollSmoother());

  useEffect(() => {
    if (smoother) return;
    let active = true;
    // Bounded retry loop (review advisory R3-retrygap): if the first load
    // fails, gsap-config resets its cached promise but nobody re-calls it on
    // a single-mount session — without this loop smooth scrolling would stay
    // disabled until a remount.
    const maxAttempts = 3;
    (async () => {
      for (let attempt = 1; active && attempt <= maxAttempts; attempt++) {
        await initGsap();
        const loaded = getScrollSmoother();
        if (!active) return;
        if (loaded) {
          // Wrap in a functional update: useState's basicStateReducer CALLS
          // any function-shaped dispatch with the previous state, so
          // dispatching the raw ScrollSmoother class invoked its constructor
          // without `new` and crashed the landing (production incident
          // 2026-10-02). The wrapper makes React store the value as-is.
          setSmoother(() => loaded);
          return;
        }
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [smoother]);

  // deps [smoother]: the only reactive value; prefersReduced is read once
  // per effect run (intentional — a mid-session OS toggle re-evaluates on
  // next mount, not live).
  useEffect(() => {
    if (!smoother) return;
    // Skip under reduced motion (gsap-core / gsap-performance).
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;
    // Defer ScrollSmoother until after the first paint so the initial
    // layout is stable. This prevents CLS when the wrapper (full
    // content height) collapses to viewport height after content has
    // already painted.
    let created: ScrollSmootherInstance | null = null;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        created = (smoother as ScrollSmootherConstructor).create({
          wrapper: '#smooth-wrapper',
          content: '#smooth-content',
          // 0.65, not 1.2: smooth is the seconds the content takes to catch up
          // with the wheel, so 1.2 read as lag, not as polish. Below ~0.4 the
          // smoothing stops being perceptible and only its cost remains.
          smooth: 0.65,
          normalizeScroll: false,
          smoothTouch: false,
        });
      });
    });
    // Cleanup owns BOTH frames and the instance: a cancelled rAF chain
    // leaves no orphan creation, and a created smoother is reverted so its
    // internal rAF loop and the content transform do not outlive the
    // landing (R1 C1 — the pre-fix cleanup only cancelled raf1).
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      created?.revert();
    };
  }, [smoother]);

  return (
    <div
      id="smooth-wrapper"
      // Set explicit height before GSAP takes over so the initial paint
      // does not contain the full scrollable content (which would then
      // collapse to viewport height and cause massive CLS).
      style={{ height: '100vh' }}
    >
      <div id="smooth-content">{children}</div>
    </div>
  );
}
