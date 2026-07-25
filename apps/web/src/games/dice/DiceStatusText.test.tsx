/**
 * DiceStatusText tests — phase-driven status messaging with AnimatePresence
 * cross-fade. The framer-motion mock collapses AnimatePresence to a Fragment
 * so we can assert on the visible message per phase.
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

  it('DST.3 — phase=reroll-tumble renders "Desempate…"', () => {
    render(<DiceStatusText phase="reroll-tumble" {...baseProps} />);
    expect(screen.getByText('Desempate…')).toBeInTheDocument();
  });
});

describe('DiceStatusText — tie path', () => {
  it('DST.4 — phase=tied-reveal renders "tiedValue vs tiedValue"', () => {
    render(<DiceStatusText phase="tied-reveal" {...baseProps} tiedValue={4} />);
    expect(screen.getByText('4 vs 4')).toBeInTheDocument();
  });

  it('DST.5 — phase=tie-text renders "¡Empate! Tirando de nuevo…"', () => {
    render(<DiceStatusText phase="tie-text" {...baseProps} />);
    expect(screen.getByText('¡Empate! Tirando de nuevo…')).toBeInTheDocument();
  });
});

describe('DiceStatusText — result phases (reveal + feedback)', () => {
  it('DST.6 — phase=reveal renders score "myDisplay vs opponentDisplay" without glow', () => {
    render(<DiceStatusText phase="reveal" displayMy={5} displayOpponent={2} tiedValue={3} />);
    const span = screen.getByText('5 vs 2');
    // withGlow=false → textShadow is undefined.
    expect(span.style.textShadow).toBe('');
  });

  it('DST.7 — phase=reroll-reveal also renders score (shares the reveal branch)', () => {
    render(
      <DiceStatusText phase="reroll-reveal" displayMy={1} displayOpponent={6} tiedValue={3} />,
    );
    expect(screen.getByText('1 vs 6')).toBeInTheDocument();
  });

  it('DST.8 — phase=feedback renders score WITH glow + "gana el duelo"', () => {
    render(<DiceStatusText phase="feedback" displayMy={6} displayOpponent={1} tiedValue={3} />);
    const span = screen.getByText('6 vs 1');
    expect(span.style.textShadow).toContain('var(--dice-glow-win)');
    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
  });
});
