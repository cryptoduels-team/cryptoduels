'use client';

import dynamic from 'next/dynamic';

export const HeroReveal = dynamic(
  () => import('@/landing/HeroReveal').then((m) => ({ default: m.HeroReveal })),
  { ssr: false },
);

export const ScrollReveal = dynamic(
  () => import('@/landing/ScrollReveal').then((m) => ({ default: m.ScrollReveal })),
  { ssr: false },
);

export const StatsCounter = dynamic(
  () => import('@/landing/StatsCounter').then((m) => ({ default: m.StatsCounter })),
  { ssr: false },
);
