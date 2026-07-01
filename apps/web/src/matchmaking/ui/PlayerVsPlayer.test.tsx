/**
 * PlayerVsPlayer tests — VS layout: player circle + opponent circle (searching
 * placeholder or found state, with bot variant).
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';

vi.mock('@/shared/hooks/useBatchRnsNames', () => ({
  useBatchRnsNames: vi.fn(({ addresses }) =>
    addresses.map((addr: string) => ({
      address: addr,
      name: null,
      isLoading: false,
      isError: false,
    })),
  ),
  formatRnsDisplay: vi.fn((result: { name: string | null; address: string }) =>
    result.name || `${result.address.slice(0, 6)}...${result.address.slice(-4)}`,
  ),
}));

const PLAYER = '0xabc1234567890abcdef1234567890abcdef12345';
const OPPONENT = '0xdef0987654321fedcba0987654321fedcba09876';

describe('PlayerVsPlayer — render contract', () => {
  it('PVP.1 — renders section labelled "Jugadores enfrentados"', () => {
    render(<PlayerVsPlayer playerAddress={PLAYER} phase="searching" />);
    expect(screen.getByRole('region', { name: 'Jugadores enfrentados' })).toBeInTheDocument();
  });

  it('PVP.2 — player circle renders truncated address slices + "Tú" label', () => {
    render(<PlayerVsPlayer playerAddress={PLAYER} phase="searching" />);
    // address.slice(0,6) + ...address.slice(-4) → "0xabc1" + "...2345"
    expect(screen.getByText('0xabc1')).toBeInTheDocument();
    expect(screen.getByText('...2345')).toBeInTheDocument();
    expect(screen.getByText('Tú')).toBeInTheDocument();
  });
});

describe('PlayerVsPlayer — opponent phase fork', () => {
  it('PVP.3 — phase="searching": opponent placeholder ("?" + "Buscando…")', () => {
    render(<PlayerVsPlayer playerAddress={PLAYER} phase="searching" />);
    expect(screen.getByRole('img', { name: 'Buscando oponente' })).toBeInTheDocument();
    expect(screen.getByText('Buscando…')).toBeInTheDocument();
    expect(screen.getByText('?')).toBeInTheDocument();
  });

  it('PVP.4 — phase="found" + opponentAddress provided + isBot=false: shows opponent truncated address', () => {
    render(
      <PlayerVsPlayer playerAddress={PLAYER} opponentAddress={OPPONENT} phase="found" />,
    );
    expect(screen.getByRole('img', { name: `Oponente: ${OPPONENT}` })).toBeInTheDocument();
    expect(screen.getByText('0xdef0')).toBeInTheDocument();
    expect(screen.getByText('...9876')).toBeInTheDocument();
    expect(screen.getByText('Oponente')).toBeInTheDocument();
  });

  it('PVP.5 — phase="found" + isBot=true: shows "Bot" label + "Bot transparente" caption', () => {
    render(
      <PlayerVsPlayer playerAddress={PLAYER} opponentAddress={OPPONENT} phase="found" isBot />,
    );
    expect(screen.getByRole('img', { name: 'Bot: Bot' })).toBeInTheDocument();
    expect(screen.getByText('Bot transparente')).toBeInTheDocument();
    // The bold "Bot" inside the circle is rendered as a separate span.
    expect(screen.getAllByText('Bot').length).toBeGreaterThanOrEqual(1);
  });

  it('PVP.6 — phase="found" but NO opponentAddress: falls back to searching placeholder', () => {
    // phase === 'found' && opponentAddress ? Found : Searching — falsy
    // opponentAddress short-circuits to the searching variant.
    render(<PlayerVsPlayer playerAddress={PLAYER} phase="found" />);
    expect(screen.getByRole('img', { name: 'Buscando oponente' })).toBeInTheDocument();
  });
});
