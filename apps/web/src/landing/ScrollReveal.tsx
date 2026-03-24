'use client';

import type { ReactNode } from 'react';
import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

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

      if (staggerSelector) {
        // Batch mode: stagger multiple children
        const elements = gsap.utils.toArray(staggerSelector, container) as Element[];
        if (elements.length) {
          // Use fromTo (not from) to guarantee final visible state
          gsap.fromTo(
            elements,
            { y: 60, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.8,
              stagger,
              ease: 'power3.out',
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
          { y: 40, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.8,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: container,
              start: 'top 85%',
              toggleActions: 'play none none none',
            },
          },
        );
      }
    },
    { scope: containerRef },
  );

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}
