'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { cn } from '@/shared/lib/cn';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

interface ScrollRevealProps {
  children: React.ReactNode;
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

      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        if (staggerSelector) {
          const elements = gsap.utils.toArray(staggerSelector, container) as Element[];
          gsap.set(elements, { opacity: 1, y: 0 });
        }
        return;
      }

      if (staggerSelector) {
        // Batch mode: stagger multiple children
        const elements = gsap.utils.toArray(staggerSelector, container) as Element[];
        if (elements.length) {
          gsap.to(elements, {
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
          });
        }
      } else {
        // Single element reveal
        gsap.to(container, {
          y: 0,
          opacity: 1,
          duration: 0.8,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: container,
            start: 'top 85%',
            toggleActions: 'play none none none',
          },
        });
      }
    },
    { scope: containerRef },
  );

  return (
    <div ref={containerRef} className={cn(!staggerSelector && 'opacity-0 translate-y-[60px]', className)}>
      {children}
    </div>
  );
}
