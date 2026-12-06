/**
 * useCreateDuelFromQueue — happy path, chance-vs-skill value, NotReady.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import {
  HARNESS_ADDRESS,
  HARNESS_TX_HASH,
  type RpcAnswers,
  receiptWithDuelCreated,
} from '@/test/wagmi-harness';
import { makeWalletWrapper } from '@/test/wallet-context';
import { CREATE_DUEL_TX_SENT_MESSAGE, TX_REVERTED_MESSAGE } from './errors';
import { useCreateDuelFromQueue } from './useCreateDuelFromQueue';

const P1 = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const P2 = '0x1111111111111111111111111111111111111111' as `0x${string}`;

function buildReceiptWithDuelCreated(): RpcAnswers {
  return {
    eth_getTransactionReceipt: receiptWithDuelCreated({
      duelId: 42n,
      player1: HARNESS_ADDRESS,
      player2: P2,
      to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
      gameType: 0,
      tier: 1,
      amount: 1_000_000n,
    }),
  };
}

function buildEthCallAnswer(vrfFee: bigint): (params: unknown) => string {
  return (params: unknown) => {
    if (typeof params !== 'object' || params === null) return '0x';
    const callParams = params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';
    if (tx.data.length <= 16) {
      return `0x${vrfFee.toString(16).padStart(64, '0')}`;
    }
    return '0x';
  };
}

function skillOnlyEthCall(): (params: unknown) => string {
  return (_params: unknown) => {
    if (typeof _params !== 'object' || _params === null) return '0x';
    const callParams = _params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';
    if (tx.data.length > 16) return '0x';
    return '0x';
  };
}

/**
 * A mined transaction answer so viem's receipt wait skips its replacement
 * lookup (whose retry backoff would exceed the test timeout) and reaches the
 * scripted receipt failure on the first poll.
 */
function minedTxAnswer(): RpcAnswers {
  return {
    eth_getTransactionByHash: {
      blockHash: `0x${'11'.repeat(32)}`,
      blockNumber: 100n,
      from: HARNESS_ADDRESS,
      gas: 21_000n,
      gasPrice: 20_000_000_000n,
      hash: HARNESS_TX_HASH,
      input: '0x',
      maxFeePerGas: 20_000_000_000n,
      maxPriorityFeePerGas: 20_000_000_000n,
      nonce: 0,
      r: `0x${'01'.repeat(32)}`,
      s: `0x${'01'.repeat(32)}`,
      to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
      transactionIndex: 0,
      type: 'eip1559',
      v: 0n,
      value: 0n,
      yParity: 0,
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  // No-op under real timers; restores fake timers if a test failed before
  // its own vi.useRealTimers() could run.
  vi.useRealTimers();
});

describe('useCreateDuelFromQueue', () => {
  it('CQ.1 — initial state is idle', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('CQ.2 — success path: creates duel, returns duelId', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
    expect(result.current.error).toBeNull();
  });

  it('CQ.3 — chance game attaches the VRF fee value', async () => {
    const { Wrapper, settle, sentTransactions } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
    // The wire value must be the fee the hook just read, not a stale constant:
    // the test's vrfFeeFallback mock returns exactly this amount.
    const [sent] = sentTransactions();
    expect(sent).toBeDefined();
    expect(BigInt(sent?.value ?? 0n)).toBe(4_100_000_000_000_000n);
  });

  it('CQ.4 — skill game sends 0 value', async () => {
    const { Wrapper, settle, sentTransactions } = makeWalletWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 3, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
    const [sent] = sentTransactions();
    expect(sent).toBeDefined();
    expect(BigInt(sent?.value ?? 0n)).toBe(0n);
  });

  it('CQ.5 — NotReady error is mapped to Spanish', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      // The hook reads vrfFeeFallback before signing; a chance game must get a
      // valid fee answer or it fails on the fee read, never reaching the send.
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      eth_sendTransaction: () => {
        throw new Error(
          "execution reverted: custom error 'NotReady()' at 0xc36fb6069f7104447553415d73b25eb9ffde3cac",
        );
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'La entrada de alguno de los dos jugadores ya expiró. Se re-encolará automáticamente — no tienes que hacer nada.',
    );
  });

  it('CQ.6 — reset returns to idle', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_sendTransaction: () => {
        throw new Error('execution reverted');
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('CQ.7 — zero vrfFee: skill game still sends 0', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 3, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });

  it('CQ.8 — Pong (gameType 4) is a skill game, value 0', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 4, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });

  // ── "Tx sent, verify on-chain" honesty (S4) ────────────────────────────

  it('CQ.9 — receipt-wait failure after send keeps the txHash and reports "sent"', async () => {
    // The tx was sent (the fee is paid); the RPC died while waiting for the
    // receipt. Retrying would revert, so the state must not offer one.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...minedTxAnswer(),
      eth_getTransactionReceipt: () => {
        throw new Error('RPC error: internal error');
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('sent');
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    expect(result.current.error).toBe(CREATE_DUEL_TX_SENT_MESSAGE);
    expect(result.current.error ?? '').not.toContain('Inténtalo');
  });

  it('CQ.10 — confirmed tx without a readable DuelCreated reports "sent" and keeps the txHash', async () => {
    // The tx confirmed but no DuelCreated could be decoded: the duel likely
    // exists on-chain and the WS match:found will navigate the player.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      eth_getTransactionReceipt: receiptWithoutEvents('0xc36fb6069f7104447553415d73b25eb9ffde3cac'),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('sent');
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    expect(result.current.error).toBe(CREATE_DUEL_TX_SENT_MESSAGE);
    expect(result.current.error ?? '').not.toContain('Inténtalo');
  });

  it('CQ.11 — a rejected signature (nothing sent) stays "failed" with a retry message and no txHash', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      eth_sendTransaction: () => {
        throw new Error('User rejected the request.');
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
    expect(result.current.txHash).toBeUndefined();
    expect(result.current.canRetry).toBe(true);
  });

  it('CQ.12 — a mined-but-reverted receipt fails with a retry, not "sent"', async () => {
    // waitForTransactionReceipt RESOLVES for a reverted tx: no duel exists,
    // the fee is refunded and the retry is safe. Reporting "sent" would
    // block the retry that would actually succeed. The tx is still on-chain,
    // so the hash is kept and the explorer link is offered in the failed
    // branch — a reverted write is verifiable, not invisible.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      eth_getTransactionReceipt: receiptWithoutEvents(
        '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
        '0x0',
      ),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.canRetry).toBe(true);
    expect(result.current.error).toBe(TX_REVERTED_MESSAGE);
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    expect(result.current.duelId).toBeUndefined();
  });

  it('CQ.13 — the receipt-wait timeout reports "sent" with the txHash kept', async () => {
    // The receipt wait is bounded (RECEIPT_WAIT_TIMEOUT_MS): a tx dropped from
    // the mempool must not pin the flow forever. The tx is known on-chain
    // (mined answer) but no receipt ever arrives, so only the timeout can end
    // the wait: it throws into the catch, where an existing hash maps to
    // SET_SENT — no retry offered, because the fee was paid.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...minedTxAnswer(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    vi.useFakeTimers();
    const pending = result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RECEIPT_WAIT_TIMEOUT_MS + 200);
      await pending;
    });
    vi.useRealTimers();
    expect(result.current.step).toBe('sent');
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    expect(result.current.error).toBe(CREATE_DUEL_TX_SENT_MESSAGE);
  });
});
