'use client';

import { useGSAP } from '@gsap/react';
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
 * is active (gsap-core, gsap-performance rule).
 *
 * Implementation: creates ScrollSmoother targeting `#smooth-wrapper` /
 * `#smooth-content` divs injected around children. On unmount, reverts the
 * smoother so the DOM returns to its original structure.
 *
 * @see https://gsap.com/docs/ScrollSmoother/
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { getScrollSmoother } from '@/landing/gsap-config';

interface ScrollSmootherConstructor {
  create: (config: {
    wrapper: string;
    content: string;
    smooth: number;
    normalizeScroll: boolean;
    smoothTouch: boolean;
  }) => void;
}

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface LandingSmoothProviderProps {
  children: React.ReactNode;
}

export function LandingSmoothProvider({ children }: LandingSmoothProviderProps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useGSAP(
    () => {
      // Skip smoother under reduced motion (gsap-performance / gsap-core).
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) return;

      const ScrollSmoother = getScrollSmoother();
      // Progressive enhancement: on a cold first visit the dynamic plugin
      // chunk resolves AFTER this hook runs (race — production crash
      // 2026-10-02). Skipping is safe; the next mount gets the smoother.
      // Never crash the whole landing over a cosmetic effect.
      if (!ScrollSmoother) return;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call
      (ScrollSmoother as ScrollSmootherConstructor).create({
        wrapper: '#smooth-wrapper',
        content: '#smooth-content',
        smooth: 1.2,
        normalizeScroll: false,
        smoothTouch: false,
      });
    },
    { revertOnUpdate: true },
  );

  return (
    <div id="smooth-wrapper">
      <div id="smooth-content">{children}</div>
    </div>
  );
}
