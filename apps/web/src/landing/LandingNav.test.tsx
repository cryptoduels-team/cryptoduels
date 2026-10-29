/**
 * LandingNav tests — renders StickyFloatingNav with `landing` set so that
 * FloatingNav renders the landing variant (Juegos/Cómo funciona/Transparencia/FAQ,
 * "Iniciar sesión", "Entrar a la arena").
 *
 * We stub StickyFloatingNav's internals to verify it receives the landing prop.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { capturedLanding } = vi.hoisted(() => ({
  capturedLanding: { value: false },
}));

vi.mock('@/shared/ui/StickyFloatingNav', () => ({
  StickyFloatingNav: ({ landing }: { landing?: boolean }) => {
    capturedLanding.value = landing ?? false;
    return <nav data-testid="sticky-floating-nav-stub" />;
  },
}));

import { LandingNav } from '@/landing/LandingNav';

afterEach(() => {
  capturedLanding.value = false;
  vi.clearAllMocks();
});

describe('LandingNav', () => {
  it('LN.1 — renders StickyFloatingNav', () => {
    render(<LandingNav />);
    expect(screen.getByTestId('sticky-floating-nav-stub')).toBeInTheDocument();
  });

  it('LN.2 — passes landing=true to StickyFloatingNav', () => {
    render(<LandingNav />);
    expect(capturedLanding.value).toBe(true);
  });
});
