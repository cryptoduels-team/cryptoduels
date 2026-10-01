'use client';

/**
 * GSAP animation wrappers — loaded normally (NOT ssr: false).
 *
 * These are wrapper components with children. Using ssr: false would prevent
 * children from rendering on the server AND client until the dynamic import
 * resolves — causing blank sections on the landing page.
 *
 * Instead, we re-export them as normal client components. GSAP initializes
 * only on the client (via useGSAP hook) as progressive enhancement.
 * The children always render immediately.
 */
export { HeroReveal } from '@/landing/HeroReveal';
export { LandingSmoothProvider } from '@/landing/LandingSmoothProvider';
export { ScrollReveal } from '@/landing/ScrollReveal';
export { StatsCounter } from '@/landing/StatsCounter';
