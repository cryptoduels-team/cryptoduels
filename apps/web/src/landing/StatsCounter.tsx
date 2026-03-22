'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

interface StatItem {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
}

interface StatsCounterProps {
  stats: StatItem[];
}

export function StatsCounter({ stats }: StatsCounterProps) {
  const containerRef = useRef<HTMLDListElement>(null);

  useGSAP(
    () => {
      const container = containerRef.current;
      if (!container) return;

      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        gsap.set(container, { clearProps: 'all' });
        return;
      }

      stats.forEach((_stat, i) => {
        const [el] = gsap.utils.toArray(`[data-stat="${i}"]`, container) as HTMLElement[];
        if (!el) return;

        const obj = { val: 0 };
        gsap.to(obj, {
          val: _stat.value,
          duration: 2,
          ease: 'power2.out',
          snap: { val: 1 },
          onUpdate: () => {
            el.textContent = obj.val.toLocaleString('es-ES');
          },
          scrollTrigger: {
            trigger: container,
            start: 'top 85%',
            toggleActions: 'play none none none',
          },
        });
      });
    },
    { scope: containerRef },
  );

  return (
    <dl
      ref={containerRef}
      className="flex flex-col divide-y divide-border md:flex-row md:divide-x md:divide-y-0"
    >
      {stats.map((stat, i) => (
        <div
          key={stat.label}
          className="flex flex-col items-center gap-1 px-8 py-4 md:flex-1 md:py-0"
        >
          <dt className="order-2 text-xs text-text-dimmed">{stat.label}</dt>
          <dd className="order-1 font-mono text-[22px] font-bold tracking-[-0.5px] text-accent">
            {stat.prefix}
            <span data-stat={i}>{stat.value.toLocaleString('es-ES')}</span>
            {stat.suffix}
          </dd>
        </div>
      ))}
    </dl>
  );
}
