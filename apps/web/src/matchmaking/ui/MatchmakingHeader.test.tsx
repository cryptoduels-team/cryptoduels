/**
 * MatchmakingHeader tests — accessibility for WS connection status (ws-06).
 *
 * ws-06: Connection status must use role="status" + aria-live="polite"
 * so screen readers announce connection state changes.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MatchmakingHeader } from '@/matchmaking/ui/MatchmakingHeader';

vi.mock('@/shared/hooks/useBatchRnsNames', () => ({
  useBatchRnsNames: vi.fn(({ addresses }) =>
    addresses.map((addr: string) => ({
      address: addr,
      name: null,
      isLoading: false,
      isError: false,
    })),
  ),
  formatRnsDisplay: vi.fn(
    (result: { name: string | null; address: string }) =>
      result.name || `${result.address.slice(0, 6)}...${result.address.slice(-4)}`,
  ),
}));

const PLAYER = '0xabc1234567890abcdef1234567890abcdef12345';

describe('MatchmakingHeader — WS connection status accessibility (ws-06)', () => {
  it('MH.1 — "Conectando al servidor…" has role="status" and aria-live="polite"', () => {
    render(
      <MatchmakingHeader
        isFound={false}
        balance="0"
        phase="searching"
        isWsReady={false}
        assignedGameName={undefined}
        AssignedGameIcon={undefined}
        entryAmount="5"
        tierId={1}
        playerAddress={PLAYER}
        opponentAddress={undefined}
        isBot={false}
      />,
    );

    const statusEl = screen.getByText('Conectando al servidor…');
    expect(statusEl).toHaveAttribute('role', 'status');
    expect(statusEl).toHaveAttribute('aria-live', 'polite');
  });

  it('MH.2 — no connection status shown when isWsReady=true', () => {
    render(
      <MatchmakingHeader
        isFound={false}
        balance="0"
        phase="searching"
        isWsReady={true}
        assignedGameName={undefined}
        AssignedGameIcon={undefined}
        entryAmount="5"
        tierId={1}
        playerAddress={PLAYER}
        opponentAddress={undefined}
        isBot={false}
      />,
    );

    expect(screen.queryByText('Conectando al servidor…')).not.toBeInTheDocument();
  });
});
