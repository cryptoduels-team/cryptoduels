/**
 * ContextPill tests — duel context badge showing game name + entry amount + tier.
 * Pure presentational with 2 default-prop branches (gameName, GameIcon).
 */

import { CoinIcon } from '@phosphor-icons/react/dist/ssr';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContextPill } from '@/matchmaking/ui/ContextPill';

describe('ContextPill', () => {
  it('CP.1 — renders section with aria-label including gameName + entry + tier', () => {
    render(<ContextPill gameName="Cara o cruz" entryAmount="10" tierLabel="Tarifa 1" />);
    expect(
      screen.getByRole('region', {
        name: 'Contexto del duelo: Cara o cruz, entrada 10 USDC, Tarifa 1',
      }),
    ).toBeInTheDocument();
  });

  it('CP.2 — gameName omitted: falls back to "Juego aleatorio"', () => {
    render(<ContextPill entryAmount="10" tierLabel="Tarifa 1" />);
    expect(screen.getByText('Juego aleatorio')).toBeInTheDocument();
  });

  it('CP.3 — renders entry amount + tier label verbatim', () => {
    render(
      <ContextPill
        gameName="Lanza dados"
        entryAmount="25"
        tierLabel="Tarifa Premium"
        GameIcon={CoinIcon}
      />,
    );
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
    expect(screen.getByText('entrada')).toBeInTheDocument();
    expect(screen.getByText('Tarifa Premium')).toBeInTheDocument();
  });
});
