/**
 * MobileTabBar — the four primary destinations from the master design.
 *
 * The rules this pins, in risk order:
 *   1. Exactly the destinations the design names, in its order. A tab bar that
 *      drifts from the design is how navigation quietly diverges from the spec.
 *   2. The active tab is announced, not just coloured (`aria-current`): colour
 *      alone is invisible to assistive tech and to colour-blind users.
 *   3. Every tab is reachable by its accessible name.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockPathname = vi.fn<() => string>();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

import { MobileTabBar } from './MobileTabBar';

afterEach(() => {
  vi.clearAllMocks();
});

describe('MobileTabBar', () => {
  it('MTB.1 — renders the four design destinations in order', () => {
    mockPathname.mockReturnValue('/lobby');
    render(<MobileTabBar />);

    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Arena', 'Juegos', 'Historial', 'Billetera']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/lobby',
      '/games',
      '/history',
      '/wallet',
    ]);
  });

  it('MTB.2 — marks the current destination with aria-current="page"', () => {
    mockPathname.mockReturnValue('/wallet');
    render(<MobileTabBar />);

    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Arena' })).not.toHaveAttribute('aria-current');
  });

  it('MTB.3 — keeps a nested route on its parent tab', () => {
    mockPathname.mockReturnValue('/history/duel/42');
    render(<MobileTabBar />);

    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('aria-current', 'page');
  });

  it('MTB.4 — practice is not a primary destination', () => {
    mockPathname.mockReturnValue('/lobby');
    render(<MobileTabBar />);

    expect(screen.queryByRole('link', { name: /práctica|practica/i })).toBeNull();
  });

  it('MTB.5 — the bar is a labelled navigation landmark', () => {
    mockPathname.mockReturnValue('/lobby');
    render(<MobileTabBar />);

    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
  });
});
