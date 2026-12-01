/**
 * useQueueWrite (shared queue-write machine) — a mined-but-reverted receipt
 * must report a retryable failure, never a silent reset: a reverted
 * enterQueue left the player out of the queue, and the mapped error hint
 * ("No tienes saldo suficiente") must not be swallowed.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { HARNESS_TX_HASH, queueEntryOfAnswer } from '@/test/wagmi-harness';
import { makeWalletWrapper } from '@/test/wallet-context';
import { QUEUE_TX_SENT_MESSAGE, TX_REVERTED_MESSAGE } from './errors';
import {
  ENTRY_CONFIRMED_AT_KEY,
  entryConfirmedRecently,
  entryGraceRemainingMs,
  type QueueWriteOutcome,
  useQueueWrite,
} from './use-queue-write';
import { useEnterQueue } from './useEnterQueue';
import { useQueueEntry } from './useQueueEntry';

const VAULT = '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`;

/** queueEntryOf(address) selector — the entry read useQueueEntry owns. */
const QUEUE_ENTRY_OF_SELECTOR = '0xb985f012';

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('useQueueWrite — receipt status gate', () => {
  it('UQW.1 — a reverted enterQueue receipt fails with a retry, not a silent reset', async () => {
    // waitForTransactionReceipt RESOLVES for a reverted tx: without the
    // status check the flow hits RESET (success state) and the mapped error
    // hint is never shown.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x0'),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(TX_REVERTED_MESSAGE);
    expect(result.current.canRetry).toBe(true);
    // A reverted tx is on-chain: the hash is kept so the failed branch can
    // offer the explorer link to verify the revert.
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
  });

  it('UQW.6 — a concurrent second enter resolves "failed" and mutates nothing (R2 pin)', async () => {
    // The in-flight guard is part of the outcome contract now: the caller
    // gates navigation on it, so a concurrent write must resolve 'failed'
    // (no usable write landed) WITHOUT dispatching state — the first write
    // still owns the machine and still resolves 'confirmed'. A phantom
    // navigation or a stuck CTA is the regression class here.
    let releaseSend: (hash: `0x${string}`) => void = () => {};
    const sendGate = new Promise<`0x${string}`>((resolve) => {
      releaseSend = resolve;
    });
    const { Wrapper, settle } = makeWalletWrapper({
      eth_sendTransaction: () => sendGate,
      // Receipt answers so the released first write CONFIRMS (RESET +
      // scheduleEntryInvalidation) instead of timing out into 'sent'.
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x1'),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    let firstOutcome: QueueWriteOutcome | undefined;
    let secondOutcome: QueueWriteOutcome | undefined;
    await act(async () => {
      void result.current.enter(0, 1).then((o) => {
        firstOutcome = o;
      });
      // The second call starts while the first is gated in flight.
      secondOutcome = await result.current.enter(0, 1);
    });
    expect(secondOutcome).toBe('failed');
    // The machine state still belongs to the FIRST write (its dispatch
    // landed first; the guard returned before any dispatch of its own).
    expect(['signing', 'pending']).toContain(result.current.step);
    // Release the first write: it resolves 'confirmed' and navigates.
    await act(async () => {
      releaseSend(HARNESS_TX_HASH);
    });
    await waitFor(() => {
      expect(firstOutcome).toBe('confirmed');
    });
  });

  it("UQW.2 — a retry does not carry a reverted attempt's hash into a pre-send failure", async () => {
    // Attempt 1: mined-but-reverted receipt → failed, hash kept (UQW.1).
    // Attempt 2: rejected signature (pre-send). The signing step must clear
    // attempt 1's hash, otherwise a pre-send failure's explorer link would
    // point at attempt 1's reverted tx.
    let sends = 0;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x0'),
      eth_sendTransaction: () => {
        sends += 1;
        if (sends === 2) throw new Error('User rejected the request.');
        return HARNESS_TX_HASH;
      },
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
    expect(result.current.txHash).toBeUndefined();
  });
});

/**
 * R1a (PR #1768 residual, R4-K): a CONFIRMED queue write changes queueEntryOf
 * on-chain, but useQueueEntry only watches QueueEntered/QueueLeft — a renew
 * (QueueRenewed) would leave the entry read glued to the stale snapshot
 * (frozen countdown, stale `active`). The write machine is the one place that
 * knows the receipt confirmed, so the post-write invalidation of the
 * queueEntryOf read lands there, delayed past the Ronin RPC read cache
 * (useDepositFlow pattern).
 */
describe('useQueueWrite — outcome mapping (the navigation gate contract)', () => {
  it('UQW.3 — confirmed: a success receipt resolves execute() with "confirmed"', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x1'),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    let outcome: QueueWriteOutcome | undefined;
    await act(async () => {
      outcome = await result.current.enter(0, 1);
    });
    expect(outcome).toBe('confirmed');
    expect(result.current.step).toBe('idle');
  });

  it('UQW.7 — a confirmed enterQueue stamps the S5 grace window; a failed one does not', async () => {
    // The /matchmaking S5 predicate trusts this stamp over a lagging zero
    // read (bounce-leave-rejoin fix, 2026-12-01). The stamp must come from a
    // CONFIRMED receipt only: a rejected signature leaves no stamp, or a
    // player who never paid would ride the grace window into the queue UI.
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
    // 1) A pre-send rejection: no stamp.
    const rejected = makeWalletWrapper({
      eth_sendTransaction: () => {
        throw new Error('User rejected the request.');
      },
    });
    const rejectedHook = renderHook(() => useEnterQueue(), { wrapper: rejected.Wrapper });
    await rejected.settle();
    await act(async () => {
      await rejectedHook.result.current.enter(0, 1);
    });
    expect(rejectedHook.result.current.step).toBe('failed');
    expect(entryConfirmedRecently()).toBe(false);

    // 2) A confirmed receipt: the stamp exists and is inside the window.
    const confirmed = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x1'),
    });
    const confirmedHook = renderHook(() => useEnterQueue(), { wrapper: confirmed.Wrapper });
    await confirmed.settle();
    let outcome: QueueWriteOutcome | undefined;
    await act(async () => {
      outcome = await confirmedHook.result.current.enter(0, 1);
    });
    expect(outcome).toBe('confirmed');
    expect(entryConfirmedRecently()).toBe(true);
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
  });

  it('UQW.8 — enterQueue-only stamping: a confirmed renewEntry/leaveQueue receipt leaves NO stamp', async () => {
    // The stamp says "a fresh entry exists"; a renew/leave receipt says nothing
    // about entering. Dropping the fnName check (a plausible simplification)
    // would let a leave receipt buy a 30s grace that masks a real S5 absence.
    // Pin through the generic useQueueWrite machine with each other fn name.
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
    for (const fnName of ['renewEntry', 'leaveQueue'] as const) {
      const { Wrapper, settle } = makeWalletWrapper({
        eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x1'),
      });
      const { result, unmount } = renderHook(() => useQueueWrite(fnName), { wrapper: Wrapper });
      await settle();
      let outcome: QueueWriteOutcome | undefined;
      await act(async () => {
        outcome = await result.current.execute();
      });
      expect(outcome).toBe('confirmed');
      expect(entryConfirmedRecently()).toBe(false);
      unmount(); // R2-L5: no provider trees coexisting across iterations
    }
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
  });

  it('UQW.9 — entryConfirmedRecently boundary classes: window edge, future stamp, malformed value', async () => {
    // The 30s window is the whole boundary between keeping and evicting the
    // player (T7): pin its edges, the clock-skew guard, and the malformed-
    // storage class. now is injectable exactly for this.
    const now = 1_000_000_000_000;
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now - 29_999));
    expect(entryConfirmedRecently(now)).toBe(true); // just inside
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now - 30_000));
    expect(entryConfirmedRecently(now)).toBe(false); // at the edge
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now - 30_001));
    expect(entryConfirmedRecently(now)).toBe(false); // just outside
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now + 5_000));
    expect(entryConfirmedRecently(now)).toBe(false); // future/skew → closed
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, 'not-a-number');
    expect(entryConfirmedRecently(now)).toBe(false); // malformed → closed
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
  });

  it('UQW.10 — entryGraceRemainingMs mirrors entryConfirmedRecently on every boundary class (skew symmetry)', async () => {
    // R2-M3: the recovery scheduler and the bounce gate read the same stamp;
    // they must agree or the recovery arms on windows the gate considers
    // closed. Both share readStampMs (single skew guard).
    const now = 1_000_000_000_000;
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now - 29_999));
    expect(entryGraceRemainingMs(now)).toBe(1); // just inside
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now - 30_000));
    expect(entryGraceRemainingMs(now)).toBe(0); // at the edge
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now + 5_000));
    expect(entryGraceRemainingMs(now)).toBe(0); // future/skew → no recovery armed (symmetric)
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, 'not-a-number');
    expect(entryGraceRemainingMs(now)).toBe(0); // malformed
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
    expect(entryGraceRemainingMs(now)).toBe(0); // absent
  });

  it('UQW.4 — failed: a pre-send rejection resolves execute() with "failed"', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_sendTransaction: () => {
        throw new Error('User rejected the request.');
      },
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    let outcome: QueueWriteOutcome | undefined;
    await act(async () => {
      outcome = await result.current.enter(0, 1);
    });
    expect(outcome).toBe('failed');
    expect(result.current.step).toBe('failed');
  });

  it('UQW.5 — sent: a post-send receipt failure resolves execute() with "sent" (no retry)', async () => {
    // The tx left the wallet (a hash exists), but the receipt could not be
    // verified: viem's receipt wait keeps retrying the stalled RPC until its
    // 120s bound, which lands in 'sent' (not 'failed'). Fake the clock to
    // advance past the bound instead of sleeping it out.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_sendTransaction: () => HARNESS_TX_HASH,
      eth_getTransactionReceipt: () => {
        // A stalled RPC: the receipt wait times out via its 120s bound.
        throw new Error('rpc stall');
      },
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    // Fake only the receipt wait's clock so the 120s bound is crossed without
    // a 120s sleep; settle already completed on real timers. viem retries the
    // stalled receipt poll until the bound, so we advance the clock (async, so
    // the real fetch promises between polls can settle) past it.
    vi.useFakeTimers();
    let outcome: QueueWriteOutcome | undefined;
    const running = result.current.enter(0, 1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(130_000);
    });
    await act(async () => {
      outcome = await running;
    });
    vi.useRealTimers();
    expect(outcome).toBe('sent');
    expect(result.current.step).toBe('sent');
    expect(result.current.error).toBe(QUEUE_TX_SENT_MESSAGE);
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
  });
});

describe('useQueueWrite — post-write invalidation of the entry read', () => {
  it('RQ.1 — a confirmed renew re-reads queueEntryOf: the renewed expiry reaches the entry read', async () => {
    // Production edit under test: the delayed invalidateQueries of the
    // queueEntryOf read in the success branch of use-queue-write.ts. Without
    // it nothing refetches (staleTime 5s, no QueueRenewed watch) and the
    // parsed entry keeps the pre-renewal expiresAt.
    const now = BigInt(Math.floor(Date.now() / 1000));
    const staleExpiresAt = now + 120n;
    const renewedExpiresAt = now + 420n;
    let sent = false;
    let reads = 0;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: (p: unknown) => {
        const tx = (p as [{ data?: string }])[0];
        if (tx?.data?.slice(0, 10) !== QUEUE_ENTRY_OF_SELECTOR) return '0x';
        reads += 1;
        return queueEntryOfAnswer(1_000_000n, sent ? renewedExpiresAt : staleExpiresAt, 1, 0);
      },
      eth_sendTransaction: () => {
        sent = true;
        return HARNESS_TX_HASH;
      },
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x1'),
    });
    const { result } = renderHook(
      () => ({ write: useQueueWrite('renewEntry'), entry: useQueueEntry() }),
      { wrapper: Wrapper },
    );
    await settle();
    // Precondition: the read sees the pre-renewal snapshot (the cache it must
    // NOT stick to after the write confirms).
    await waitFor(
      () => {
        expect(result.current.entry.entry!.expiresAt).toBe(staleExpiresAt);
      },
      { timeout: 5000 },
    );
    await act(async () => {
      await result.current.write.execute();
    });
    // Success path taken: the receipt confirmed and the machine reset.
    expect(result.current.write.state.step).toBe('idle');
    await waitFor(
      () => {
        expect(result.current.entry.entry!.expiresAt).toBe(renewedExpiresAt);
      },
      { timeout: 8000 },
    );
    expect(reads).toBeGreaterThan(1);
  });
});
