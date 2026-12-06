/**
 * CommitRequiredCard — auto-commit UX (odd/tasks/auto-commit-flow.md S2/S3/S4/S6;
 * R1 enterprise-review #1823 pins).
 *
 * The card fires `createDuelFromQueue` automatically when a pairing arrives.
 * AC.1 pins "exactly once, exact args" with a spy; AC.2 pins that an expired
 * window NEVER fires (it asserts the absence of the write flow, not just the
 * presence of the expiry copy); AC.4 pins that a NEW pairing arriving while
 * the card is mounted fires again with the new args (the fire-once is keyed
 * by pairing identity, not component instance); AC.3 pins that a wallet
 * cancellation maps as a deliberate decline.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const createSpy = vi.fn();

vi.mock('@/queue/useCreateDuelFromQueue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/queue/useCreateDuelFromQueue')>();
  return {
    ...actual,
    useCreateDuelFromQueue: () => {
      const real = actual.useCreateDuelFromQueue();
      return { ...real, create: createSpy };
    },
  };
});

function wrappers(commitRequired: CommitRequired) {
  const h = harness({});
  const WalletCtx = walletWrapper({ address: HARNESS_ADDRESS });
  const WsCtx = wsWrapper({ commitRequired });
  const Wrapper = function FullWrapper({ children }: { children: ReactNode }) {
    return createElement(WsCtx, null, createElement(WalletCtx, null, h.Wrapper({ children })));
  };
  return { Wrapper, settle: h.settle, rerender: render };
}

beforeEach(() => {
  createSpy.mockClear();
  sessionStorage.clear();
});

describe('CommitRequiredCard — auto-commit al emparejar', () => {
  it('AC.1 — dispara la creación exactamente una vez, con los args del emparejamiento', async () => {
    const { Wrapper, settle } = wrappers(COMMIT);
    const view = render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: Wrapper });
    await settle();

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    expect(createSpy).toHaveBeenCalledWith({
      p1: HARNESS_ADDRESS,
      p2: COMMIT.opponent,
      gameType: COMMIT.gameType,
      tierId: COMMIT.tier,
    });
    // And once the write flow is in flight, the manual CTA never existed (S2):
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear duelo' })).not.toBeInTheDocument();
    view.unmount();
  });

  it('AC.2 — ventana vencida: NO dispara la creación (pin que puede fallar)', async () => {
    const expired: CommitRequired = { ...COMMIT, expiresAt: Math.floor(Date.now() / 1000) - 1 };
    const { Wrapper, settle } = wrappers(expired);
    render(<CommitRequiredCard commitRequired={expired} />, { wrapper: Wrapper });
    await settle();
    expect(createSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/emparejamiento expirado/i)).toBeInTheDocument();
  });

  it('AC.4 — nuevo emparejamiento en montado: dispara de nuevo con los nuevos args', async () => {
    const { Wrapper, settle } = wrappers(COMMIT);
    const view = render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: Wrapper });
    await settle();
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));

    // Pairing B replaces A in place (the reducer does this after the worker's
    // sweeper re-pairs): same component instance, different identity.
    const pairingB: CommitRequired = {
      ...COMMIT,
      opponent: '0x16d90000000000000000000000000000000009e9',
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    };
    view.rerender(createElement(Wrapper, null, <CommitRequiredCard commitRequired={pairingB} />));
    await settle();
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(2));
    expect(createSpy).toHaveBeenLastCalledWith(expect.objectContaining({ p2: pairingB.opponent }));
    view.unmount();
  });

  it('AC.5 — remount con el MISMO emparejamiento NO re-dispara (invariante del stamp)', async () => {
    // This is why the stamp exists at all: the boolean-ref fix fired again on
    // every route remount. Unmount + remount with identical pairing = no fire.
    const first = wrappers(COMMIT);
    const view = render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: first.Wrapper });
    await first.settle();
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    view.unmount();

    const second = wrappers(COMMIT);
    render(<CommitRequiredCard commitRequired={COMMIT} />, { wrapper: second.Wrapper });
    await second.settle();
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('AC.3 — rechazo en la wallet: decline deliberado, nunca error de sistema', async () => {
    const { parseQueueError } = await import('@/queue/errors');
    const rejected = new Error('User rejected the request.');
    const mapped = parseQueueError(rejected);
    expect(mapped).toMatch(/cancelada/i);
    expect(mapped).not.toMatch(/falló|intenta de nuevo/i);
  });
});
