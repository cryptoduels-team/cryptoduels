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
import { calculateDuelPrize } from '@/duels/lib/prize-calculator';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import type { DuelResolvedPayload, MatchPhase } from '@/ws/WebSocketProvider';

interface ResolveCallbackData {
  playerAddr: `0x${string}`;
  opponentAddr: `0x${string}`;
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
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  playerChoice: CoinSide | null;
  gamePlugin: GamePlugin | undefined;
  tierConfig: TierConfig | undefined;
  tierAmount: string;
  onResolved: (payload: OnResolvedPayload) => void;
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

  // FIX 3 & 5: Store publicClient in a ref so effects don't re-run when it
  // transitions from undefined -> defined (SSR/hydration). Effects read
  // publicClientRef.current at call time instead.
  const publicClientRef = useRef(publicClient);
  publicClientRef.current = publicClient;

  // FIX 1: Store fetchAndResolveDuel in a ref so it's stable across renders.
  // A plain function at hook scope is recreated every render and is NOT safe
  // to reference from useEffect without being in deps. With React Compiler
  // active, this would be a Rules of React violation.
  const fetchAndResolveDuelRef = useRef<
    ((client: PublicClient, duelIdBn: bigint, fromBlock: bigint) => Promise<boolean>) | null
  >(null);

  fetchAndResolveDuelRef.current = async (
    client: PublicClient,
    duelIdBn: bigint,
    fromBlock: bigint,
  ): Promise<boolean> => {
    if (resolvedRef.current) return false;

    const logs = await client.getContractEvents({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      eventName: 'DuelResolved',
      args: { duelId: duelIdBn },
      fromBlock,
      toBlock: 'latest',
    });

    if (logs.length === 0) return false;

    const {
      playerAddr,
      opponentAddr,
      choice,
      plugin,
      tierCfg,
      tierAmount: amount,
    } = callbackDataRef.current;

    const event = logs[0];

    // FIX 4: Guard against undefined args — if viem decode fails partially,
    // the non-null assertions would throw a TypeError silently caught by
    // try-catch, causing fetchAndResolveDuel to return false and the UI to
    // stay stuck in 'resolving' forever.
    // viem getContractEvents returns args with optional fields for indexed params
    const winner = event.args?.winner as `0x${string}` | undefined;
    const seed = event.args?.seed;
    if (!winner || seed === undefined || seed === null) {
      console.error(
        JSON.stringify({
          action: 'fetch_resolve_duel',
          error: 'missing_winner_or_seed_in_DuelResolved_event',
          duelId: duelIdBn.toString(),
          hasWinner: !!winner,
          hasSeed: seed !== undefined && seed !== null,
          timestamp: Date.now(),
        }),
      );
      return false;
    }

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
    const { pot: _pot, fee, prize } = tierCfg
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

  // --- WS verification effect ---
  // Listen for duel:resolved from WebSocket, then verify on-chain.
  // FIX 5: publicClient removed from deps — read from publicClientRef.current.
  // FIX 2: cancelled flag checked AFTER fetchAndResolveDuel returns.
  useEffect(() => {
    if (resolvedRef.current) return;
    if (wsMatchPhase !== 'resolved' || !wsDuelResult) return;
    if (duelId && wsDuelResult.duelId !== duelId) return;

    const duelIdBn = BigInt(wsDuelResult.duelId);
    let cancelled = false;

    (async () => {
      try {
        const client = publicClientRef.current;
        if (!client || !VAULT_ADDRESS) return;

        const duel = await client.readContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelIdBn],
        });
        if (cancelled) return;

        // viem readContract returns untyped tuple for struct getters
        const createdBlock = duel[6] as bigint;
        await fetchAndResolveDuelRef.current?.(client, duelIdBn, createdBlock);
        if (cancelled) return; // FIX 2: check again after async work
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
  }, [wsMatchPhase, wsDuelResult, duelId]); // FIX 5: no publicClient in deps

  // --- Polling fallback effect ---
  // If WS doesn't deliver duel:resolved within 10s, poll the contract directly.
  // Handles WS reconnects, missed messages during page navigation
  // (matchmaking -> duel), and fast VRF resolution on testnet.
  // FIX 3: publicClient removed from deps — read from publicClientRef.current
  // inside the interval callback. This prevents the 10s timer from resetting
  // when publicClient transitions from undefined -> defined during hydration.
  useEffect(() => {
    if (phase !== 'resolving' || resolvedRef.current || !duelId || !VAULT_ADDRESS) return;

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

        // FIX 3: Read client from ref at call time — may not be ready yet
        const client = publicClientRef.current;
        if (!client) return; // not ready yet, skip this tick

        try {
          const duel = await client.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelIdBn],
          });

          // duel tuple: [player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash]
          const status = Number(duel[5]);
          if (status !== 2) return; // Not resolved yet

          clearInterval(pollId);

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
  }, [phase, duelId]); // FIX 3: no publicClient in deps
}
