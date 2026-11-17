/**
 * `StuckDuelRecovery` — the manual safeguard the player triggers when a duel is
 * stuck past the refund deadline. Tests run against the chain at the wire: the
 * harness answers `duels()`, `duelExpirationBlocks()` and blockNumber as scripted
 * eth_calls, so "stuck" is proven the way the contract decides it, not with a
 * mocked hook (T1 of the testing guidelines: own modules and wagmi are not
 * mockable here).
 *
 * Harness arithmetic: the transport answers eth_blockNumber with 0x65 (101), so a
 * duel created at block 40 with a 50-block window is stuck (40 + 50 <= 101) and a
 * 200-block window is not (240 > 101). Those numbers are the test's fixture, the
 * same way a createdBlock is a chain fact.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { HARNESS_ADDRESS, HARNESS_TX_HASH, harness, type RpcAnswers } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { StuckDuelRecovery } from './StuckDuelRecovery';

const DUEL_ID = 21n;

function encodeUint(value: bigint): string {
  return value.toString(16).padStart(64, '0');
}

function encodeBool(value: boolean): string {
  return value ? '01'.padStart(64, '0') : '00'.padStart(64, '0');
}

function encodeAddress(address: string): string {
  return address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

/**
 * Answer the two reads the hook makes, routed by selector:
 *   duels(uint256)          -> 0x859a62d0 — 12-field struct, status at field 5
 *   duelExpirationBlocks()  -> 0x168e222a — uint256
 */
function buildDuelCallAnswer(options: {
  status: number;
  createdBlock: bigint;
  expiryBlocks: bigint;
}): (params: unknown) => string {
  return (params: unknown) => {
    if (typeof params !== 'object' || params === null) return '0x';
    const callParams = params as { data?: string }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';
    const selector = tx.data.slice(0, 10);

    if (selector === '0x859a62d0') {
      return (
        '0x' +
        encodeAddress('0x1111111111111111111111111111111111111111') +
        encodeAddress('0x2222222222222222222222222222222222222222') +
        encodeUint(5_000_000n) +
        encodeUint(0n) +
        encodeUint(1n) +
        encodeUint(BigInt(options.status)) +
        encodeUint(options.createdBlock) +
        '00'.repeat(32) +
        encodeUint(0n) +
        encodeBool(false) +
        encodeUint(400n) +
        encodeUint(0n)
      );
    }
    if (selector === '0x168e222a') {
      return `0x${encodeUint(options.expiryBlocks)}`;
    }
    return '0x';
  };
}

function makeWrapper(answers: RpcAnswers, address: `0x${string}` | null = null) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address: address ?? undefined });
  const Wrapper = function WalletHarness({ children }: { children: ReactNode }) {
    const walletElement = WalletCtx({ children });
    return createElement(h.Wrapper, null, walletElement);
  };
  return {
    Wrapper,
    settle: async () => {
      await act(async () => {
        await h.settle();
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('StuckDuelRecovery', () => {
  it('SR.1 — a duel past its deadline shows the recover button', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 50n }),
    });
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Recuperar fondos/ })).toBeInTheDocument();
    });
  });

  it('SR.2 — an active duel inside its window shows nothing', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 200n }),
    });
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();
    expect(screen.queryByRole('button', { name: /Recuperar fondos/ })).toBeNull();
  });

  it('SR.3 — a resolved duel shows nothing, whatever the deadline', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildDuelCallAnswer({ status: 2, createdBlock: 40n, expiryBlocks: 50n }),
    });
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();
    expect(screen.queryByRole('button', { name: /Recuperar fondos/ })).toBeNull();
  });

  it('SR.4 — no duelId renders nothing at all', async () => {
    const { Wrapper, settle } = makeWrapper({});
    render(<StuckDuelRecovery duelId={undefined} />, { wrapper: Wrapper });
    await settle();
    expect(screen.queryByRole('button', { name: /Recuperar fondos/ })).toBeNull();
  });

  it('SR.5 — clicking sends expireDuel and confirms success', async () => {
    let sentExpireDuel = false;
    const { Wrapper, settle } = makeWrapper(
      {
        eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 50n }),
        eth_sendTransaction: (params: unknown) => {
          const tx = (Array.isArray(params) ? params[0] : params) as { data?: string };
          if (tx?.data?.startsWith('0xeb3323f1')) sentExpireDuel = true;
          return HARNESS_TX_HASH;
        },
        eth_getTransactionReceipt: receiptWithoutEvents(
          '0x3333333333333333333333333333333333333333',
        ),
      },
      HARNESS_ADDRESS,
    );
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();

    const button = await screen.findByRole('button', { name: /Recuperar fondos/ });
    await act(async () => {
      fireEvent.click(button);
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toBeInTheDocument();
    });
    expect(sentExpireDuel).toBe(true);
    expect(screen.getByText(/Fondos recuperados/)).toBeInTheDocument();
    // The done state surfaces the mined transaction, so the player can verify
    // the refund on the explorer without leaving the screen.
    expect(screen.getByRole('link', { name: /Ver transacci/ })).toHaveAttribute(
      'href',
      expect.stringContaining(HARNESS_TX_HASH.slice(2, 10)),
    );
  });

  it('SR.6 — a reverted expiry surfaces an error and the button again', async () => {
    const { Wrapper, settle } = makeWrapper(
      {
        eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 50n }),
        eth_sendTransaction: () => {
          throw new Error('execution reverted: DuelNotActive');
        },
      },
      HARNESS_ADDRESS,
    );
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();

    const button = await screen.findByRole('button', { name: /Recuperar fondos/ });
    await act(async () => {
      fireEvent.click(button);
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    // parseDuelError maps the contract's revert name to the actionable message.
    expect(screen.getByText(/ya no está activo/)).toBeInTheDocument();
    // The failed path re-enables the button: a retry must be possible.
    expect(screen.getByRole('button', { name: /Recuperar fondos/ })).not.toBeDisabled();
  });

  it('SR.7 — a transaction mined as reverted surfaces the revert message', async () => {
    const { Wrapper, settle } = makeWrapper(
      {
        eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 50n }),
        eth_sendTransaction: () => HARNESS_TX_HASH,
        eth_getTransactionReceipt: receiptWithoutEvents(
          '0x3333333333333333333333333333333333333333',
          '0x0',
        ),
      },
      HARNESS_ADDRESS,
    );
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();

    const button = await screen.findByRole('button', { name: /Recuperar fondos/ });
    await act(async () => {
      fireEvent.click(button);
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText(/se revirtió/)).toBeInTheDocument();
  });

  it('SR.8 — a wallet rejection reads as cancelled, not as a failure', async () => {
    const { Wrapper, settle } = makeWrapper(
      {
        eth_call: buildDuelCallAnswer({ status: 1, createdBlock: 40n, expiryBlocks: 50n }),
        eth_sendTransaction: () => {
          throw new Error('User rejected the request.');
        },
      },
      HARNESS_ADDRESS,
    );
    render(<StuckDuelRecovery duelId={DUEL_ID} />, { wrapper: Wrapper });
    await settle();

    const button = await screen.findByRole('button', { name: /Recuperar fondos/ });
    await act(async () => {
      fireEvent.click(button);
    });

    await waitFor(() => {
      expect(screen.getByText('Transacción cancelada.')).toBeInTheDocument();
    });
  });
});
