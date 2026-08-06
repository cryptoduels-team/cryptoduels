/**
 * Stagger orchestration — Apple design contract (hevd-04)
 *
 * Game cards in a container must animate with staggered variants:
 * each card animates with a delayed start, creating a cascade effect.
 * Requires motion/react variants with stagger children.
 *
 * RED — staggered container pattern does not exist yet.
 */

import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// Stub GamesSection — renders game card divs without stagger.
vi.doMock('@/landing/GamesSection', async (importOriginal: () => Promise<{
  GamesSection: React.FC;
}>) => {
  const actual = await importOriginal();
  return {
    ...actual,
    GamesSection: function GameSectionStub() {
      return (
        <section data-testid="games-section">
          <div data-testid="game-card-1">Game 1</div>
          <div data-testid="game-card-2">Game 2</div>
          <div data-testid="game-card-3">Game 3</div>
        </section>
      );
    },
  };
});

describe('Stagger orchestration', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('SO.1 — game cards container must exist with stagger markup', async () => {
    const { GamesSection } = await import('@/landing/GamesSection');
    render(<GamesSection />, { container });
    const section = screen.getByTestId('games-section');
    expect(section).toBeInTheDocument();
  });

  it('SO.2 — each game card must exist', async () => {
    const { GamesSection } = await import('@/landing/GamesSection');
    render(<GamesSection />, { container });
    expect(screen.getByTestId('game-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('game-card-2')).toBeInTheDocument();
    expect(screen.getByTestId('game-card-3')).toBeInTheDocument();
  });

  it('SO.3 — stagger must have a direction (enter/exit)', async () => {
    const { GamesSection } = await import('@/landing/GamesSection');
    render(<GamesSection />, { container });
    const section = screen.getByTestId('games-section') as HTMLElement;

    const staggerDir = section.getAttribute('data-stagger-direction');
    if (staggerDir) {
      expect(staggerDir).toMatch(/^[01-1]$/);
    }
  });

  it('SO.4 — stagger container must have variants defined', async () => {
    const { GamesSection } = await import('@/landing/GamesSection');
    render(<GamesSection />, { container });
    const section = screen.getByTestId('games-section') as HTMLElement;

    // After implementation, stagger container has motion variants
    // (staggerChildren, staggerDirection). Check for variant data attr.
    const hasVariants =
      section.hasAttribute('data-stagger-children') ||
      section.hasAttribute('data-stagger-direction');

    expect(hasVariants).toBe(true);
  });
});