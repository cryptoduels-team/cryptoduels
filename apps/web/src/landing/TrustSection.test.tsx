/**
 * TrustSection — the three trust cues and the asymmetric bento that frames them.
 *
 * Why the LAYOUT is asserted, not just the text: the bento exists to avoid the
 * generic three-equal-columns fingerprint (anti-pattern
 * `redesign-skill/no-3-equal-card-rows`). The only other guard is the landing
 * screenshot, whose `maxDiffPixels: 300` budget a regression back to three equal
 * cards can slip under — so the structural intent is pinned here.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TrustSection } from '@/landing/TrustSection';

const GRID_SELECTOR = 'section[aria-label="Señales de confianza"] > div > div.grid';

describe('TrustSection', () => {
  it('TS.1 — renders the three trust cues, VRF first', () => {
    render(<TrustSection />);
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(['VRF verificado', 'Código abierto', 'Ronin L2']);
  });

  it('TS.2 — the grid is asymmetric from md upward, never three equal columns', () => {
    const { container } = render(<TrustSection />);
    const grid = container.querySelector(GRID_SELECTOR);
    expect(grid).not.toBeNull();
    expect(grid?.className).toContain('md:grid-cols-2');
    expect(grid?.className).toContain('lg:grid-cols-[1.6fr_1fr]');
    expect(grid?.className).not.toContain('grid-cols-3');
  });

  it('TS.3 — only the first card spans columns and rows (the VRF anchor)', () => {
    const { container } = render(<TrustSection />);
    const cards = [...(container.querySelector(GRID_SELECTOR)?.children ?? [])];
    expect(cards).toHaveLength(3);
    expect(cards[0].className).toContain('md:col-span-2');
    expect(cards[0].className).toContain('lg:row-span-2');
    for (const card of cards.slice(1)) {
      expect(card.className).not.toContain('row-span-2');
      expect(card.className).not.toContain('col-span-2');
    }
  });
});
