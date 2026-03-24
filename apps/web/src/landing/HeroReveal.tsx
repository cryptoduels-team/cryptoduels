'use client';

import type { ReactNode } from 'react';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

export interface HeroRevealProps {
  children: ReactNode;
}

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.8 } });

      // Use fromTo (not from) to guarantee final visible state even if animation is interrupted
      tl.fromTo('.hero-eyebrow', { y: 60, opacity: 0 }, { y: 0, opacity: 1 })
        .fromTo('.hero-headline', { y: 60, opacity: 0 }, { y: 0, opacity: 1 }, '-=0.5')
        .fromTo('.hero-subheadline', { y: 40, opacity: 0 }, { y: 0, opacity: 1 }, '-=0.4')
        .fromTo('.hero-ctas', { y: 30, opacity: 0 }, { y: 0, opacity: 1 }, '-=0.3')
        .fromTo('.hero-trust', { y: 20, opacity: 0 }, { y: 0, opacity: 1 }, '-=0.2')
        .fromTo(
          '.hero-visual',
          { opacity: 0, scale: 0.95 },
          { opacity: 1, scale: 1, duration: 1 },
          '-=0.6',
        );
    },
    { scope: containerRef },
  );

  return <div ref={containerRef}>{children}</div>;
}
