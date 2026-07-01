'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { ReactNode } from 'react';
import { useRef } from 'react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  /** CSS selector for child elements to stagger */
  staggerSelector?: string;
  /** Stagger delay between elements */
  stagger?: number;
}

export function ScrollReveal({
  children,
  className,
  staggerSelector,
  stagger = 0.15,
}: ScrollRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const container = containerRef.current;
      if (!container) return;

      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: '(min-width: 768px)',
          reduceMotion: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          const duration = reduceMotion ? 0 : 0.8;

          if (staggerSelector) {
            // Batch mode: stagger multiple children
            const elements = gsap.utils.toArray(staggerSelector, container) as Element[];
            if (elements.length) {
              // Use autoAlpha (not opacity) — visibility:hidden prevents pointer blocking
              gsap.fromTo(
                elements,
                { y: 30, autoAlpha: 0 },
                {
                  y: 0,
                  autoAlpha: 1,
                  duration,
                  stagger,
                  ease: 'expo.out',
                  scrollTrigger: {
                    trigger: container,
                    start: 'top 85%',
                    toggleActions: 'play none none none',
                  },
                },
              );
            }
          } else {
            // Single element reveal
            gsap.fromTo(
              container,
              { y: 24, autoAlpha: 0 },
              {
                y: 0,
                autoAlpha: 1,
                duration,
                ease: 'expo.out',
                scrollTrigger: {
                  trigger: container,
                  start: 'top 85%',
                  toggleActions: 'play none none none',
                },
              },
            );
          }
        },
      );

      return () => {
        mm.revert();
      };
    },
    { scope: containerRef },
  );

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}
