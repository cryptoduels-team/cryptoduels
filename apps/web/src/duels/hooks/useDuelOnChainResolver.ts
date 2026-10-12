'use client';

/**
 * On-chain duel resolution hook — verifies WS results and polls as fallback.
 * @security All result data comes from on-chain DuelResolved event.
 */

import { useEffect, useRef } from 'react';
import type { PublicClient } from 'viem';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { buildDuelResultFromEvent } from '@/duels/lib/build-duel-result';
import { classifyDuelStatus } from '@/duels/lib/duel-status';
import type {
  ResolveCallbackData,
  UseDuelOnChainResolverParams,
} from './useDuelOnChainResolver.types';

const RESOLVE_POLL_TIMEOUT_MS = 60_000;

export function useDuelOnChainResolver({
  duelId,
  phase,
  wsMatchPhase,
  wsDuelResult,
  publicClient,
  playerAddress,
  opponentAddress,
  gamePlugin,
  tierConfig,
  tierAmount,
  onResolved,
  onCancelled,
  onTimeout,
  wsForceCancelledDuelId,
}: UseDuelOnChainResolverParams): void {
  // Track whether we've already resolved (prevent double processing)
  const resolvedRef = useRef(false);

  // Stable ref for the resolve callback — avoids stale closures in async paths
  const callbackDataRef = useRef<ResolveCallbackData>({
    playerAddr: playerAddress,
    opponentAddr: opponentAddress,
    plugin: gamePlugin,
    tierCfg: tierConfig,
    tierAmount,
  });

  useEffect(() => {
    callbackDataRef.current = {
      playerAddr: playerAddress,
      opponentAddr: opponentAddress,
      plugin: gamePlugin,
      tierCfg: tierConfig,
      tierAmount,
    };
  }, [playerAddress, opponentAddress, gamePlugin, tierConfig, tierAmount]);

  // Stable ref for onResolved to avoid re-triggering effects
  const onResolvedRef = useRef(onResolved);
  useEffect(() => {
    onResolvedRef.current = onResolved;
  }, [onResolved]);

  // Stable ref for onCancelled — same rationale as onResolvedRef.
  const onCancelledRef = useRef(onCancelled);
  useEffect(() => {
    onCancelledRef.current = onCancelled;
  }, [onCancelled]);

  // Stable ref for onTimeout — same rationale as onResolvedRef.
  const onTimeoutRef = useRef(onTimeout);
  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  // Store publicClient in a ref so the effects below don't re-run when it
  // transitions from undefined -> defined during hydration. The ref is
  // updated inside `useEffect` so the assignment happens after commit
  // (Rules of React forbid ref mutation during render). Effects below also
  // run after commit, so they observe the latest value.
  const publicClientRef = useRef(publicClient);
  useEffect(() => {
    publicClientRef.current = publicClient;
  });

  // Resolver function defined ONCE on first render via the documented
  // "lazy ref initialization" pattern (the only place `ref.current` may be
  // written during render). The function body reads from already-stable
  // refs only — never from render-scope values — so it's correct under
  // React Compiler.
  const fetchAndResolveDuelRef = useRef<
    ((client: PublicClient, duelIdBn: bigint, fromBlock: bigint) => Promise<boolean>) | null
  >(null);
  // eslint-disable-next-line react-hooks/refs -- React-sanctioned lazy-init: ref written once when null; never influences render output
  if (fetchAndResolveDuelRef.current === null) {
    // eslint-disable-next-line react-hooks/refs -- React-sanctioned lazy-init: ref written once when null; never influences render output
    fetchAndResolveDuelRef.current = async (
      client: PublicClient,
      duelIdBn: bigint,
      fromBlock: bigint,
    ): Promise<boolean> => {
      if (resolvedRef.current) return false;

      const {
        playerAddr,
        opponentAddr,
        plugin,
        tierCfg,
        tierAmount: amount,
      } = callbackDataRef.current;

      // Defense-in-depth: callers gate on playerAddress/opponentAddress before
      // reaching here, but this guard avoids any reliance on call-site
      // discipline. Resolving with `null` for either side would silently lock
      // the user into a wrong or incoherent outcome.
      if (playerAddr === null || opponentAddr === null) return false;

      const logs = await client.getContractEvents({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        eventName: 'DuelResolved',
        args: { duelId: duelIdBn },
        fromBlock,
        toBlock: 'latest',
      });

      if (logs.length === 0) return false;

      const event = logs[0];

      // viem `getContractEvents` returns args with optional fields for indexed
      // params. If the decode fails partially (RPC weirdness, ABI drift), a
      // non-null assertion would throw silently inside the try/catch in the
      // calling effect — the UI would stay stuck in 'resolving' forever.
      // Validate both fields explicitly: `winner` must look like a hex address,
      // `seed` must be a bigint (the on-chain VRF output type).
      const winnerRaw = event.args?.winner;
      const seedRaw = event.args?.seed;
      const isHexAddress = (v: unknown): v is `0x${string}` =>
        typeof v === 'string' && v.startsWith('0x');
      if (!isHexAddress(winnerRaw) || typeof seedRaw !== 'bigint') {
        console.error(
          JSON.stringify({
            action: 'fetch_resolve_duel',
            error: 'invalid_winner_or_seed_in_DuelResolved_event',
            duelId: duelIdBn.toString(),
            winnerType: typeof winnerRaw,
            seedType: typeof seedRaw,
            timestamp: Date.now(),
          }),
        );
        return false;
      }
      const winner = winnerRaw;
      const seed = seedRaw;

      resolvedRef.current = true;

      // @security Build result from verified on-chain data via pure function
      const { duelResult, gameResult } = buildDuelResultFromEvent({
        winner,
        seed,
        playerAddr,
        opponentAddr,
        plugin,
        tierCfg,
        tierAmount: amount,
        txHash: event.transactionHash ?? '',
        resolutionSource: wsDuelResult?.resolutionSource,
      });

      onResolvedRef.current({ result: duelResult, gameResult });
      return true;
    };
  }

  // --- WS verification effect ---
  // Listen for duel:resolved from WebSocket, then verify on-chain.
  // publicClient is read from `publicClientRef.current` so deps don't fire
  // when it transitions undefined -> defined during SSR/hydration.
  // The `cancelled` flag is re-checked AFTER each await so a stale resolve
  // doesn't call onResolved on an unmounted component.
  // Gates: WS must signal resolved AND wagmi must have hydrated the player
  // wallet AND the WS payload must have an opponent — otherwise we'd compare
  // the on-chain winner against a placeholder and lock in the wrong outcome.
  useEffect(() => {
    if (resolvedRef.current) return;
    if (wsMatchPhase !== 'resolved' || !wsDuelResult) return;
    if (duelId && wsDuelResult.duelId !== duelId) return;
    if (playerAddress === null || opponentAddress === null) return;

    const duelIdBn = BigInt(wsDuelResult.duelId);
    let cancelled = false;

    (async () => {
      try {
        const client = publicClientRef.current;
        if (!client || !VAULT_ADDRESS) return;

        // react-doctor-disable-next-line react-doctor/async-defer-await -- `duel` is used below (duel[6]); the post-await `if (cancelled)` is the React cancellation re-check, not a skip-path guard. The synchronous guard already ran above.
        const duel = await client.readContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelIdBn],
        });
        if (cancelled) return;

        // viem readContract returns untyped tuple for struct getters
        const createdBlock = duel[6] as bigint;
        // react-doctor-disable-next-line react-doctor/async-defer-await -- the await must run (it does the resolve work); the trailing `if (cancelled)` re-checks mount state after it. Deferring the await would skip the work entirely.
        await fetchAndResolveDuelRef.current?.(client, duelIdBn, createdBlock);
        if (cancelled) return;
      } catch (err) {
        if (cancelled) return;
        console.error(
          JSON.stringify({
            action: 'verify_ws_result_onchain',
            duelId,
            error: String(err),
            timestamp: Date.now(),
          }),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [wsMatchPhase, wsDuelResult, duelId, playerAddress, opponentAddress]);

  // --- Polling fallback effect ---
  // If WS doesn't deliver duel:resolved within 10s, poll directly.
  // After budget (60s) exhausts we switch to slow cadence (15s) instead of
  // stopping — abandoned tabs keep reading on-chain truth.
  //
  // The interval body is a named `tick` function outside the effect so it
  // survives re-runs when phase transitions resolving → verifying.
  useEffect(() => {
    if (
      (phase !== 'resolving' && phase !== 'verifying') ||
      resolvedRef.current ||
      !duelId ||
      !VAULT_ADDRESS
    ) {
      return;
    }
    if (playerAddress === null || opponentAddress === null) return;

    const INITIAL_DELAY_MS = 10_000;
    const POLL_INTERVAL_MS = 3_000;
    const SLOW_POLL_INTERVAL_MS = 15_000;
    const duelIdBn = BigInt(duelId);
    let pollStartMs = 0;
    let pollId: ReturnType<typeof setInterval> | undefined;
    let timeoutTriggered = false;
    let slowCadenceActivated = false;

    const tick = async () => {
      if (resolvedRef.current) {
        clearInterval(pollId);
        return;
      }
      if (pollStartMs === 0) {
        pollStartMs = Date.now();
      }

      // Budget check (fast cadence only)
      if (!slowCadenceActivated && Date.now() - pollStartMs >= RESOLVE_POLL_TIMEOUT_MS) {
        slowCadenceActivated = true;
        if (!timeoutTriggered) {
          timeoutTriggered = true;
          onTimeoutRef.current?.();
        }
        clearInterval(pollId);
        pollId = setInterval(tick, SLOW_POLL_INTERVAL_MS);
      }

      if (slowCadenceActivated) {
        const client = publicClientRef.current;
        if (!client) return;
        try {
          const duel = await client.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelIdBn],
          });
          const statusClass = classifyDuelStatus(Number(duel[5]));
          if (statusClass === 'pending') return;
          clearInterval(pollId);
          if (statusClass === 'cancelled') {
            onCancelledRef.current?.();
            return;
          }
          await fetchAndResolveDuelRef.current?.(client, duelIdBn, duel[6] as bigint);
        } catch (err) {
          console.error(
            JSON.stringify({
              action: 'poll_duel_fallback_slow',
              duelId,
              error: String(err),
              timestamp: Date.now(),
            }),
          );
        }
        return;
      }

      // Fast cadence — read the chain
      const client = publicClientRef.current;
      if (!client) return;

      try {
        const duel = await client.readContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelIdBn],
        });
        const statusClass = classifyDuelStatus(Number(duel[5]));
        if (statusClass === 'pending') return;
        clearInterval(pollId);
        if (statusClass === 'cancelled') {
          onCancelledRef.current?.();
          return;
        }
        await fetchAndResolveDuelRef.current?.(client, duelIdBn, duel[6] as bigint);
      } catch (err) {
        console.error(
          JSON.stringify({
            action: 'poll_duel_fallback',
            duelId,
            error: String(err),
            timestamp: Date.now(),
          }),
        );
      }
    };

    const timerId = setTimeout(() => {
      pollStartMs = 0;
      pollId = setInterval(tick, POLL_INTERVAL_MS);
    }, INITIAL_DELAY_MS);

    return () => {
      clearTimeout(timerId);
      if (pollId) clearInterval(pollId);
    };
  }, [phase, duelId, playerAddress, opponentAddress]);

  // --- WS force-cancel fast path ---
  // The worker emits `duel:force_cancelled` the moment the Duel Reaper
  // emergency-cancels a stuck duel — far ahead of the 10s+ on-chain poll. When
  // that signal targets the active duel, surface it via `onCancelled` (same
  // callback the poll uses). `resolvedRef` guards the race where the on-chain
  // result already won. Routed through the hook so the dispatch stays in a
  // callback (mirrors the onResolved pattern) rather than a component effect.
  useEffect(() => {
    if (resolvedRef.current) return;
    if (!wsForceCancelledDuelId || wsForceCancelledDuelId !== duelId) return;
    onCancelledRef.current?.();
  }, [wsForceCancelledDuelId, duelId]);
}
