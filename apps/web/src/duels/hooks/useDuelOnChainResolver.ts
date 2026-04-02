'use client';

/**
 * On-chain duel resolution hook — verifies WS results and polls as fallback.
 *
 * Two paths converge here:
 *   1. WS verification: duel:resolved arrives via WS → read on-chain to verify
 *   2. Polling fallback: if WS misses the message, poll after 10s delay
 *
 * @security All result data (seed, winner, prize) comes from the on-chain
 * DuelResolved event — never from WS alone. The WS message is only a hint.
 */

import { useRef, useEffect } from 'react';
import type { PublicClient } from 'viem';
import { formatUnits } from 'viem';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import type { MatchPhase, DuelResolvedPayload } from '@/ws/WebSocketProvider';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import type { TierConfig } from '@cryptoduels/shared/src/constants/tiers';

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

  /**
   * Resolve a duel using on-chain event data. Called by both the WS listener
   * and the polling fallback.
   *
   * @security All result data (seed, winner, prize) comes from the on-chain
   * DuelResolved event — never from WS alone.
   */
  async function fetchAndResolveDuel(
    client: PublicClient,
    duelIdBn: bigint,
    fromBlock: bigint,
  ): Promise<boolean> {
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

    const { playerAddr, opponentAddr, choice, plugin, tierCfg, tierAmount: amount } =
      callbackDataRef.current;

    const event = logs[0];
    const seed = event.args.seed!;
    const winner: `0x${string}` = event.args.winner!;
    const isWin = winner.toLowerCase() === playerAddr.toLowerCase();

    resolvedRef.current = true;

    // @security Compute game result from verified on-chain seed
    const opposite: CoinSide = choice === 'CARA' ? 'CRUZ' : 'CARA';
    const choices = choice
      ? { [playerAddr]: choice, [opponentAddr]: opposite }
      : undefined;

    const resolved =
      plugin && plugin.resolutionMode === 'vrf'
        ? plugin.interpretResult(seed, [playerAddr, opponentAddr], choices)
        : null;

    // @security Prize calculation uses tier config from shared constants, not WS data
    const pot = tierCfg ? tierCfg.entryAmount * 2n : 0n;
    const fee = tierCfg ? (pot * BigInt(tierCfg.feeBps)) / 10000n : 0n;
    const prize = pot - fee;

    const isPlayerWinner = resolved
      ? resolved.winnerId.toLowerCase() === playerAddr.toLowerCase()
      : isWin;

    const duelResult: DuelResult = {
      outcome: isWin ? 'win' : 'lose',
      playerResult: resolved ? (isPlayerWinner ? resolved.winnerDisplay : resolved.loserDisplay) : '?',
      opponentResult: resolved ? (isPlayerWinner ? resolved.loserDisplay : resolved.winnerDisplay) : '?',
      prizeAmount: isWin ? formatUnits(prize, 6) : formatUnits(tierCfg?.entryAmount ?? 0n, 6),
      entryAmount: amount,
      feeAmount: formatUnits(fee, 6),
      txHash: event.transactionHash ?? '',
    };

    onResolvedRef.current({ result: duelResult, gameResult: resolved });
    return true;
  }

  // --- WS verification effect ---
  // Listen for duel:resolved from WebSocket, then verify on-chain.
  // FIX 2: cancelled flag prevents state updates after unmount.
  useEffect(() => {
    if (resolvedRef.current) return;
    if (wsMatchPhase !== 'resolved' || !wsDuelResult) return;
    if (duelId && wsDuelResult.duelId !== duelId) return;
    if (!publicClient || !VAULT_ADDRESS) return;

    const duelIdBn = BigInt(wsDuelResult.duelId);
    let cancelled = false;

    (async () => {
      try {
        const duel = await publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelIdBn],
        });
        if (cancelled) return;
        const createdBlock = duel[6] as bigint;
        await fetchAndResolveDuel(publicClient, duelIdBn, createdBlock);
      } catch (err) {
        if (cancelled) return;
        console.error(JSON.stringify({
          action: 'verify_ws_result_onchain',
          duelId,
          error: String(err),
          timestamp: Date.now(),
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [wsMatchPhase, wsDuelResult, duelId, publicClient]);

  // --- Polling fallback effect ---
  // If WS doesn't deliver duel:resolved within 10s, poll the contract directly.
  // Handles WS reconnects, missed messages during page navigation
  // (matchmaking -> duel), and fast VRF resolution on testnet.
  useEffect(() => {
    if (phase !== 'resolving' || resolvedRef.current || !duelId || !publicClient || !VAULT_ADDRESS) return;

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

        try {
          const duel = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelIdBn],
          });

          // duel tuple: [player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash]
          const status = Number(duel[5]);
          if (status !== 2) return; // Not resolved yet

          clearInterval(pollId);

          const createdBlock = duel[6] as bigint;
          await fetchAndResolveDuel(publicClient, duelIdBn, createdBlock);
        } catch (err) {
          console.error(JSON.stringify({
            action: 'poll_duel_fallback',
            duelId,
            error: String(err),
            timestamp: Date.now(),
          }));
        }
      }, POLL_INTERVAL_MS);
    }, INITIAL_DELAY_MS);

    return () => {
      clearTimeout(timerId);
      if (pollId) clearInterval(pollId);
    };
  }, [phase, duelId, publicClient]);
}
