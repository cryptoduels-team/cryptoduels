/**
 * QueueIdleCard — the idle "Entrar en la cola" card.
 *
 * Pure display: the on-chain tier amount is read by the parent (QueueSection)
 * and passed as a prop, and the enter hook is injected, so this suite needs no
 * providers and no mocks.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CHAIN_ID } from '@/contracts/addresses';
import { explorerTxUrl } from '@/shared/lib/explorer';
import { HARNESS_TX_HASH } from '@/test/wagmi-harness';
import { TX_REVERTED_MESSAGE } from '../errors';
import type { useEnterQueue } from '../useEnterQueue';
import { QueueIdleCard } from './QueueIdleCard';

const idleEnterQueue: ReturnType<typeof useEnterQueue> = {
  step: 'idle',
  error: null,
  txHash: undefined,
  enter: async () => true,
  reset: () => {},
  isBusy: false,
  canRetry: true,
};

describe('QueueIdleCard', () => {
  it('QI.1 — shows the on-chain tier amount, not a mock value', () => {
    render(
      <QueueIdleCard
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={2_500_000n}
        enterQueue={idleEnterQueue}
      />,
    );
    expect(screen.getByText('2.5 USDC')).toBeTruthy();
    // 1.00 USDC is the MOCK_TIERS value for tier 1: a mock number in a
    // funds-blocking card is the defect under test.
    expect(screen.queryByText('1.00 USDC')).toBeNull();
  });

  it('QI.2 — shows a placeholder until the tier amount is known', () => {
    render(
      <QueueIdleCard
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={undefined}
        enterQueue={idleEnterQueue}
      />,
    );
    expect(screen.getByText('— USDC')).toBeTruthy();
    expect(screen.queryByText('1.00 USDC')).toBeNull();
  });

  it('QI.3 — skill games skip the VRF fee (gameType 3)', () => {
    render(
      <QueueIdleCard
        gameType={3}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={1_000_000n}
        enterQueue={idleEnterQueue}
      />,
    );
    expect(screen.getByText(/no hace falta/)).toBeTruthy();
    expect(screen.getByText('0 RON')).toBeTruthy();
  });

  it('QI.4 — chance games show the VRF fee (gameType 0)', () => {
    render(
      <QueueIdleCard
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={1_000_000n}
        enterQueue={idleEnterQueue}
      />,
    );
    expect(screen.getByText('4.1 RON')).toBeTruthy();
    expect(screen.queryByText(/no hace falta/)).toBeNull();
  });

  it('QI.5 — a failed write with a txHash offers the explorer link', () => {
    // A reverted tx is on-chain: the failed notice must keep the hash and link
    // it so the player can verify the revert without leaving the screen.
    const failedEnterQueue: ReturnType<typeof useEnterQueue> = {
      step: 'failed',
      error: TX_REVERTED_MESSAGE,
      txHash: HARNESS_TX_HASH,
      enter: async () => true,
      reset: () => {},
      isBusy: false,
      canRetry: true,
    };
    render(
      <QueueIdleCard
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={1_000_000n}
        enterQueue={failedEnterQueue}
      />,
    );
    expect(screen.getByText(TX_REVERTED_MESSAGE)).toBeInTheDocument();
    // The failed notice must be announced to the player, not rendered silently
    // (a role=status notice would not surface a funds-adjacent failure).
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver transacción/ })).toHaveAttribute(
      'href',
      explorerTxUrl(CHAIN_ID, HARNESS_TX_HASH) as string,
    );
  });

  it('QI.6 — a failed write without a txHash renders the alert without any link', () => {
    // A pre-send failure (wallet rejection) has no on-chain tx: offering a
    // link would point at nothing, so the alert stands alone.
    const failedNoHash: ReturnType<typeof useEnterQueue> = {
      step: 'failed',
      error: TX_REVERTED_MESSAGE,
      txHash: undefined,
      enter: async () => true,
      reset: () => {},
      isBusy: false,
      canRetry: true,
    };
    render(
      <QueueIdleCard
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        isConnected
        entryLoading={false}
        tierAmount={1_000_000n}
        enterQueue={failedNoHash}
      />,
    );
    // No link text: the alert's text is exactly the error message, so the
    // exact toHaveTextContent match doubles as a "no link appended" check.
    expect(screen.getByRole('alert')).toHaveTextContent(TX_REVERTED_MESSAGE);
    expect(screen.queryByRole('link', { name: /Ver transacción/ })).toBeNull();
  });
});
