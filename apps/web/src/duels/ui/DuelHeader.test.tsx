import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockUseRnsNameForAddress = vi.hoisted(() =>
  vi
    .fn<({ address }: { address?: `0x${string}` }) => { data: string | undefined }>()
    .mockReturnValue({ data: undefined }),
);

vi.mock('@/wallet/hooks/useRnsNameForAddress', () => ({
  useRnsNameForAddress: (args: { address?: `0x${string}` }) => mockUseRnsNameForAddress(args),
}));

import { DuelHeader } from './DuelHeader';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

describe('DuelHeader', () => {
  afterEach(() => {
    mockUseRnsNameForAddress.mockReset();
    mockUseRnsNameForAddress.mockReturnValue({ data: undefined });
  });

  it('renders VS label', () => {
    render(<DuelHeader player1Address={PLAYER_A} player2Address={PLAYER_B} />);
    expect(screen.getByText('VS')).toBeInTheDocument();
  });

  it('renders truncated addresses when no RNS name', () => {
    render(<DuelHeader player1Address={PLAYER_A} player2Address={PLAYER_B} />);
    expect(screen.getByText('0xAAAA...AAAA')).toBeInTheDocument();
    expect(screen.getByText('0xBBBB...BBBB')).toBeInTheDocument();
  });

  it('renders RNS names when available', () => {
    mockUseRnsNameForAddress.mockImplementation(({ address }: { address?: string }) => {
      if (address === PLAYER_A) return { data: 'alice.ron' };
      return { data: 'bob.ron' };
    });
    render(<DuelHeader player1Address={PLAYER_A} player2Address={PLAYER_B} />);
    expect(screen.getByText('alice.ron')).toBeInTheDocument();
    expect(screen.getByText('bob.ron')).toBeInTheDocument();
  });

  it('renders custom labels', () => {
    render(
      <DuelHeader
        player1Address={PLAYER_A}
        player2Address={PLAYER_B}
        player1Label="Retador"
        player2Label="Defensor"
      />,
    );
    expect(screen.getByText('Retador')).toBeInTheDocument();
    expect(screen.getByText('Defensor')).toBeInTheDocument();
  });

  it('has accessible group label', () => {
    render(<DuelHeader player1Address={PLAYER_A} player2Address={PLAYER_B} />);
    expect(screen.getByRole('group')).toHaveAttribute('aria-label', 'Jugadores del duelo');
  });

  it('truncated address has title attribute for full address', () => {
    render(<DuelHeader player1Address={PLAYER_A} player2Address={PLAYER_B} />);
    expect(screen.getByText('0xAAAA...AAAA')).toHaveAttribute('title', PLAYER_A);
  });
});
