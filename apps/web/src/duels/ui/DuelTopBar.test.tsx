/**
 * DuelTopBar — the duel header row from the master design (frame 04).
 *
 * The rules this pins:
 *   1. The chain label never claims CONFIRMADO without a real confirmation.
 *   2. The live chip only appears when the duel is actually live.
 *   3. The duel id is shown as the player knows it: "Duelo #1F4A".
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DuelTopBar } from './DuelTopBar';

describe('DuelTopBar', () => {
  it('DTB.1 — shows the duel id', () => {
    render(<DuelTopBar duelId="1F4A" confirmed live />);

    expect(screen.getByText('Duelo #1F4A')).toBeInTheDocument();
  });

  it('DTB.2 — claims confirmation only when confirmed', () => {
    const { rerender } = render(<DuelTopBar duelId="1F4A" confirmed live />);
    expect(screen.getByText('Ronin · confirmado')).toBeInTheDocument();

    rerender(<DuelTopBar duelId="1F4A" confirmed={false} live />);
    expect(screen.getByText('Ronin · pendiente')).toBeInTheDocument();
    expect(screen.queryByText('Ronin · confirmado')).toBeNull();
  });

  it('DTB.3 — shows the live chip only when the duel is live', () => {
    const { rerender } = render(<DuelTopBar duelId="1F4A" confirmed live />);
    expect(screen.getByText('En vivo')).toBeInTheDocument();

    rerender(<DuelTopBar duelId="1F4A" confirmed live={false} />);
    expect(screen.queryByText('En vivo')).toBeNull();
  });

  it('DTB.4 — falls back to a plain label when the duel id is unknown', () => {
    render(<DuelTopBar confirmed={false} live={false} />);

    expect(screen.getByText('Duelo')).toBeInTheDocument();
  });
});
