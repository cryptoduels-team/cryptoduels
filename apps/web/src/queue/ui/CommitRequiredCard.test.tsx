/**
 * CommitRequiredCard — the commit CTA wherever the player is (queue-entry-payments
 * follow-up UX; odd/tasks/commit-required-ux.md S1).
 *
 * Reuses the QueueSection test harness (real wallet + ws wrappers over the
 * wagmi transport) because the create path is an on-chain write; the render +
 * disabled-gating matrix is what this pins. The click flow itself (useCreate
 * DuelFromQueue) is pinned in its own suite — this card adds no signing logic.
 */

import { render, screen } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { HARNESS_ADDRESS, harness } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { wsWrapper } from '@/test/ws-context';
import type { CommitRequired } from '@/ws/state/game-state';
import { CommitRequiredCard } from './CommitRequiredCard';

const COMMIT: CommitRequired = {
  opponent: '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29',
  gameType: 3,
  tier: 1,
  expiresAt: Math.floor(Date.now() / 1000) + 30,
};

function wrappers(commitRequired: CommitRequired) {
  const h = harness({});
  const WalletCtx = walletWrapper({ address: HARNESS_ADDRESS });
  const WsCtx = wsWrapper({ commitRequired });
  const Wrapper = function FullWrapper({ children }: { children: ReactNode }) {
    return createElement(WsCtx, null, createElement(WalletCtx, null, h.Wrapper({ children })));
  };
  return { Wrapper, settle: h.settle };
}

describe('CommitRequiredCard — commit CTA outside the lobby', () => {
  it('renders the pairing (opponent, game, countdown) and an enabled CTA', async () => {
    const { Wrapper, settle } = wrappers(COMMIT);
    render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: Wrapper });
    await settle();
    await import('react').then(() => {
      expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    });
    expect(screen.getByText(/ajedrez/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear duelo' })).toBeEnabled();
  });

  it('the CTA is disabled once the commit window has expired', async () => {
    const expired: CommitRequired = {
      ...COMMIT,
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    };
    const { Wrapper, settle } = wrappers(expired);
    render(<CommitRequiredCard commitRequired={expired} />, { wrapper: Wrapper });
    await settle();
    expect(screen.getByRole('button', { name: 'Crear duelo' })).toBeDisabled();
  });
});
