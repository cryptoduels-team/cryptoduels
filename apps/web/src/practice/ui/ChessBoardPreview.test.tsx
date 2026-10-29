import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChessBoardPreview } from './ChessBoardPreview';

/**
 * ChessBoardPreview — decorative static board (frame 12).
 *
 * Contract: 8×8 checkerboard with exactly two highlight squares (3,3)/(4,4),
 * the game label in the corner, and nothing exposed to assistive tech
 * (the preview is decoration, aria-hidden).
 */
describe('ChessBoardPreview', () => {
  it('PCB.1 — renders a 64-square grid', () => {
    const { container } = render(<ChessBoardPreview />);

    const grid = container.querySelector('.grid');
    expect(grid).not.toBeNull();
    expect(grid?.children).toHaveLength(64);
  });

  it('PCB.2 — paints the checkerboard: (row+col) even → light, odd → dark', () => {
    const { container } = render(<ChessBoardPreview />);

    const squares = Array.from(container.querySelector('.grid')!.children) as HTMLElement[];
    // (0,0) is light, (0,1) dark, (0,2) light...
    expect(squares[0].style.backgroundColor).toBe('var(--surface-elevated)');
    expect(squares[1].style.backgroundColor).toBe('var(--background-surface)');
    expect(squares[2].style.backgroundColor).toBe('var(--surface-elevated)');
    // (1,0) is odd sum → dark
    expect(squares[8].style.backgroundColor).toBe('var(--background-surface)');
  });

  it('PCB.3 — highlights exactly two squares: (3,3) and (4,4)', () => {
    const { container } = render(<ChessBoardPreview />);

    const squares = Array.from(container.querySelector('.grid')!.children) as HTMLElement[];
    const highlighted = squares
      .map((sq, index) => ({ sq, index }))
      .filter(({ sq }) => sq.style.backgroundColor === 'var(--brand)');
    expect(highlighted).toHaveLength(2);
    // (3,3) → index 3*8+3 = 27; (4,4) → index 4*8+4 = 36
    expect(highlighted.map(({ index }) => index).sort((a, b) => a - b)).toEqual([27, 36]);
  });

  it('PCB.4 — shows the game label, defaulting to Ajedrez (badge renders uppercase)', () => {
    const { rerender } = render(<ChessBoardPreview />);
    expect(screen.getByText('Ajedrez')).toBeInTheDocument();

    rerender(<ChessBoardPreview gameLabel="Pong" />);
    expect(screen.getByText('Pong')).toBeInTheDocument();
  });

  it('PCB.5 — is fully decorative: aria-hidden on the board container', () => {
    const { container } = render(<ChessBoardPreview />);

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
