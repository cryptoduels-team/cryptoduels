/**
 * PracticeResultState tests — result screen for a completed practice game.
 *
 * AC#3: No prize/fee/txHash/USDC text.
 * AC#4: Shows ganaste/perdiste/tablas based on outcome; "Jugar otra vez" + "Salir" CTAs.
 * AC#8: aria-live="assertive" on result heading for phase change announcement.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PracticeResult } from '@/practice/types';
import { PracticeResultState } from '@/practice/ui/PracticeResultState';

const WIN_RESULT: PracticeResult = {
  outcome: 'win',
  playerResult: 'CARA',
  opponentResult: 'CRUZ',
};

const LOSS_RESULT: PracticeResult = {
  outcome: 'loss',
  playerResult: 'CRUZ',
  opponentResult: 'CARA',
};

const DRAW_RESULT: PracticeResult = {
  outcome: 'draw',
  playerResult: '42',
  opponentResult: '42',
};

describe('PracticeResultState — win/loss/draw outcomes', () => {
  it('PRS.1 — win outcome renders "Ganaste"', () => {
    render(<PracticeResultState result={WIN_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /Ganaste/i })).toBeInTheDocument();
  });

  it('PRS.2 — loss outcome renders "Perdiste"', () => {
    render(<PracticeResultState result={LOSS_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /Perdiste/i })).toBeInTheDocument();
  });

  it('PRS.3 — draw outcome renders "Tablas"', () => {
    render(<PracticeResultState result={DRAW_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /Tablas/i })).toBeInTheDocument();
  });
});

describe('PracticeResultState — rival label', () => {
  it('PRS.4 — rival is always "Máquina", never "Oponente"', () => {
    const { container } = render(
      <PracticeResultState result={WIN_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />,
    );
    expect(container.textContent).toContain('Máquina');
    expect(container.textContent).not.toContain('Oponente');
  });
});

describe('PracticeResultState — CTAs', () => {
  it('PRS.5 — "Jugar otra vez" button calls onRestart', async () => {
    const onRestart = vi.fn();
    render(<PracticeResultState result={WIN_RESULT} onRestart={onRestart} onExit={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Jugar otra vez/i }));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('PRS.6 — "Salir" button calls onExit', async () => {
    const onExit = vi.fn();
    render(<PracticeResultState result={WIN_RESULT} onRestart={vi.fn()} onExit={onExit} />);
    await userEvent.click(screen.getByRole('button', { name: /Salir/i }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe('PracticeResultState — no monetary content', () => {
  it('PRS.7 — no prize/fee/txHash/USDC text rendered', () => {
    render(<PracticeResultState result={WIN_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />);
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/usdc/i);
    expect(text).not.toMatch(/txHash/i);
    expect(text).not.toMatch(/premio/i);
    expect(text).not.toMatch(/comisión/i);
    expect(text).not.toMatch(/apuesta/i);
  });
});

describe('PracticeResultState — accessibility', () => {
  it('PRS.8 — result heading has aria-live="assertive" or is in assertive region', () => {
    render(<PracticeResultState result={WIN_RESULT} onRestart={vi.fn()} onExit={vi.fn()} />);
    // The result heading region should announce the outcome assertively
    const region = document.querySelector('[aria-live="assertive"]');
    expect(region).not.toBeNull();
  });
});
