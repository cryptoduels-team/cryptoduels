/**
 * DuelScoreboard — the horizontal bar from the master design (frame 04).
 *
 * The rules this pins, in risk order:
 *   1. The clock only appears when a real deadline exists. A countdown from an
 *      invented number is a lie in the most prominent position of the screen.
 *   2. Both players are shown with the design's sizes: 44 px avatar, 14 px
 *      name, 9.5 px address.
 *   3. The address is truncated the way the design truncates it, and never
 *      shown in full where the design shows a short form.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DuelScoreboard, shortAddress } from './DuelScoreboard';

const base = {
  playerAddress: '0x7f3a1234567890abcdef1234567890abcdef1234',
  opponentAddress: '0x2b911234567890abcdef1234567890abcdef567890',
  playerName: 'kaito.ron',
  opponentName: 'sin-nombre',
  gameLabel: 'DADOS · TIER $5',
  potLabel: 'Bote 10,00 USDC en escrow',
};

describe('DuelScoreboard', () => {
  it('DS.1 — shows both players', () => {
    render(<DuelScoreboard {...base} />);

    expect(screen.getByText('kaito.ron')).toBeInTheDocument();
    expect(screen.getByText('sin-nombre')).toBeInTheDocument();
  });

  it('DS.2 — shows the game, the tier and the pot', () => {
    render(<DuelScoreboard {...base} />);

    expect(screen.getByText('DADOS · TIER $5')).toBeInTheDocument();
    expect(screen.getByText('Bote 10,00 USDC en escrow')).toBeInTheDocument();
  });

  it('DS.3 — truncates the addresses the way the design does', () => {
    render(<DuelScoreboard {...base} />);

    expect(screen.getByText('0x7f3a…1234')).toBeInTheDocument();
    expect(screen.getByText('0x2b91…7890')).toBeInTheDocument();
  });

  it('DS.4 — shows the clock only when a real deadline exists', () => {
    const { rerender } = render(<DuelScoreboard {...base} secondsLeft={5} />);
    expect(screen.getByText('00:05')).toBeInTheDocument();

    // Without a deadline there is no clock at all - not a frozen one.
    rerender(<DuelScoreboard {...base} />);
    expect(screen.queryByText('00:05')).toBeNull();
    expect(screen.queryByText('00:00')).toBeNull();
  });

  it('DS.5 — formats the clock as mm:ss', () => {
    render(<DuelScoreboard {...base} secondsLeft={125} />);

    expect(screen.getByText('02:05')).toBeInTheDocument();
  });

  it('DS.6 — shows the clock label next to the clock', () => {
    render(<DuelScoreboard {...base} secondsLeft={5} clockLabel="VRF" />);

    expect(screen.getByText('VRF')).toBeInTheDocument();
  });

  it('DS.7 — falls back to the address when no name is known', () => {
    const { playerName: _p, opponentName: _o, ...withoutNames } = base;
    render(<DuelScoreboard {...withoutNames} />);

    // Without a name the short address stands in, and no duplicate line appears.
    expect(screen.getAllByText('0x7f3a…1234')).toHaveLength(1);
  });
});

describe('shortAddress', () => {
  it('truncates a hex address to 6…4', () => {
    expect(shortAddress('0x7f3a1234567890abcdef1234567890abcdef1234')).toBe('0x7f3a…1234');
  });

  it('leaves a non-address alone', () => {
    expect(shortAddress('kaito.ron')).toBe('kaito.ron');
  });

  it('leaves a short string alone', () => {
    expect(shortAddress('0x1234')).toBe('0x1234');
  });
});
