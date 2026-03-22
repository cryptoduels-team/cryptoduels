'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

interface HeroRevealProps {
  children: React.ReactNode;
}

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      gsap.set('.hero-eyebrow, .hero-headline, .hero-subheadline, .hero-ctas, .hero-trust, .hero-visual',
        { opacity: 1, y: 0, scale: 1 });
      return;
    }

    const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.8 } });

    tl.to('.hero-eyebrow', { y: 0, opacity: 1 })
      .to('.hero-headline', { y: 0, opacity: 1 }, '-=0.5')
      .to('.hero-subheadline', { y: 0, opacity: 1 }, '-=0.4')
      .to('.hero-ctas', { y: 0, opacity: 1 }, '-=0.3')
      .to('.hero-trust', { y: 0, opacity: 1 }, '-=0.2')
      .to('.hero-visual', { opacity: 1, scale: 1, duration: 1 }, '-=0.6');
  }, { scope: containerRef });

  return <div ref={containerRef}>{children}</div>;
}
