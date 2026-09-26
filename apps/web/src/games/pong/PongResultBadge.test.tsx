/**
 * PongResultBadge tests — victory/defeat label based on winnerId equality.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PongResultBadge } from '@/games/pong/PongResultBadge';

const result = (winnerId: string) => ({
  winnerId,
  loserId: '0xloser',
  winnerDisplay: 'Pong 5-2',
  loserDisplay: 'Derrota 2-5',
  isTie: false,
});

describe('PongResultBadge', () => {
  it('PRB.1 — winnerId === playerAddress: renders "¡Victoria!"', () => {
    render(<PongResultBadge pendingResult={result('0xplayer')} playerAddress="0xplayer" />);
    expect(screen.getByRole('status')).toHaveTextContent('¡Victoria!');
  });

  it('PRB.2 — winnerId !== playerAddress: renders "Derrota"', () => {
    render(<PongResultBadge pendingResult={result('0xother')} playerAddress="0xplayer" />);
    expect(screen.getByRole('status')).toHaveTextContent('Derrota');
  });

  it('PRB.3 — pendingResult=null: defaults to "Derrota"', () => {
    render(<PongResultBadge pendingResult={null} playerAddress="0xplayer" />);
    expect(screen.getByRole('status')).toHaveTextContent('Derrota');
  });

  it('PRB.4 — aria-live="polite" on the status element', () => {
    render(<PongResultBadge pendingResult={null} playerAddress="0xplayer" />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });

  it('PRB.5 — checksummed vs lowercase address (case-insensitive): renders "¡Victoria!"', () => {
    render(<PongResultBadge pendingResult={result('0xPlayer')} playerAddress="0xplayer" />);
    expect(screen.getByRole('status')).toHaveTextContent('¡Victoria!');
  });

  it('PRB.6 — lowercase winnerId vs checksummed playerAddress: renders "Derrota"', () => {
    render(<PongResultBadge pendingResult={result('0xother')} playerAddress="0xPlayer" />);
    expect(screen.getByRole('status')).toHaveTextContent('Derrota');
  });
});
