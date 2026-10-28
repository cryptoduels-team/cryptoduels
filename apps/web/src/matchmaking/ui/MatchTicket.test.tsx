/**
 * MatchTicket — the receipt-shaped card from the master design (frame 03).
 *
 * The rules this pins, in risk order:
 *   1. The ticket renders exactly the figures it is given. It computes no pot,
 *      no fee and no prize, so it cannot state a number nobody vouched for.
 *   2. A figure the caller cannot vouch for leaves no placeholder behind.
 *   3. The card is a labelled region with the game, the rule and the stake.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MatchTicket } from './MatchTicket';

describe('MatchTicket', () => {
  it('MT.1 — shows the game, the rule and the stake', () => {
    render(<MatchTicket gameName="Dados" rule="La tirada mayor gana" stakeLabel="$5" />);

    expect(screen.getByText('Dados')).toBeInTheDocument();
    expect(screen.getByText('La tirada mayor gana')).toBeInTheDocument();
    expect(screen.getByText('$5')).toBeInTheDocument();
  });

  it('MT.2 — shows the pot and what the winner receives', () => {
    render(<MatchTicket gameName="Dados" potLabel="10,00 USDC" prizeLabel="9,60 USDC" />);

    expect(screen.getByText('Bote en escrow')).toBeInTheDocument();
    expect(screen.getByText('10,00 USDC')).toBeInTheDocument();
    expect(screen.getByText('Ganador recibe')).toBeInTheDocument();
    expect(screen.getByText('9,60 USDC')).toBeInTheDocument();
  });

  it('MT.3 — shows the transaction only when there is one', () => {
    const { rerender } = render(<MatchTicket gameName="Dados" txLabel="0x7f3a…a91c" />);
    expect(screen.getByText('Tx')).toBeInTheDocument();
    expect(screen.getByText('0x7f3a…a91c')).toBeInTheDocument();

    rerender(<MatchTicket gameName="Dados" />);
    expect(screen.queryByText('Tx')).toBeNull();
  });

  it('MT.4 — invents no figure: with nothing passed there is no footer', () => {
    const { container } = render(<MatchTicket gameName="Dados" />);

    expect(screen.queryByText('Bote en escrow')).toBeNull();
    expect(screen.queryByText('Ganador recibe')).toBeNull();
    // No zero, no dash standing in for an unknown amount.
    expect(container.textContent).not.toMatch(/0,00|—/);
  });

  it('MT.5 — renders the players it is given', () => {
    render(
      <MatchTicket gameName="Dados">
        <p>kaito.ron vs sin-nombre</p>
      </MatchTicket>,
    );

    expect(screen.getByText('kaito.ron vs sin-nombre')).toBeInTheDocument();
  });

  it('MT.6 — is a labelled region', () => {
    render(<MatchTicket gameName="Dados" />);

    expect(screen.getByRole('region', { name: 'Ticket del duelo' })).toBeInTheDocument();
  });
});
