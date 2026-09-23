'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type { MouseEvent, ReactNode } from 'react';
import { useRef } from 'react';
import { quickTo } from '@/landing/gsap-config';

export interface HeroRevealProps {
  children: ReactNode;
}

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duration = prefersReduced ? 0 : 1.0;

      // quickTo: pointer-reactive hero visual (mouse follower)
      // Uses gsap.quickTo for frame-rate-throttled rotation — faster than
      // gsap.to() per mousemove event.
      const visualRef = containerRef.current?.querySelector<HTMLElement>('.hero-visual');
      const rotateToX = quickTo(visualRef as Element | null, 'rotateY', {
        duration: 0.5,
        ease: 'expo.out',
      });

      // Mouse follower handlers — defined inline inside useGSAP so they
      // capture the latest rotateToX reference (scope: containerRef ensures
      // GSAP re-runs on ref changes).
      const onMouseMove = (e: MouseEvent) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const x = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 to 0.5
        rotateToX(x * 20); // ±10° rotation
      };

      const onMouseLeave = () => {
        rotateToX(0);
      };

      const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration } });

      // Use autoAlpha (not opacity) — sets visibility:hidden at 0,
      // preventing invisible elements from blocking pointer interactions.
      tl.fromTo('.hero-eyebrow', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 })
        .fromTo('.hero-headline', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.5')
        .fromTo('.hero-subheadline', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.4')
        .fromTo('.hero-ctas', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.3')
        .fromTo('.hero-trust', { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.2')
        .fromTo(
          '.hero-visual',
          { autoAlpha: 0, scale: 0.97 },
          { autoAlpha: 1, scale: 1, duration: 1 },
          '-=0.6',
        );

      containerRef.current?.addEventListener('mousemove', onMouseMove as unknown as EventListener, {
        passive: true,
      });
      containerRef.current?.addEventListener(
        'mouseleave',
        onMouseLeave as unknown as EventListener,
        {
          passive: true,
        },
      );

      // Cleanup: remove listeners on unmount (gsap-performance/pattern-ticker-remove)
      return () => {
        containerRef.current?.removeEventListener(
          'mousemove',
          onMouseMove as unknown as EventListener,
        );
        containerRef.current?.removeEventListener(
          'mouseleave',
          onMouseLeave as unknown as EventListener,
        );
      };
    },
    { scope: containerRef },
  );

  return <div ref={containerRef}>{children}</div>;
}
