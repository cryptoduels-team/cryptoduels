/**
 * LandingAnimations tests — re-exports HeroReveal/ScrollReveal/StatsCounter as
 * normal client components (NOT ssr:false). Verify each named export is the
 * same identity as the source module.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@gsap/react', () => ({ useGSAP: vi.fn() }));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    utils: { toArray: vi.fn(() => []) },
    fromTo: vi.fn(),
    from: vi.fn(),
    timeline: vi.fn(() => ({ fromTo: vi.fn().mockReturnThis() })),
  },
}));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

 
import * as Animations from '@/landing/LandingAnimations';
 
import { HeroReveal } from '@/landing/HeroReveal';
 
import { ScrollReveal } from '@/landing/ScrollReveal';
 
import { StatsCounter } from '@/landing/StatsCounter';

describe('LandingAnimations — re-exports', () => {
  it('LA.1 — re-exports HeroReveal identity', () => {
    expect(Animations.HeroReveal).toBe(HeroReveal);
  });

  it('LA.2 — re-exports ScrollReveal identity', () => {
    expect(Animations.ScrollReveal).toBe(ScrollReveal);
  });

  it('LA.3 — re-exports StatsCounter identity', () => {
    expect(Animations.StatsCounter).toBe(StatsCounter);
  });
});
