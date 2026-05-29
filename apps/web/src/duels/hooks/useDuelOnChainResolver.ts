'use client';

/**
 * On-chain duel resolution hook — verifies WS results and polls as fallback.
 *
 * Two paths converge here:
 *   1. WS verification: duel:resolved arrives via WS -> read on-chain to verify
 *   2. Polling fallback: if WS misses the message, poll after 10s delay
 *
 * @security All result data (seed, winner, prize) comes from the on-chain
 * DuelResolved event — never from WS alone. The WS message is only a hint.
 */

import type { TierConfig } from '@cryptoduels/shared/src/constants/tiers';
import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import { useEffect, useRef } from 'react';
import type { PublicClient } from 'viem';
import { formatUnits } from 'viem';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { classifyDuelStatus } from '@/duels/lib/duel-status';
import { calculateDuelPrize } from '@/duels/lib/prize-calculator';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import type { DuelResolvedPayload, MatchPhase } from '@/ws/WebSocketProvider';

interface ResolveCallbackData {
  /**
   * Player wallet address. May be `null` while wagmi hydrates on cold reload.
   * Both effects below early-return when null so the resolver never fires
   * with a placeholder address (would silently lock in `isWin = false`).
   */
  playerAddr: `0x${string}` | null;
  /**
   * Opponent wallet address. May be `null` until the WS server emits the
   * `match:found` payload. Resolving with a zero placeholder produces
   * incoherent `DuelResult` (winnerDisplay/loserDisplay swap).
   */
  opponentAddr: `0x${string}` | null;
  choice: CoinSide | null;
  plugin: GamePlugin | undefined;
  tierCfg: TierConfig | undefined;
  tierAmount: string;
}

interface OnResolvedPayload {
  result: DuelResult;
  gameResult: GameResult | null;
}

interface UseDuelOnChainResolverParams {
  duelId: string | null;
  phase: DuelPhase;
  wsMatchPhase: MatchPhase;
  wsDuelResult: DuelResolvedPayload | null;
  publicClient: PublicClient | undefined;
  /**
   * Player wallet address. Pass `null` until the connected wallet is known
   * (wagmi `useAccount()` hydration). The hook gates both effects on a
   * non-null value to avoid resolving against a placeholder address.
   */
  playerAddress: `0x${string}` | null;
  /**
   * Opponent wallet address. Pass `null` until the WS server emits the
   * `match:found` payload. The hook gates both effects on a non-null value
   * to avoid building incoherent results against a zero placeholder.
   */
  opponentAddress: `0x${string}` | null;
  playerChoice: CoinSide | null;
  gamePlugin: GamePlugin | undefined;
  tierConfig: TierConfig | undefined;
  tierAmount: string;
  onResolved: (payload: OnResolvedPayload) => void;
  /**
   * Called when the duel is CANCELLED — either observed on-chain (poll sees
   * status 3) or signalled fast over WS (`duel:force_cancelled`). The Duel
   * Reaper emergency-cancels a stuck duel and refunds the escrow. Without this,
   * the polling loop spins forever and the UI freezes on "Resolviendo…"
   * (engram tech-debt/saigon-e2e/stuck-duel-recovery, Gap 1/3).
   */
  onCancelled?: () => void;
  /**
   * `duelId` from the global WS `duel:force_cancelled` signal, or null. When it
   * matches the active duel, fires `onCancelled` immediately — the fast path
   * ahead of the on-chain poll. Routed through the hook (not a component
   * effect) to keep the dispatch in the same callback pattern as `onResolved`.
   */
  wsForceCancelledDuelId?: string | null;
}

/**
 * Handles on-chain duel resolution via two paths:
 *   - WS verification effect (listens for ws.matchPhase === 'resolved')
 *   - Polling fallback (10s timeout, then 3s interval)
 *
 * Calls `onResolved` when the on-chain DuelResolved event is found.
 */
export function useDuelOnChainResolver({
  duelId,
  phase,
  wsMatchPhase,
  wsDuelResult,
  publicClient,
  playerAddress,
  opponentAddress,
  playerChoice,
  gamePlugin,
  tierConfig,
  tierAmount,
  onResolved,
  onCancelled,
  wsForceCancelledDuelId,
}: UseDuelOnChainResolverParams): void {
  // Track whether we've already resolved (prevent double processing)
  const resolvedRef = useRef(false);

  // Stable ref for the resolve callback — avoids stale closures in async paths
  const callbackDataRef = useRef<ResolveCallbackData>({
    playerAddr: playerAddress,
    opponentAddr: opponentAddress,
    choice: playerChoice,
    plugin: gamePlugin,
    tierCfg: tierConfig,
    tierAmount,
  });

  useEffect(() => {
    callbackDataRef.current = {
      playerAddr: playerAddress,
      opponentAddr: opponentAddress,
      choice: playerChoice,
      plugin: gamePlugin,
      tierCfg: tierConfig,
      tierAmount,
    };
  }, [playerAddress, opponentAddress, playerChoice, gamePlugin, tierConfig, tierAmount]);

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
  // react-doctor-disable-next-line react-hooks-js/refs -- React-sanctioned lazy-init: ref written once when null; never influences render output
  if (fetchAndResolveDuelRef.current === null) {
    // react-doctor-disable-next-line react-hooks-js/refs -- React-sanctioned lazy-init: ref written once when null; never influences render output
    fetchAndResolveDuelRef.current = async (
      client: PublicClient,
      duelIdBn: bigint,
      fromBlock: bigint,
    ): Promise<boolean> => {
      if (resolvedRef.current) return false;

      const {
        playerAddr,
        opponentAddr,
        choice,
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

      const isWin = winner.toLowerCase() === playerAddr.toLowerCase();

      resolvedRef.current = true;

      // @security Compute game result from verified on-chain seed
      const opposite: CoinSide = choice === 'CARA' ? 'CRUZ' : 'CARA';
      const choices = choice ? { [playerAddr]: choice, [opponentAddr]: opposite } : undefined;

      const resolved =
        plugin && plugin.resolutionMode === 'vrf'
          ? plugin.interpretResult(seed, [playerAddr, opponentAddr], choices)
          : null;

      // @security Prize calculation uses tier config from shared constants, not WS data
      const {
        pot: _pot,
        fee,
        prize,
      } = tierCfg
        ? calculateDuelPrize(tierCfg.entryAmount, BigInt(tierCfg.feeBps))
        : { pot: 0n, fee: 0n, prize: 0n };

      const isPlayerWinner = resolved
        ? resolved.winnerId.toLowerCase() === playerAddr.toLowerCase()
        : isWin;

      const duelResult: DuelResult = {
        outcome: isWin ? 'win' : 'lose',
        playerResult: resolved
          ? isPlayerWinner
            ? resolved.winnerDisplay
            : resolved.loserDisplay
          : '?',
        opponentResult: resolved
          ? isPlayerWinner
            ? resolved.loserDisplay
            : resolved.winnerDisplay
          : '?',
        prizeAmount: isWin ? formatUnits(prize, 6) : formatUnits(tierCfg?.entryAmount ?? 0n, 6),
        entryAmount: amount,
        feeAmount: formatUnits(fee, 6),
        txHash: event.transactionHash ?? '',
      };

      onResolvedRef.current({ result: duelResult, gameResult: resolved });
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
  // If WS doesn't deliver duel:resolved within 10s, poll the contract directly.
  // Handles WS reconnects, missed messages during page navigation
  // (matchmaking -> duel), and fast VRF resolution on testnet.
  // publicClient is read from `publicClientRef.current` inside the interval
  // callback so the 10 s timer isn't reset when it transitions
  // undefined -> defined during hydration.
  // Gates: same nullable-address checks as the WS effect; bailing early also
  // skips the 10 s setTimeout, avoiding wasted work.
  useEffect(() => {
    if (phase !== 'resolving' || resolvedRef.current || !duelId || !VAULT_ADDRESS) return;
    if (playerAddress === null || opponentAddress === null) return;

    const INITIAL_DELAY_MS = 10_000;
    const POLL_INTERVAL_MS = 3_000;
    const duelIdBn = BigInt(duelId);

    let pollId: ReturnType<typeof setInterval> | undefined;

    const timerId = setTimeout(() => {
      pollId = setInterval(async () => {
        if (resolvedRef.current) {
          clearInterval(pollId);
          return;
        }

        // Read client from ref at call time — may not be ready yet on cold load.
        const client = publicClientRef.current;
        if (!client) return;

        try {
          const duel = await client.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelIdBn],
          });

          // duel tuple: [player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash]
          const statusClass = classifyDuelStatus(Number(duel[5]));
          if (statusClass === 'pending') return; // ACTIVE/NONE — keep polling

          // Both terminal states stop the poll. CANCELLED = Duel Reaper
          // emergency-cancelled + refunded the escrow; surface it so the UI
          // leaves the "Resolviendo…" screen instead of spinning forever.
          clearInterval(pollId);
          if (statusClass === 'cancelled') {
            onCancelledRef.current?.();
            return;
          }

          // viem readContract returns untyped tuple for struct getters
          const createdBlock = duel[6] as bigint;
          await fetchAndResolveDuelRef.current?.(client, duelIdBn, createdBlock);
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
      }, POLL_INTERVAL_MS);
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
