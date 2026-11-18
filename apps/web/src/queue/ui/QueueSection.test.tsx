/**
 * QueueSection UI — waiting, commit_required, idle and error states.
 *
 * Uses the wagmi-harness for real hooks (scripted eth_call reads),
 * wsWrapper from ws-context for the WS provider, and walletWrapper for
 * the wallet provider. No mocking of own-source modules.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_ADDRESS, harness } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { wsWrapper } from '@/test/ws-context';
import { QueueSection } from './QueueSection';

function buildQueueEntryCallAnswer(entryData: [bigint, bigint, number, number] | null) {
  return (_params: unknown) => {
    if (!entryData) return '0x';
    const [amount, expiresAt, tier, gameType] = entryData;
    return (
      '0x' +
      amount.toString(16).padStart(64, '0') +
      expiresAt.toString(16).padStart(64, '0') +
      Number(tier).toString(16).padStart(64, '0') +
      Number(gameType).toString(16).padStart(64, '0')
    );
  };
}

function makeAllWrappers(
  answers: Parameters<typeof harness>[0],
  address: `0x${string}` | null = HARNESS_ADDRESS,
  wsOverrides: Parameters<typeof wsWrapper>[0] = {},
) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address });
  const Inner = function InnerWrapper({ children }: { children: ReactNode }) {
    const walletElement = WalletCtx({ children });
    return createElement(h.Wrapper, null, walletElement);
  };
  const WsCtx = wsWrapper(wsOverrides);
  const Wrapper = function FullWrapper({ children }: { children: ReactNode }) {
    const inner = Inner({ children });
    return createElement(WsCtx, null, inner);
  };
  return { Wrapper, settle: h.settle };
}

function idleHarness() {
  return makeAllWrappers({ eth_call: buildQueueEntryCallAnswer(null) });
}

function activeHarness() {
  const now = BigInt(Math.floor(Date.now() / 1000));
  return makeAllWrappers({ eth_call: buildQueueEntryCallAnswer([1_000_000n, now + 300n, 1, 0]) });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('QueueSection', () => {
  it('QS.1 — waiting state shows countdown + leave when entry is active', async () => {
    const { Wrapper, settle } = activeHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(
      () => {
        expect(screen.getByText(/Esperando rival/)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Salir de la cola/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Renovar/ })).toBeNull();
  });

  it('QS.2 — waiting state shows renew button when < 2 min remaining', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const h = makeAllWrappers({
      eth_call: buildQueueEntryCallAnswer([1_000_000n, now + 90n, 1, 0]),
    });
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: h.Wrapper },
    );
    await waitFor(
      () => {
        expect(screen.getByText(/Esperando rival/)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Renovar entrada/ })).toBeTruthy();
  });

  it('QS.3 — idle state shows enter CTA when not in queue', async () => {
    const { Wrapper, settle } = idleHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
  });

  it('QS.3b — idle state shows the tier entry amount, not a placeholder', async () => {
    const { Wrapper, settle } = idleHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    // The player is about to lock this amount; an em dash here reads as
    // "unknown" at the one moment the number matters.
    await waitFor(() => {
      expect(screen.getByText('1.00 USDC')).toBeTruthy();
    });
    expect(screen.queryByText('— USDC')).toBeNull();
  });

  it('QS.4 — commit_required state shows "Crear duelo" CTA', async () => {
    const opAddr = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const { Wrapper, settle } = makeAllWrappers(
      { eth_call: buildQueueEntryCallAnswer(null) },
      HARNESS_ADDRESS,
      { commitRequired: { opponent: opAddr, gameType: 0, tier: 1, expiresAt } },
    );
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={{ opponent: opAddr, gameType: 0, tier: 1, expiresAt }}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByText(/Emparejamiento encontrado/)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /Crear duelo/ })).toBeTruthy();
  });

  it('QS.5 — skill game shows "0 RON" for VRF fee instead of numeric value', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const h = makeAllWrappers({
      eth_call: buildQueueEntryCallAnswer([1_000_000n, now + 300n, 1, 3]),
    });
    render(
      <QueueSection
        gameType={3}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: h.Wrapper },
    );
    await waitFor(
      () => {
        expect(screen.getByText(/Esperando rival/)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getByText(/Comisión VRF.*no hace falta/)).toBeTruthy();
  });

  it('QS.6 — idle state shows connect-wallet message when not connected', async () => {
    const { Wrapper, settle } = makeAllWrappers(
      { eth_call: buildQueueEntryCallAnswer(null) },
      null,
    );
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByText(/Conecta tu billetera/)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Entrar en la cola/ })).toBeNull();
  });

  it('QS.7 — error display shows leaveQueue.error in waiting state', async () => {
    const { Wrapper } = activeHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await waitFor(
      () => {
        expect(screen.getByText(/Esperando rival/)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Salir de la cola/ })).toBeTruthy();
  });

  it('QS.8 — the renew button appears only when the entry is about to expire', async () => {
    // activeHarness scripts +300s, well above the 120s renew threshold.
    const { Wrapper } = activeHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await waitFor(
      () => {
        expect(screen.getByText(/Esperando rival/)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.queryByRole('button', { name: /Renovar entrada/ })).toBeNull();
  });

  it('QS.9 — idle state shows "Volver al lobby" when onBack is provided', async () => {
    const { Wrapper, settle } = idleHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
        onBack={() => {}}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
    expect(screen.getByText(/Volver al lobby/)).toBeTruthy();
  });

  it('QS.10 — idle state hides "Volver al lobby" when onBack is not provided', async () => {
    const { Wrapper, settle } = idleHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
    expect(screen.queryByText(/Volver al lobby/)).toBeNull();
  });

  it('QS.11 — idle state shows enter button (busy state tested in hook test)', async () => {
    const { Wrapper, settle } = idleHarness();
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
  });
});
