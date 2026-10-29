'use client';

import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

/**
 * Landing nav — renders the sticky nav with the landing variant.
 *
 * The landing variant shows different links (Juegos, Cómo funciona,
 * Transparencia, FAQ) and a "Iniciar sesión" + "Entrar a la arena" CTA.
 *
 * This is no longer a bare wrapper: it injects the variant prop so that
 * the shared FloatingNav renders the correct anatomy. The platform stats
 * strip is suppressed on landing (set in LandingSmoothProvider).
 */
export function LandingNav() {
  return <StickyFloatingNav landing />;
}
