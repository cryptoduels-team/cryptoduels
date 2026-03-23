'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

export interface HeroRevealProps {
  children: React.ReactNode;
}

export function HeroReveal({ children }: HeroRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.8 } });

    tl.from('.hero-eyebrow', { y: 60, opacity: 0 })
      .from('.hero-headline', { y: 60, opacity: 0 }, '-=0.5')
      .from('.hero-subheadline', { y: 40, opacity: 0 }, '-=0.4')
      .from('.hero-ctas', { y: 30, opacity: 0 }, '-=0.3')
      .from('.hero-trust', { y: 20, opacity: 0 }, '-=0.2')
      .from('.hero-visual', { opacity: 0, scale: 0.95, duration: 1 }, '-=0.6');
  }, { scope: containerRef });

  return <div ref={containerRef}>{children}</div>;
}
