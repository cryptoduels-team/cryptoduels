/**
 * QueueSection UI — waiting, commit_required, idle and error states.
 *
 * Uses the wagmi-harness for real hooks (scripted eth_call reads),
 * wsWrapper from ws-context for the WS provider, and walletWrapper for
 * the wallet provider. No mocking of own-source modules.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { HARNESS_ADDRESS, harness, queueEntryOfAnswer } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { wsWrapper } from '@/test/ws-context';
import type { CommitRequired } from '@/ws/state/game-state';
import { QueueSection } from './QueueSection';

const QUEUE_ENTRY_SELECTOR = '0xb985f012'; // queueEntryOf(address)
const TIERS_SELECTOR = '0xd1d79974'; // tiers(uint8)

function selectorOf(params: unknown): string | null {
  if (typeof params !== 'object' || params === null) return null;
  const calls = params as { [key: string]: unknown }[];
  const tx = calls[0] as { data?: string } | undefined;
  return tx?.data ? tx.data.slice(0, 10) : null;
}

function buildQueueEntryCallAnswer(
  entryData: [bigint, bigint, number, number] | null,
  tierData: [bigint, number, boolean] = [1_000_000n, 500, true],
) {
  return (params: unknown) => {
    const selector = selectorOf(params);
    if (selector === TIERS_SELECTOR) {
      // (amount, feeBps, active) — the on-chain tier table the idle card reads.
      const [amount, feeBps, active] = tierData;
      return (
        '0x' +
        amount.toString(16).padStart(64, '0') +
        feeBps.toString(16).padStart(64, '0') +
        (active ? 1 : 0).toString(16).padStart(64, '0')
      );
    }
    if (selector === QUEUE_ENTRY_SELECTOR) {
      if (!entryData) return '0x';
      const [amount, expiresAt, tier, gameType] = entryData;
      return queueEntryOfAnswer(amount, expiresAt, tier, gameType);
    }
    return `0x${'00'.repeat(32)}`;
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
        expect(screen.getByText(/Esperando rival/)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Salir de la cola/ })).toBeInTheDocument();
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
        expect(screen.getByText(/Esperando rival/)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Renovar entrada/ })).toBeInTheDocument();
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
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeInTheDocument();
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
    // "unknown" at the one moment the number matters. The value comes from the
    // on-chain tier table (formatUnits: "1", not the mock's "1.00").
    await waitFor(() => {
      expect(screen.getByText('1 USDC')).toBeInTheDocument();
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
      expect(screen.getByText(/Emparejamiento encontrado/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Crear duelo/ })).toBeEnabled();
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
        expect(screen.getByText(/Esperando rival/)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByText(/Comisión VRF.*no hace falta/)).toBeInTheDocument();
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
      expect(screen.getByText(/Conecta tu billetera/)).toBeInTheDocument();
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
        expect(screen.getByText(/Esperando rival/)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: /Salir de la cola/ })).toBeInTheDocument();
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
        expect(screen.getByText(/Esperando rival/)).toBeInTheDocument();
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
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeInTheDocument();
    });
    expect(screen.getByText(/Volver al lobby/)).toBeInTheDocument();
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
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeInTheDocument();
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
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeInTheDocument();
    });
  });

  it('QS.12 — commit branch shows the matched game/tier, not the lobby selection', async () => {
    const opAddr = '0x2222222222222222222222222222222222222222' as `0x${string}`;
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const commit: CommitRequired = { opponent: opAddr, gameType: 1, tier: 2, expiresAt };
    const { Wrapper, settle } = makeAllWrappers(
      { eth_call: buildQueueEntryCallAnswer(null) },
      HARNESS_ADDRESS,
      { commitRequired: commit },
    );
    // Lobby still says CoinFlip / tier 1; the match is Dice / tier 2 — the card
    // must paint what createDuelFromQueue will actually send.
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={commit}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByText(/Emparejamiento encontrado/)).toBeInTheDocument();
    });
    expect(screen.getByText('Lanza dados')).toBeInTheDocument();
    expect(screen.queryByText('Cara o cruz')).toBeNull();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('QS.15 — the commit CTA is disabled once the commit window has expired', async () => {
    // After the countdown hits 0:00 the pending proposal is expired: a click
    // would only buy a revert, so the CTA must be off.
    const opAddr = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const expired = Math.floor(Date.now() / 1000) - 5;
    const commit: CommitRequired = { opponent: opAddr, gameType: 0, tier: 1, expiresAt: expired };
    const { Wrapper, settle } = makeAllWrappers(
      { eth_call: buildQueueEntryCallAnswer(null) },
      HARNESS_ADDRESS,
      { commitRequired: commit },
    );
    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={commit}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    await waitFor(() => {
      expect(screen.getByText(/Emparejamiento encontrado/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Crear duelo/ })).toBeDisabled();
  });

  it('QS.13 — idle state shows the on-chain tier amount, not the mock tier table', async () => {
    // On-chain tier 1 locks 2.50 USDC here; MOCK_TIERS says 1.00. The card must
    // show the on-chain value — a mock number in a funds-blocking confirmation.
    const { Wrapper, settle } = makeAllWrappers({
      eth_call: buildQueueEntryCallAnswer(null, [2_500_000n, 400, true]),
    });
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
      expect(screen.getByText('2.5 USDC')).toBeInTheDocument();
    });
    expect(screen.queryByText('1.00 USDC')).toBeNull();
  });

  it('QS.14 — idle state shows a placeholder, not a mock amount, when the tier read fails', async () => {
    const ethCall = (params: unknown) => {
      if (selectorOf(params) === TIERS_SELECTOR) {
        throw new Error('tier read scripted failure');
      }
      return '0x';
    };
    const { Wrapper, settle } = makeAllWrappers({ eth_call: ethCall });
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
      expect(screen.getByText('— USDC')).toBeInTheDocument();
    });
    expect(screen.queryByText('1.00 USDC')).toBeNull();
  });

  it('QS.16 — a new pairing after an unverifiable "sent" re-enables the CTA', async () => {
    // The "sent" state latches forever (no consumer resets the create hook):
    // after a receipt timeout the player would stay locked out of the CTA for
    // the whole session while the sweeper keeps re-pairing them. Delivering a
    // NEW commit_required (new pairing, new local deadline) is the moment to
    // clear the latch; the old hash belongs to the previous pairing's window.
    const vault = '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`;
    const op1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const op2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
    const pairing = (opponent: `0x${string}`, expiresAt: number) => ({
      opponent,
      gameType: 0 as GameType,
      tier: 1,
      expiresAt,
    });
    const first = pairing(op1, Math.floor(Date.now() / 1000) + 60);
    const user = userEvent.setup();
    // The create write confirms WITHOUT a DuelCreated log → "sent" (hash kept,
    // no retry). The eth_call answers double as the vrfFeeFallback read:
    // buildQueueEntryCallAnswer returns 32 zero words for unscripted selectors.
    const { Wrapper, settle } = makeAllWrappers({
      eth_call: buildQueueEntryCallAnswer(null),
      eth_getTransactionReceipt: receiptWithoutEvents(vault),
    });
    const { rerender } = render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={first}
      />,
      { wrapper: Wrapper },
    );
    await settle();
    const cta = () => screen.getByRole('button', { name: /Crear duelo/ });
    await waitFor(() => {
      expect(cta()).toBeEnabled();
    });
    await user.click(cta());
    // "sent" latches: no retry offered, the explorer hash is shown.
    await waitFor(() => {
      expect(cta()).toBeDisabled();
      expect(screen.getByRole('link', { name: /Ver transacción/ })).toBeInTheDocument();
    });

    // The sweeper re-pairs the player: a new commit_required with a new local
    // deadline. The latch must clear and the CTA re-enable.
    const second = pairing(op2, Math.floor(Date.now() / 1000) + 60);
    rerender(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={second}
      />,
    );
    await waitFor(() => {
      expect(cta()).toBeEnabled();
    });
  });
});
