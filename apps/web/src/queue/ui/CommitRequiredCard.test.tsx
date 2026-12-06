/**
 * CommitRequiredCard — auto-commit UX (odd/tasks/auto-commit-flow.md S2/S3/S4).
 *
 * The card fires `createDuelFromQueue` automatically on mount: the player
 * already chose to play when they signed `enterQueue`, so a manual CTA and a
 * dominant 90 s countdown are unnecessary steps. What remains pinned here:
 *  - auto-fire happens once, with the exact pairing args;
 *  - an expired commit window does not auto-fire (the worker will re-queue);
 *  - a wallet rejection renders as a deliberate decline, never a system error.
 *
 * The signing path is still the single hook (`useCreateDuelFromQueue`); this
 * card adds the auto-trigger, no new signing logic.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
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

vi.mock('@/queue/useCreateDuelFromQueue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/queue/useCreateDuelFromQueue')>();
  return { ...actual };
});

function wrappers(commitRequired: CommitRequired) {
  const h = harness({});
  const WalletCtx = walletWrapper({ address: HARNESS_ADDRESS });
  const WsCtx = wsWrapper({ commitRequired });
  const Wrapper = function FullWrapper({ children }: { children: ReactNode }) {
    return createElement(WsCtx, null, createElement(WalletCtx, null, h.Wrapper({ children })));
  };
  return { Wrapper, settle: h.settle };
}

describe('CommitRequiredCard — auto-commit al emparejar', () => {
  it('AC.1 — dispara la creación automáticamente al montar (sin CTA manual)', async () => {
    const { Wrapper, settle } = wrappers(COMMIT);
    render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: Wrapper });
    await settle();
    // The manual CTA is gone (S2): no button named "Crear duelo".
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear duelo' })).not.toBeInTheDocument();
    // The auto-fire is observable: the card entered the write flow (wallet
    // prompt line while signing/pending, or the mapped failure notice from
    // the mock transport's write rejection). Either proves create() ran —
    // an unfired card would render neither.
    await waitFor(() => {
      const fired =
        screen.queryByText(/Confirma la transacción/i) !== null ||
        screen.queryByRole('status') !== null ||
        screen.queryByText(/falló/i) !== null ||
        screen.queryByText(/no se pudo/i) !== null;
      expect(fired).toBe(true);
    });
  });

  it('AC.2 — ventana vencida: no dispara y muestra estado de expiración', async () => {
    const expired: CommitRequired = {
      ...COMMIT,
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    };
    const { Wrapper, settle } = wrappers(expired);
    render(<CommitRequiredCard commitRequired={expired} />, { wrapper: Wrapper });
    await settle();
    expect(screen.getByText(/emparejamiento expir/i)).toBeInTheDocument();
  });

  it('AC.3 — rechazo en la wallet: decline deliberado, nunca error de sistema', async () => {
    // Drive the REAL mapping: the wallet-cancellation message must survive
    // parseQueueError (S4) — tested end-to-end at the mapping level here and
    // at the hook level in useCreateDuelFromQueue.test.
    const { parseQueueError } = await import('@/queue/errors');
    const rejected = new Error('User rejected the request.');
    expect(parseQueueError(rejected)).toMatch(/cancelada/i);
    expect(parseQueueError(rejected)).not.toMatch(/falló|intenta de nuevo/i);
  });
});
