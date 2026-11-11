'use client';

import { useGSAP } from '@gsap/react';

/**
 * HeroReveal — GSAP scrolltelling wrapper for the hero section.
 *
 * On mount, creates a timeline that reveals 6 hero elements with staggered
 * slide-up + fade-in, and wires a pointer-reactive mouse follower to the
 * hero visual (quickTo).
 *
 * SplitText (gsap-plugins): on first paint, splits the headline into
 * <span class="hero-char"> characters and animates them in with stagger.
 * Respects prefers-reduced-motion (skips SplitText, uses duration: 0).
 *
 * @see https://gsap.com/docs/v3/Plugins/SplitText/
 * @see gsap-core/gsap-context
 * @see gsap-performance/pattern-quickTo
 */
import gsap from 'gsap';
import type { MouseEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { getSplitText, initGsap, quickTo } from '@/landing/gsap-config';
import { logLandingWarning } from '@/landing/landing-log';

export interface HeroRevealProps {
  children: ReactNode;
}

// ─── Main component ──────────────────────────────────────────────────

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Readiness gate for the LAZILY loaded GSAP plugins (SplitText lives behind
  // initGsap()'s dynamic imports). Production report 2026-10-03 (live deploy):
  // hydration can beat the chunk resolution, so getSplitText() was null when
  // this component mounted — the char-entrance split was silently skipped and
  // NEVER retried (the headline block still slid, which reads as a truncated
  // animation). quickTo has the same dependency: with the core not yet
  // registered it returns a permanent no-op setter. LandingSmoothProvider
  // already solves this class of race with a bounded retry + state bump;
  // this component now uses the same pattern. The static gsap import (used
  // by the reveal timeline) has no chunk race, so that effect stays
  // dependency-free.
  const [gsapReady, setGsapReady] = useState(() => getSplitText() !== null);

  useEffect(() => {
    if (gsapReady) return;
    let active = true;
    // The retry loop sleeps between attempts. Without this handle the timer
    // outlives the component: the worker closes while the loop is still
    // sleeping, and the loop then resumes and logs into a torn-down channel
    // (`EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was
    // pending`). Clearing it on unmount is the standard React cleanup and the
    // same "no dangling timer" invariant the saga code holds itself to.
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let wakeRetry: (() => void) | undefined;
    const maxAttempts = 3;
    (async () => {
      for (let attempt = 1; active && attempt <= maxAttempts; attempt++) {
        // initGsap resolves on its own handled-failure path; the catch keeps
        // an unexpected rejection from becoming an unhandled promise
        // rejection inside this fire-and-forget loop.
        try {
          await initGsap();
        } catch (error) {
          if (!active) return;
          logLandingWarning(
            JSON.stringify({
              action: 'hero_gsap_retry_failed',
              attempt,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
        if (!active) return;
        if (getSplitText() !== null) {
          setGsapReady(true);
          return;
        }
        if (attempt < maxAttempts) {
          await new Promise<void>((resolve) => {
            wakeRetry = resolve;
            retryTimer = setTimeout(resolve, 250 * attempt);
          });
        }
      }
      // Retry exhausted without the plugin: the char entrance stays off for
      // this mount. Make the degradation diagnosable instead of silent —
      // this is the exact failure class the readiness gate exists for.
      if (active) {
        logLandingWarning(
          JSON.stringify({
            action: 'hero_gsap_unavailable',
            attempts: maxAttempts,
            note: 'hero char entrance disabled for this mount',
          }),
        );
      }
    })();
    return () => {
      active = false;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      // Clearing the timer alone leaves the await above pending forever: the
      // resolve callback never runs and the loop never reaches its `active`
      // check. Wake it so the frame can finish and be collected.
      wakeRetry?.();
    };
  }, [gsapReady]);

  // ── Timeline: sequential hero reveal (static gsap — no chunk race) ──
  useGSAP(
    () => {
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duration = prefersReduced ? 0 : 0.7;

      const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration } });
      tl.fromTo('.hero-eyebrow', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 })
        .fromTo('.hero-headline', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.5')
        .fromTo('.hero-subheadline', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.4')
        .fromTo('.hero-ctas', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.3')
        .fromTo('.hero-trust', { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.2')
        .fromTo(
          '.hero-visual',
          { autoAlpha: 0, scale: 0.97 },
          { autoAlpha: 1, scale: 1, duration: 0.7 },
          '-=0.6',
        );
    },
    { scope: containerRef },
  );

  // ── SplitText — character entrance for the hero headline ─────
  // Official autoSplit + onSplit pattern (gsap.com/docs/v3/Plugins/
  // SplitText): on F5 the JS bundle executes before the webfonts finish,
  // so a plain split measures char positions with the FALLBACK font and
  // the font swap corrupts the animation (flicker / broken reveal).
  // autoSplit: true reverts and re-splits when fonts load, and onSplit
  // re-creates the tween against the fresh chars — SplitText reverts the
  // old one and syncs totalTime, so the reveal stays seamless.
  // Gated on gsapReady: only runs once the lazy chunk has resolved.
  useGSAP(
    () => {
      if (!gsapReady) return;
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) return;

      const splitCtor = getSplitText();
      // gsapReady implies the config resolved and the ctor is the typed
      // mirror (the loader guarantees the shape once registration succeeds).
      // The null check is runtime defense-in-depth, not a type need.
      if (!splitCtor) return;

      // Use containerRef.current scoped to the wrapper; falls back to
      // document for SSR-safe testing where the ref may not be set yet.
      const scope = containerRef.current ?? document;
      const headlineEl = scope.querySelector<HTMLElement>(
        '.hero-headline h1, .hero-headline span[style]',
      );
      if (!headlineEl) return;

      const split = splitCtor.create(headlineEl, {
        type: 'chars',
        charsClass: 'hero-char',
        autoSplit: true,
        onSplit: (self) =>
          // Animate characters in with stagger (transform only).
          gsap.from(self.chars, {
            y: 60,
            autoAlpha: 0,
            stagger: 0.02,
            duration: 0.6,
            ease: 'power3.out',
          }),
      });

      return () => {
        split.revert();
      };
    },
    // revertOnUpdate: on the gsapReady flip, revert the previous context
    // (split instance / listeners) before re-running — prevents double-wire.
    { scope: containerRef, dependencies: [gsapReady], revertOnUpdate: true },
  );

  // ── Mouse follower (quickTo) — needs the registered core ────
  useGSAP(
    () => {
      if (!gsapReady) return;

      const visualRef = containerRef.current?.querySelector<HTMLElement>('.hero-visual');
      // "rotationY" is the canonical GSAP transform property name. Passing the
      // alias "rotateY" made every resetTo() miss its PropTween (CSSPlugin
      // normalizes the alias into the compound transform) and warn "rotateY
      // not eligible for reset" on EVERY call — 94 warnings in production.
      // The seed 0 skips the first no-op call.
      const rotateToX = quickTo(
        visualRef ?? null,
        'rotationY',
        {
          duration: 0.5,
          ease: 'expo.out',
        },
        0,
      );

      const onMouseMove = (e: MouseEvent) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        rotateToX(x * 20);
      };

      const onMouseLeave = () => {
        rotateToX(0);
      };

      // Capture the container NOW: on unmount React detaches refs before
      // running passive cleanups, so containerRef.current is already null at
      // cleanup time and the optional-chained form was a silent no-op
      // (review advisory R3-heroreveal-cleanup-contract).
      const container = containerRef.current;
      container?.addEventListener('mousemove', onMouseMove as unknown as EventListener, {
        passive: true,
      });
      container?.addEventListener('mouseleave', onMouseLeave as unknown as EventListener, {
        passive: true,
      });

      return () => {
        container?.removeEventListener('mousemove', onMouseMove as unknown as EventListener);
        container?.removeEventListener('mouseleave', onMouseLeave as unknown as EventListener);
      };
    },
    // revertOnUpdate: same flip semantics as the split effect above.
    { scope: containerRef, dependencies: [gsapReady], revertOnUpdate: true },
  );

  return <div ref={containerRef}>{children}</div>;
}
