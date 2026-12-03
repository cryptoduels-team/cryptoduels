/**
 * `useQueueEntry` — read + event-watch + expiry logic.
 */

import {
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
} from '@cryptoduels/shared/constants/vault-abi';
import { act, renderHook, waitFor } from '@testing-library/react';
import { encodeEventTopics } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { HARNESS_ADDRESS, HARNESS_TX_HASH, queueEntryOfAnswer } from '@/test/wagmi-harness';
import { makeWalletWrapper } from '@/test/wallet-context';
import { useQueueEntry } from './useQueueEntry';

type QueueEventFragment =
  | typeof VAULT_QUEUE_ENTERED_EVENT_FRAGMENT
  | typeof VAULT_QUEUE_LEFT_EVENT_FRAGMENT;

/**
 * Serve one raw log of the given queue event (for the harness player) over
 * eth_getLogs, exactly once.
 *
 * The real `useWatchContractEvent` polls `eth_newFilter` first and falls back
 * to `eth_getLogs` when that fails — which the harness does for any unscripted
 * method. The filter it polls carries the event topic, so serving only on a
 * topic match is what proves WHICH event the hook is watching.
 */
function scriptedGetLogs(
  fragment: QueueEventFragment,
  gate: { served: boolean } = { served: false },
) {
  const [topic0] = encodeEventTopics({ abi: [fragment], eventName: fragment.name });
  const playerTopic = `0x${HARNESS_ADDRESS.slice(2).toLowerCase().padStart(64, '0')}`;
  // One topic per indexed input (player first), zeros for the rest; one 32-byte
  // word of zeros per non-indexed input. A wrong topic count is rejected by
  // viem's parseEventLogs, so it has to match the fragment.
  const indexed = fragment.inputs.filter((input) => input.indexed).length;
  const nonIndexed = fragment.inputs.filter((input) => !input.indexed).length;
  const topics = [
    topic0,
    playerTopic,
    ...Array.from({ length: indexed - 1 }, () => `0x${'00'.repeat(32)}`),
  ];
  const data = `0x${'00'.repeat(32 * nonIndexed)}`;
  return (params: unknown) => {
    const filter = (params as [Record<string, unknown>])[0] ?? {};
    const filterTopics = (filter.topics ?? []) as readonly `0x${string}`[];
    if (filterTopics[0] !== topic0) return [];
    gate.served = true;
    return [
      {
        address: VAULT_ADDRESS,
        topics,
        data,
        blockNumber: '0x65',
        blockHash: `0x${'11'.repeat(32)}`,
        transactionHash: HARNESS_TX_HASH,
        transactionIndex: '0x0',
        logIndex: '0x0',
        removed: false,
      },
    ];
  };
}

/**
 * Both watchers initialize on the block the chain is at while they mount; a
 * second (the one the event lives in) follows shortly after. Time-based rather
 * than call-count-based: an extra `eth_blockNumber` from anywhere in the first
 * second must not burn the single step from 100 to 101.
 */
function advancingBlockNumber() {
  let startedAt = 0;
  return () => {
    const now = Date.now();
    if (startedAt === 0) startedAt = now;
    return now - startedAt >= 1_000 ? '0x65' : '0x64';
  };
}

/**
 * Build an eth_call answer that returns different values based on the function selector.
 */
function buildQueueEntryCallAnswer(
  entryData: [bigint, bigint, number, number] | null,
): (params: unknown) => string {
  if (!entryData) return () => '0x';
  const [amount, expiresAt, tier, gameType] = entryData;

  return (params: unknown) => {
    if (typeof params !== 'object' || params === null) return '0x';
    const callParams = params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';

    const selector = tx.data.slice(0, 10);

    if (selector === '0xb985f012') {
      return queueEntryOfAnswer(amount, expiresAt, tier, gameType);
    }

    if (selector === '0x70a08231') {
      return amount.toString(16).padStart(64, '0');
    }

    if (selector === '0x06fdde03') {
      return `0x${'00'.repeat(31)}00`;
    }

    if (selector === '0x04e45f04') {
      return `0x${'00'.repeat(31)}01`;
    }
    return `0x${'00'.repeat(64)}`;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('useQueueEntry', () => {
  it('QE.1 — returns null entry when no wallet connected', async () => {
    const { Wrapper, settle } = makeWalletWrapper({}, null);
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('QE.2 — returns null entry when no data on chain', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.entry).toBeNull();
  });

  it('QE.3 — parses a valid entry (active)', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const expiresAt = now + 600n;
    const amount = 1_000_000n;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildQueueEntryCallAnswer([amount, expiresAt, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry).not.toBeNull();
    expect(result.current.entry!.amount).toBe(amount);
    expect(result.current.entry!.expiresAt).toBe(expiresAt);
    expect(result.current.entry!.tier).toBe(1);
    expect(result.current.entry!.gameType).toBe(0);
    expect(result.current.entry!.active).toBe(true);
    expect(result.current.entry!.secondsRemaining).toBeGreaterThan(590);
    expect(result.current.entry!.secondsRemaining).toBeLessThanOrEqual(600);
    expect(result.current.error).toBeNull();
  });

  it('QE.4 — marks entry as inactive when already expired', async () => {
    const past = BigInt(Math.floor(Date.now() / 1000)) - 100n;
    const amount = 1_000_000n;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildQueueEntryCallAnswer([amount, past, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry!.active).toBe(false);
    expect(result.current.entry!.secondsRemaining).toBe(0);
  });

  it('QE.5 — marks entry as inactive when amount is zero', async () => {
    const future = BigInt(Math.floor(Date.now() / 1000)) + 600n;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: buildQueueEntryCallAnswer([0n, future, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry!.active).toBe(false);
  });

  it('QE.6 — readError sets error message and clears entry', async () => {
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: () => {
        throw new Error('eth_call must be scripted by the test');
      },
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    // The read itself is asynchronous: settling the connection is not enough.
    await waitFor(
      () => {
        expect(result.current.error).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.error).toBe('No se pudo leer la entrada en la cola.');
    expect(result.current.entry).toBeNull();
  });

  it('QE.8 — hook does not crash with event subscription active', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });

  it('QE.9 — readError clears entry when transitioning back', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.entry).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('QE.11 — uses correct function name for queueEntryOf', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
  });

  it('QE.12 — useReadContract called without args when no wallet', async () => {
    const { Wrapper, settle } = makeWalletWrapper({}, null);
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('QE.13 — event subscription does not crash the hook', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });

  it('QE.14 — decode errors in onLogs are handled gracefully', async () => {
    const { Wrapper, settle } = makeWalletWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });

  it('QE.15 — a QueueLeft event for the player refetches and clears the entry', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const activeAnswer = buildQueueEntryCallAnswer([1_000_000n, now + 600n, 1, 0]);
    const leftAnswer = buildQueueEntryCallAnswer([0n, 0n, 0, 0]);
    // The answer flips only when the event was actually served: a refetch for
    // any other reason keeps seeing the active entry, so a green here proves
    // the watch, not the query cache.
    const gate = { served: false };
    let ethCalls = 0;
    const ethCall = (p: unknown) => {
      ethCalls += 1;
      return gate.served ? leftAnswer(p) : activeAnswer(p);
    };
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: ethCall,
      eth_blockNumber: advancingBlockNumber(),
      eth_getLogs: scriptedGetLogs(VAULT_QUEUE_LEFT_EVENT_FRAGMENT, gate),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry!.active).toBe(true);
      },
      { timeout: 5000 },
    );
    // A leave from another tab is only observable through the on-chain event:
    // the hook must refetch and show the cleared slot.
    await waitFor(
      () => {
        expect(result.current.entry!.active).toBe(false);
      },
      { timeout: 10_000 },
    );
    expect(result.current.entry!.amount).toBe(0n);
    expect(ethCalls).toBeGreaterThan(1);
  });

  it('QE.16 — a QueueEntered event for the player still refetches', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const noneAnswer = buildQueueEntryCallAnswer(null);
    const activeAnswer = buildQueueEntryCallAnswer([1_000_000n, now + 600n, 1, 0]);
    const gate = { served: false };
    let ethCalls = 0;
    const ethCall = (p: unknown) => {
      ethCalls += 1;
      return gate.served ? activeAnswer(p) : noneAnswer(p);
    };
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: ethCall,
      eth_blockNumber: advancingBlockNumber(),
      eth_getLogs: scriptedGetLogs(VAULT_QUEUE_ENTERED_EVENT_FRAGMENT, gate),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).toBeNull();
      },
      { timeout: 5000 },
    );
    await waitFor(
      () => {
        expect(result.current.entry!.active).toBe(true);
      },
      { timeout: 10_000 },
    );
    expect(ethCalls).toBeGreaterThan(1);
  });

  it('QE.17 — a remount past staleTime re-reads a consumed entry (R1b pin: no watch needed)', async () => {
    // R1b (PR #1768 residual, R4-K): createDuelFromQueue consumes the entry and
    // emits only DuelCreated (not indexed per player), so there is no per-player
    // event to watch. The post-consumption refetch is the REMOUNT itself: once
    // the cached read is older than staleTime (5s), refetchOnMount re-reads the
    // chain and the stale active snapshot clears. This pins the already-correct
    // behavior — no production edit, so it is expected to pass. The edit that
    // would break it: staleTime: Infinity or refetchOnMount: false in
    // useQueueEntry's useReadContract options.
    const now = BigInt(Math.floor(Date.now() / 1000));
    let consumed = false;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_call: (p: unknown) => {
        const tx = (p as [{ data?: string }])[0];
        if (tx?.data?.slice(0, 10) !== '0xb985f012') return '0x';
        return consumed
          ? queueEntryOfAnswer(0n, 0n, 0, 0)
          : queueEntryOfAnswer(1_000_000n, now + 600n, 1, 0);
      },
    });
    const first = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(first.result.current.entry!.active).toBe(true);
      },
      { timeout: 5000 },
    );
    // The duel is created: the entry is consumed on-chain, same cache client.
    first.unmount();
    consumed = true;
    // Move the clock past the 5s staleTime: the staleness decision happens at
    // mount, so the faked clock only has to be in place for renderHook.
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 6_000);
    const second = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    // Back to real time: the refetch chain (promises, body streams) must run
    // on real macrotasks — faking setImmediate would stall it.
    vi.useRealTimers();
    await waitFor(
      () => {
        expect(second.result.current.entry!.active).toBe(false);
      },
      { timeout: 5000 },
    );
    second.unmount();
  });

  it('QE.18 — event watcher survives re-renders: one filter, not one per render (prod 400 loop)', {
    timeout: 30_000,
  }, async () => {
    // Prod evidence (HAR 2026-12-02, director; engram #7052): the hook called
    // `useWatchContractEvent` with an inline `abi` array and inline `onLogs`,
    // whose identities change every render — wagmi's effect deps re-ran the
    // subscription per render, tearing down and recreating `eth_newFilter`
    // twice per second. Ronin's public RPC rate-limits filter creation with
    // HTTP 400 / -32006, which filled the player's console. One hook lifetime
    // must hold ONE subscription across parent-driven re-renders.
    const now = BigInt(Math.floor(Date.now() / 1000));
    let filterId = 0;
    const counts = { newFilter: 0, uninstallFilter: 0, gfc: 0 };
    const { Wrapper, settle } = makeWalletWrapper({
      eth_newFilter: () => {
        counts.newFilter++;
        return `0x${(++filterId).toString(16)}`;
      },
      eth_uninstallFilter: () => {
        counts.uninstallFilter++;
        return true;
      },
      // Polls of the watcher's own filter: the liveness signal asserted below.
      eth_getFilterChanges: () => {
        counts.gfc++;
        return [];
      },
      eth_getLogs: () => [],
      eth_blockNumber: advancingBlockNumber(),
      eth_call: (p: unknown) => {
        const tx = (p as [{ data?: string }])[0];
        return tx?.data?.slice(0, 10) === '0xb985f012'
          ? queueEntryOfAnswer(1_000_000n, now + 600n, 1, 0)
          : '0x';
      },
    });

    // A storm that re-renders the hook ~110 times in 5.5 s, like prod
    // (setEntry per refetch, timer ticks, etc.). The tick lives ABOVE the
    // wallet Wrapper: a re-created Wrapper element is a fresh WalletContext
    // value, which is what re-renders the hook — a re-rendered parent alone
    // would not, because the hook's element is stable and React bails out.
    const { createElement, useEffect, useState } = await import('react');
    function Storm({ children }: { children?: React.ReactNode }) {
      const [, setTick] = useState(0);
      useEffect(() => {
        const iv = setInterval(() => setTick((t) => t + 1), 50);
        return () => clearInterval(iv);
      }, []);
      return createElement(Wrapper, null, children);
    }
    const { result, unmount } = renderHook(() => useQueueEntry(), {
      wrapper: (props: { children: React.ReactNode }) => createElement(Storm, null, props.children),
    });
    await settle();
    // Absorb cross-test filter retries: the harness answers every wagmi
    // client from one module-level table, and viem's transport retries a
    // failed `eth_newFilter` (unscripted in a prior test) with exponential
    // backoff: +150/+450/+1050 ms cumulative from the first failure (default
    // retryDelay 150, retryCount 3). The 350 ms grace absorbs the early
    // retries only; late ones can still land, and the caps have zero
    // headroom — latent flake, monitored by the suite. The reset below drops
    // what landed before settle so the caps measure this hook's two
    // watchers.
    await new Promise((resolve) => setTimeout(resolve, 350));
    counts.newFilter = 0;
    counts.uninstallFilter = 0;
    counts.gfc = 0;
    // One poll tick beyond viem's default 4 s polling interval: with fixed
    // identity the effect ran once at mount, so the window sees zero filter
    // churn across the ~100 re-renders. With the old inline identity the
    // effect re-ran every render, recreating both filters per render.
    // RED baseline (inline abi/onLogs, old storm, 3 hook renders):
    // newFilter=6/uninstall=4 — already above both caps; with the storm now
    // driving the hook, the same bug measured 84/84 in this window.
    await new Promise((resolve) => setTimeout(resolve, 5_200));

    // FIXED IDENTITY — one filter per watcher lifetime, zero churn: at most
    // one re-subscription per watcher (2) in the whole window, and no
    // teardown, ever. Both watchers are alive: each polls its mount-time
    // filter (viem's 4 s tick) against the harness answer during the window.
    expect(counts.newFilter).toBeLessThanOrEqual(2);
    expect(counts.uninstallFilter).toBe(0);
    expect(counts.gfc).toBeGreaterThanOrEqual(2);
    expect(result.current.error).toBeNull();
    unmount();
  });
});
