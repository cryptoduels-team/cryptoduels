/**
 * DuelContextPill tests — context pill with phase-dependent rendering.
 * Covers all 4 branches of buildContextLabel:
 *   - phase !== 'result': entry amount
 *   - phase=result + outcome=win: prize amount
 *   - phase=result + outcome=draw: tablas
 *   - phase=result + outcome=lose: loss
 * + Phase-dependent body rendering (entrada vs Ganaste/Tablas/Perdiste)
 * + Tier badge always present
 */

import { CoinVertical } from '@phosphor-icons/react/dist/ssr';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';

const baseProps = {
  gameName: 'Cara o cruz',
  GameIcon: CoinVertical,
  entryAmount: '5.00',
  tierLabel: 'Bronce',
};

describe('DuelContextPill — non-result phases', () => {
  it.each([['playing'], ['matchmaking'], ['intro']] as const)(
    'DCP.1 — phase=%s: shows entry amount + aria-label with "entrada"',
    (phase) => {
      render(
        <DuelContextPill
          {...baseProps}
          phase={phase as 'playing'}
        />,
      );
      expect(screen.getByText('5.00')).toBeInTheDocument();
      expect(screen.getByText('entrada')).toBeInTheDocument();
      expect(
        screen.getByRole('region', {
          name: 'Contexto del duelo: Cara o cruz, entrada 5.00 USDC',
        }),
      ).toBeInTheDocument();
    },
  );
});

describe('DuelContextPill — result phase × outcome', () => {
  it('DCP.2 — phase=result + outcome=win: shows "Ganaste" + prizeAmount + aria-label', () => {
    render(
      <DuelContextPill
        {...baseProps}
        phase="result"
        outcome="win"
        prizeAmount="9.50"
      />,
    );
    expect(screen.getByText('Ganaste')).toBeInTheDocument();
    expect(screen.getByText('+9.50')).toBeInTheDocument();
    expect(
      screen.getByRole('region', {
        name: 'Contexto del duelo: Cara o cruz, ganaste 9.50 USDC',
      }),
    ).toBeInTheDocument();
  });

  it('DCP.3 — phase=result + outcome=draw: shows "Tablas" + +0.00 + aria-label', () => {
    render(
      <DuelContextPill
        {...baseProps}
        phase="result"
        outcome="draw"
      />,
    );
    expect(screen.getByText('Tablas')).toBeInTheDocument();
    expect(screen.getByText('+0.00')).toBeInTheDocument();
    expect(
      screen.getByRole('region', {
        name: 'Contexto del duelo: Cara o cruz, tablas, fondos devueltos',
      }),
    ).toBeInTheDocument();
  });

  it('DCP.4 — phase=result + outcome=lose: shows "Perdiste" + -entryAmount + aria-label', () => {
    render(
      <DuelContextPill
        {...baseProps}
        phase="result"
        outcome="lose"
      />,
    );
    expect(screen.getByText('Perdiste')).toBeInTheDocument();
    expect(screen.getByText('-5.00')).toBeInTheDocument();
    expect(
      screen.getByRole('region', {
        name: 'Contexto del duelo: Cara o cruz, perdiste 5.00 USDC',
      }),
    ).toBeInTheDocument();
  });

  it('DCP.5 — phase=result + outcome undefined: defaults to lose branch (aria-label "perdiste")', () => {
    // Edge case: phase=result but outcome not provided → falls to else branch.
    render(<DuelContextPill {...baseProps} phase="result" />);
    expect(screen.getByText('Perdiste')).toBeInTheDocument();
  });
});

describe('DuelContextPill — tier badge', () => {
  it('DCP.6 — tierLabel always rendered', () => {
    render(<DuelContextPill {...baseProps} phase="playing" />);
    expect(screen.getByText('Bronce')).toBeInTheDocument();
  });

  it('DCP.7 — className prop is merged onto the region', () => {
    const { container } = render(
      <DuelContextPill {...baseProps} phase="playing" className="my-extra" />,
    );
    expect(container.querySelector('[role="region"]')).toHaveClass('my-extra');
  });
});
