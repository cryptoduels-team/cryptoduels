/**
 * DiceStatusText tests — phase-driven status messaging with AnimatePresence
 * cross-fade. The framer-motion mock collapses AnimatePresence to a Fragment
 * so we can assert on the visible message per phase.
 *
 * Tie-phase tests (tied-reveal, tie-text, reroll-tumble, reroll-reveal)
 * removed: VRF resolvers always return isTie: false (see game-resolver
 * property tests), so those phases never fire.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DiceStatusText } from '@/games/dice/DiceStatusText';

const baseProps = {
  displayMy: 6 as const,
  displayOpponent: 3 as const,
  tiedValue: 4 as const,
};

describe('DiceStatusText — pre-result phases', () => {
  it('DST.1 — phase=suspense renders "Lanzando los dados…"', () => {
    render(<DiceStatusText phase="suspense" {...baseProps} />);
    expect(screen.getByText('Lanzando los dados…')).toBeInTheDocument();
  });

  it('DST.2 — phase=rolling renders "Resolviendo…"', () => {
    render(<DiceStatusText phase="rolling" {...baseProps} />);
    expect(screen.getByText('Resolviendo…')).toBeInTheDocument();
  });

  it('DST.3 — phase=rolling renders "Resolviendo…"', () => {
    render(<DiceStatusText phase="rolling" {...baseProps} />);
    expect(screen.getByText('Resolviendo…')).toBeInTheDocument();
  });
});

describe('DiceStatusText — result phases (reveal + feedback)', () => {
  it('DST.4 — phase=reveal renders score "myDisplay vs opponentDisplay" without glow', () => {
    render(<DiceStatusText phase="reveal" displayMy={5} displayOpponent={2} tiedValue={3} />);
    const span = screen.getByText('5 vs 2');
    // withGlow=false → textShadow is undefined.
    expect(span.style.textShadow).toBe('');
  });

  it('DST.5 — phase=feedback renders score WITH glow + "gana el duelo"', () => {
    render(<DiceStatusText phase="feedback" displayMy={6} displayOpponent={1} tiedValue={3} />);
    const span = screen.getByText('6 vs 1');
    expect(span.style.textShadow).toContain('var(--dice-glow-win)');
    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
  });
});
