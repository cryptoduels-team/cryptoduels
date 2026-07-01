'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type { ReactNode } from 'react';
import { useRef } from 'react';

gsap.registerPlugin(useGSAP);

export interface HeroRevealProps {
  children: ReactNode;
}

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: '(min-width: 768px)',
          reduceMotion: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          const tl = gsap.timeline({
            defaults: { ease: 'expo.out', duration: reduceMotion ? 0 : 1.0 },
          });

          // Use autoAlpha (not opacity) — sets visibility:hidden at 0,
          // preventing invisible elements from blocking pointer interactions.
          tl.fromTo('.hero-eyebrow', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 })
            .fromTo('.hero-headline', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.5')
            .fromTo(
              '.hero-subheadline',
              { y: 24, autoAlpha: 0 },
              { y: 0, autoAlpha: 1 },
              '-=0.4',
            )
            .fromTo('.hero-ctas', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.3')
            .fromTo('.hero-trust', { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, '-=0.2')
            .fromTo(
              '.hero-visual',
              { autoAlpha: 0, scale: 0.97 },
              { autoAlpha: 1, scale: 1, duration: reduceMotion ? 0 : 1 },
              '-=0.6',
            );
        },
      );

      return () => {
        mm.revert();
      };
    },
    { scope: containerRef },
  );

  return <div ref={containerRef}>{children}</div>;
}
