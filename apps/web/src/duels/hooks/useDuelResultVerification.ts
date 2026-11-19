'use client';

import { fetchContractEventsChunks } from '@cryptoduels/shared/lib/rpc-log-range';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { isAddressEqual } from 'viem';
import { usePublicClient, useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { type DuelResolvedLog, extractAndVerifyDuelLog } from '@/duels/lib/duel-log-verifier';
import {
  type DuelScanWindow,
  planScanRange,
  readDuelScanWindow,
} from '@/duels/lib/duel-scan-window';
import { OPTIMISTIC, PENDING, type VerificationState } from '@/duels/lib/duel-verification-state';
import { trackEvent } from '@/shared/lib/analytics';
import { logEvent } from '@/shared/lib/log-event';
import { queryKeys } from '@/shared/lib/query-keys';
import { notify } from '@/shared/lib/toast';
import { useWallet } from '@/wallet/context/WalletContext';
import {
  clearPersistedVerificationState,
  usePersistVerificationState,
  useRestoreVerificationState,
} from './useDuelVerificationPersistence';

/**
 * Discriminated state machine for `useDuelResultVerification`.
 *
 * Hoisting state + verifiedResult into a single union makes impossible
 * combinations unrepresentable: `'verified'` and `'mismatch'` ALWAYS carry
 * the chain-truth result; `'pending'` and `'optimistic'` never do. The
 * monotonic transitions (`pending → optimistic → verified|mismatch`) are
 * enforced by the terminal-ref guard below — once a terminal state is
 * reached, late `onLogs` replays cannot downgrade it.
 *
 * @security CRITICAL: terminal monotonicity prevents a `'mismatch'` →
 *   `'verified'` silent downgrade after a websocket reconnect or chain
 *   reorg replays a benign matching log.
 */
export type { VerificationState };

/**
 * Fallback only: how many recent blocks the polling fallback scans when the duel's
 * own resolvable window cannot be read from the chain. Not the normal path — a
 * guess here must stay wide, because narrowing it could hide the event that decides
 * a player's prize.
 */
const POLLING_LOOKBACK_BLOCKS = 2_000n;

/**
 * Cross-validate WS duel result against on-chain DuelResolved event.
 *
 * @security CRITICAL: The on-chain event is the source of truth for funds.
 * The WS message is used for immediate UI feedback (optimistic), but the
 * verified result from the chain is what determines the real outcome.
 *
 * State machine (monotonic — terminal states are absorbing):
 *   pending -> optimistic (WS result received) -> verified (chain confirms)
 *   pending -> optimistic (WS result received) -> mismatch (chain disagrees)
 *
 * The terminal guard uses a `useRef` so monotonicity survives even when
 * StrictMode double-invokes the callback.
 *
 * @param duelId - The active duel ID to watch. Pass undefined when no duel is active.
 * @param wsWinner - The winner address from the WS message (optimistic).
 */
export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  const [state, setState] = useState<VerificationState>(PENDING);
  // Connected account, used only to classify the verified result as win/loss
  // for product analytics. Never sent to analytics itself (privacy rule).
  const { address: accountAddress } = useWallet();
  // Terminal-state guard outside React render — prevents late `onLogs` from
  // regressing terminal state when StrictMode double-invokes the callback.
  const terminalRef = useRef(false);

  // Analytics dedupe ref: prevents firing `duel_resolved` more than once per
  // duelId, even when StrictMode double-invokes the callback or the polling
  // path races with the watch-event path.
  const firedResolvedRef = useRef(false);

  // Polling refs — guard setState after unmount, track active polling, attempts, and client
  const pollingRef = useRef(false);
  const pollingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pollingAttemptsRef = useRef(0);
  // Re-arm rounds since this duelId started polling (per-duel observability: each
  // `duel_polling_exhausted` log carries the round number, so repeats are a count).
  const rearmCountRef = useRef(0);
  const clientRef = useRef<ReturnType<typeof usePublicClient>>(undefined);
  // The duel's own resolvable window, read from the chain once per duel and cleared
  // when `duelId` changes — a window from another duel would bound this scan to the
  // wrong blocks.
  const scanWindowRef = useRef<DuelScanWindow | null>(null);
  // grv-04b: the safe-head read can reject persistently (RPC outage), in which
  // case the verified → finalized transition never fires. The failure must at
  // least be observable — one structured log per duel, no UI state change.
  const safeHeadErrorLoggedRef = useRef(false);

  // Reset state machine when `duelId` changes (R3-01 cross-model fix).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only `duelId` resets the machine
  useEffect(() => {
    terminalRef.current = false;
    firedResolvedRef.current = false;
    scanWindowRef.current = null;
    // A new duel id is a new subject, not a render-derived value: resetting here is
    // the only place the previous duel's state can be cleared. Re-arm rounds and
    // the safe-head failure flag are per-duel too — a failure logged for duel A
    // must not suppress the log for duel B.
    rearmCountRef.current = 0;
    safeHeadErrorLoggedRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset on duel change
    setState(PENDING);
  }, [duelId]);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS && !!duelId,
    onLogs: (logs) => {
      if (!duelId) return;
      if (terminalRef.current) return;

      // Skipped logs surface as a structured event (GGA Security Logging rule):
      // fund-adjacent skips (partial-decode, missing-args) must be observable, and
      // console output never leaves the browser.
      const outcome = extractAndVerifyDuelLog(
        logs as ReadonlyArray<DuelResolvedLog>,
        duelId,
        wsWinner,
        (event) => {
          logEvent('duel_result_skip', {
            reason: event.reason,
            duelId: duelId.toString(),
            // The log's own id — differs from the watched one on 'unrelated-duel',
            // which is the cross-duel leakage signal SkipEvent exists to carry.
            skippedLogDuelId: event.duelId.toString(),
            missing: event.missing?.join(','),
          });
        },
      );

      if (!outcome) return;

      // Mark terminal BEFORE setState to make StrictMode-double-invoke a no-op
      // on the second pass (terminalRef.current is already true).
      terminalRef.current = true;

      if (outcome.state === 'mismatch') {
        setState({ kind: 'mismatch', verifiedResult: outcome.verifiedResult });
      } else {
        setState({
          kind: 'verified',
          verifiedResult: outcome.verifiedResult,
          blockNumber: outcome.verifiedResult.blockNumber,
        });
      }
    },
  });

  // ── grv-06: publicClient ref for polling (avoids hook-in-callback) ────────
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  useEffect(() => {
    clientRef.current = publicClient;
  }, [publicClient]);

  // ── grv-04: blockTag safe for finality (post-L2: ~12s confirmation) ──────
  // viem's getBlockNumber is latest-only (it silently ignores blockTag), so the
  // safe head is read with getBlock({ blockTag: 'safe' }) — the ~12s post-L2
  // confirmation the finalized transition is named after.
  const { data: safeBlock, error: safeHeadError } = useQuery({
    queryKey: queryKeys.chain.safeBlock(CHAIN_ID),
    queryFn: () => publicClient?.getBlock({ blockTag: 'safe' }).then((block) => block.number),
    refetchInterval: 2_000,
    enabled: !!VAULT_ADDRESS && !!duelId,
  });

  useEffect(() => {
    if (!safeHeadError || safeHeadErrorLoggedRef.current) return;
    safeHeadErrorLoggedRef.current = true;
    logEvent('safe_head_error', {
      duelId: duelId ? duelId.toString() : undefined,
    });
  }, [safeHeadError, duelId]);

  // Analytics: fire `duel_resolved` exactly once when the chain-verified
  // result lands (watch path or polling path). Fired on `verified`, NOT on
  // `finalized`: `verified` already means an on-chain DuelResolved log was
  // decoded and cross-checked, and a player who leaves before the safe block
  // passes would otherwise never be counted. `outcome` compares the chain
  // winner with the connected account locally; no address is ever tracked.
  useEffect(() => {
    if (state.kind !== 'verified' || firedResolvedRef.current) return;
    firedResolvedRef.current = true;
    const outcome = accountAddress
      ? isAddressEqual(state.verifiedResult.winner, accountAddress)
        ? 'win'
        : 'loss'
      : undefined;
    trackEvent('duel_resolved', {
      gameType: state.verifiedResult.gameType,
      ...(outcome !== undefined && { outcome }),
    });
  }, [state, accountAddress]);

  // Transition verified → finalized when safeBlock passes event blockNumber
  useEffect(() => {
    if (state.kind !== 'verified' || !safeBlock) return;
    if (state.blockNumber > 0n && state.blockNumber <= safeBlock) {
      // `safeBlock` comes from the chain, so the transition can only happen inside
      // an effect; deriving it during render would need a value only the RPC has.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- chain-driven transition
      setState({ kind: 'finalized', verifiedResult: state.verifiedResult });
      // Cleanup sessionStorage on finalized
      if (duelId) clearPersistedVerificationState(duelId);
    }
  }, [safeBlock, state, duelId]);

  // ── grv-06: polling fallback ────────────────────────────────────────────
  // When optimistic and no terminal event arrives, poll on-chain for DuelResolved
  // via viem getContractEvents. Max 10 attempts at 4s intervals, starting ~3s
  // after optimistic; on exhaustion the fallback re-arms every 30 s until the
  // duel reaches a terminal state (perpetual — it is the only path that can
  // still settle the duel if the WS/watch path missed the log).
  // Monotonic: never downgrades from verified|mismatch.
  // Ref-based guard prevents setState after unmount/terminal.
  useEffect(() => {
    // If no longer optimistic, stop all polling
    if (state.kind !== 'optimistic' || !duelId) {
      pollingRef.current = false;
      pollingAttemptsRef.current = 0;
      if (pollingTimerRef.current) {
        clearTimeout(pollingTimerRef.current);
        pollingTimerRef.current = undefined;
      }
      return;
    }

    // Already polling — nothing to start
    if (pollingRef.current) return;

    // Start polling
    pollingRef.current = true;
    pollingAttemptsRef.current = 0;
    // `duelId` is narrowed past the guard above, but that narrowing does not
    // persist into the `giveUp` function declaration — capture it.
    const activeDuelId = duelId;

    // Start after ~3s to give useWatchContractEvent time to fire
    const initialDelay = setTimeout(() => {
      // M5: the attempt cap is exhausted. Log the exhaustion with the re-arm
      // round number (repeats are countable in monitoring, not noise) and
      // re-arm the SAME timer every 30 s until the duel settles.
      function giveUp() {
        pollingRef.current = false;
        if (terminalRef.current) return;
        rearmCountRef.current += 1;
        logEvent('duel_polling_exhausted', {
          duelId: activeDuelId.toString(),
          rearm: rearmCountRef.current,
        });
        pollingRef.current = true;
        pollingAttemptsRef.current = 0;
        pollingTimerRef.current = setTimeout(poll, 30_000);
      }

      const poll = () => {
        // Guard: not polling anymore or max attempts reached
        if (!pollingRef.current || pollingAttemptsRef.current >= 10) {
          return;
        }

        pollingAttemptsRef.current++;
        const client = clientRef.current;

        if (!client) {
          // RPC unavailable — keep trying
          pollingTimerRef.current = setTimeout(poll, 4_000);
          return;
        }

        void (async () => {
          const head = await client.getBlockNumber();

          // Scan the duel's own lifetime, and re-scan it next poll: a resolution that
          // arrives later must still be inside the range we look at. When the chain
          // cannot tell us that window, keep a wide open-ended lookback — a narrower
          // guess could hide the player's result, and that is worse than spending the
          // extra blocks.
          if (scanWindowRef.current === null) {
            scanWindowRef.current = (await readDuelScanWindow(client, duelId)) ?? {
              start: head > POLLING_LOOKBACK_BLOCKS ? head - POLLING_LOOKBACK_BLOCKS : 0n,
              end: null,
            };
          }
          const range = planScanRange({
            head,
            window: scanWindowRef.current,
            // The open-ended window is the degraded path: scan all of it rather than
            // the bounded slice, because nothing here says where inside it the event
            // sits. Cost goes back to what it was before the bound; correctness of
            // coverage is worth more than the requests in that case.
            ...(scanWindowRef.current.end === null
              ? { maxBlocks: POLLING_LOOKBACK_BLOCKS + 1n }
              : {}),
          });

          if (range === null) {
            // Nothing to read yet — the duel's creation block is ahead of the head we
            // were given. Retry on the next tick rather than declaring the scan done.
            if (pollingRef.current && pollingAttemptsRef.current < 10) {
              pollingTimerRef.current = setTimeout(poll, 4_000);
            } else {
              giveUp();
            }
            return;
          }

          let outcomes: unknown[];
          try {
            outcomes = await fetchContractEventsChunks(
              client,
              {
                address: VAULT_ADDRESS,
                abi: vaultAbi,
                eventName: 'DuelResolved',
                args: { duelId },
              },
              range.from,
              range.to,
            );
          } catch {
            if (!pollingRef.current) return;
            pollingTimerRef.current = setTimeout(poll, 4_000);
            return;
          }

          // L1: the terminal guard applies to this path too — a watch event that
          // landed mid-poll must not be downgraded by the stale chunk's decode.
          if (terminalRef.current) return;
          if (!pollingRef.current) return;

          for (const log of outcomes) {
            const outcome = extractAndVerifyDuelLog([log as DuelResolvedLog], duelId, wsWinner);

            if (outcome) {
              pollingRef.current = false;

              if (outcome.state === 'mismatch') {
                setState({
                  kind: 'mismatch',
                  verifiedResult: outcome.verifiedResult,
                });
              } else {
                setState({
                  kind: 'verified',
                  verifiedResult: outcome.verifiedResult,
                  blockNumber: outcome.verifiedResult.blockNumber,
                });
              }
              return;
            }
          }

          // No match yet — schedule next poll (4s interval)
          if (pollingRef.current && pollingAttemptsRef.current < 10) {
            pollingTimerRef.current = setTimeout(poll, 4_000);
          } else {
            giveUp();
          }
        })();
      };

      poll();
    }, 3_000);

    // Cleanup: abort polling on unmount or dependency change
    return () => {
      pollingRef.current = false;
      pollingAttemptsRef.current = 0;
      clearTimeout(initialDelay);
      if (pollingTimerRef.current) {
        clearTimeout(pollingTimerRef.current);
        pollingTimerRef.current = undefined;
      }
    };
  }, [duelId, state, wsWinner]);

  // ── grv-06: mismatch alert (once per session per duelId) ─────────────────
  useEffect(() => {
    if (state.kind !== 'mismatch' || !duelId) return;

    const key = `mismatch-alerted:${duelId}`;
    if (sessionStorage.getItem(key)) return; // already fired this session

    sessionStorage.setItem(key, 'true');

    const winner = state.kind === 'mismatch' ? state.verifiedResult.winner : undefined;

    // Privacy: analytics is a third-party processor and a wallet address is
    // personal data, so this event carries only the duel id. The two addresses
    // used to be sent here; they add nothing the event does not already say, and
    // the identities belong in our own logs, not in a third party's.
    trackEvent('duel_mismatch', { duelId: duelId.toString() });

    notify('Resultado no coincide', {
      description: `El resultado en la blockchain (ganador: ${winner?.slice(0, 10)}…) no coincide con la predicción del servidor. Se muestra el resultado confirmado en la blockchain.`,
      type: 'error',
    });
  }, [state, duelId]);

  // ── grv-03: sessionStorage persistence ──────────────────────────────────
  // The persistence concern lives in its own module; see its header for the
  // security reasoning about what is (and is not) stored.
  usePersistVerificationState({ duelId, state, wsWinner });
  useRestoreVerificationState(duelId, setState);

  return {
    state,
    /**
     * Set state to optimistic when WS result arrives before chain event.
     * Monotonic: only effective from `pending` — terminal states are absorbing.
     * Functional update is safe here because there are NO side effects inside.
     */
    markOptimistic: () => setState((prev) => (prev.kind === 'pending' ? OPTIMISTIC : prev)),
  };
}
