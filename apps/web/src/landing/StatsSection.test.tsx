/**
 * StatsSection tests — wrapper around StatsCounter with 3 demo stats.
 * Covers section aria-label + that all 3 stats (label + value) are rendered.
 * StatsCounter itself is GSAP-driven; its presence is enough here.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@gsap/react', () => ({ useGSAP: vi.fn() }));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    utils: { toArray: vi.fn(() => []) },
    from: vi.fn(),
  },
}));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

// eslint-disable-next-line import/order
import { StatsSection } from '@/landing/StatsSection';

describe('StatsSection', () => {
  it('SS.1 — renders section with aria-label "Estadísticas de demostración"', () => {
    render(<StatsSection />);
    expect(
      screen.getByRole('region', { name: 'Estadísticas de demostración' }),
    ).toBeInTheDocument();
  });

  it('SS.2 — renders all 3 demo stat labels', () => {
    render(<StatsSection />);
    expect(screen.getByText('Duelos jugados (demo)')).toBeInTheDocument();
    expect(screen.getByText('Jugadores activos (demo)')).toBeInTheDocument();
    expect(screen.getByText('Premio acumulado (demo)')).toBeInTheDocument();
  });

  it('SS.3 — renders the raw numeric values (GSAP counter not animated in tests)', () => {
    render(<StatsSection />);
    expect(screen.getByText('2450')).toBeInTheDocument();
    expect(screen.getByText('147')).toBeInTheDocument();
    expect(screen.getByText('48720')).toBeInTheDocument();
  });
});
