'use client';

/**
 * Live duel content — receives real on-chain results via WebSocket.
 *
 * Used when not in mock mode. Gets the duelId from URL params and
 * listens for duel:resolved messages from the WS reducer.
 *
 * Flow:
 *   1. Read duelId, gameId, tierId from URL params
 *   2. If CoinFlip (gameId=0): show choice UI, send duel:choose
 *   3. Wait for duel:resolved from WS
 *   4. Interpret seed with game plugin, show animation
 *   5. Show result (win/lose/prize)
 *   6. Navigate to lobby or play again
 */

import { useState, useRef, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePublicClient } from 'wagmi';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/shared/lib/cn';
import { cryptoRandomByte } from '@/shared/lib/random';
import { validateGameId, validateTierId, validateDuelId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import { getGame, getGameIcon } from '@/games/registry';
import { CoinFlipChoice } from '@/games/coin-flip/CoinFlipChoice';
import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { SkillDuelContent } from '@/duels/ui/SkillDuelContent';
import { DuelNav } from '@/duels/ui/DuelNav';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';
import { phaseVariants } from '@/duels/lib/phase-variants';
import { useWsContext } from '@/ws/WebSocketProvider';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers';
import { formatUnits } from 'viem';
import { VAULT_ADDRESS, CHAIN_ID } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

function getGlowColor(phase: DuelPhase, isWin: boolean): string {
  if (phase === 'choosing' || phase === 'resolving') return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

export function LiveDuelContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();

  const gameId = validateGameId(params.get('game'));
  const tierId = validateTierId(params.get('tier'));
  const duelId = validateDuelId(params.get('duelId'));

  const gamePlugin = gameId !== null ? getGame(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const tierConfig = tierId !== null ? TIERS.find((t) => t.id === tierId) : undefined;
  const GameIcon = getGameIcon(gameId ?? 0);
  const playerAddress: `0x${string}` = (address as `0x${string}` | null) ?? MOCK_PLAYER_ADDRESS;
  const opponentAddress: `0x${string}` = ws.opponent ?? '0x0000000000000000000000000000000000000000';

  const [phase, setPhase] = useState<DuelPhase>(() => (gameId === 0 ? 'choosing' : 'resolving'));
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [playerChoice, setPlayerChoice] = useState<CoinSide | null>(null);

  const [isChooser] = useState(() => cryptoRandomByte() % 2 === 0);

  useWakeLock(phase !== 'result');

  // Track whether we've already resolved (prevent double processing)
  const resolvedRef = useRef(false);

  useMountEffect(() => {
    if (gameId === null || tierId === null) {
      router.replace('/lobby');
      return;
    }
  });

  // @security On-chain verification: reads DuelResolved event to get seed, winner, and txHash.
  // Both WS and polling paths converge here — WS data alone is never trusted for results.
  const publicClient = usePublicClient({ chainId: CHAIN_ID });

  // Stable ref for the resolve callback — avoids stale closures in async paths
  const resolveCallbackRef = useRef<{
    playerAddr: `0x${string}`;
    opponentAddr: `0x${string}`;
    choice: CoinSide | null;
    plugin: typeof gamePlugin;
    tierCfg: typeof tierConfig;
    tierData: typeof tier;
  }>({
    playerAddr: playerAddress,
    opponentAddr: opponentAddress,
    choice: playerChoice,
    plugin: gamePlugin,
    tierCfg: tierConfig,
    tierData: tier,
  });

  useEffect(() => {
    resolveCallbackRef.current = {
      playerAddr: playerAddress,
      opponentAddr: opponentAddress,
      choice: playerChoice,
      plugin: gamePlugin,
      tierCfg: tierConfig,
      tierData: tier,
    };
  }, [playerAddress, opponentAddress, playerChoice, gamePlugin, tierConfig, tier]);

  /**
   * Resolve a duel using on-chain event data. Called by both the WS listener
   * (to verify WS data) and the polling fallback (when WS is missed).
   *
   * @security All result data (seed, winner, prize) comes from the on-chain
   * DuelResolved event — never from WS alone.
   */
  async function fetchAndResolveDuel(
    client: NonNullable<typeof publicClient>,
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

    const { playerAddr, opponentAddr, choice, plugin, tierCfg, tierData } = resolveCallbackRef.current;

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
      entryAmount: tierData?.amount ?? '0.00',
      feeAmount: formatUnits(fee, 6),
      txHash: event.transactionHash ?? '',
    };

    setResult(duelResult);

    if (resolved !== null) {
      setGameResult(resolved);
      setPhase('animating');
    } else {
      setPhase('result');
    }

    return true;
  }

  // Listen for duel:resolved from WebSocket, then verify on-chain
  useEffect(() => {
    if (resolvedRef.current) return;
    if (ws.matchPhase !== 'resolved' || !ws.duelResult) return;
    if (duelId && ws.duelResult.duelId !== duelId) return;
    if (!publicClient || !VAULT_ADDRESS) return;

    const duelIdBn = BigInt(ws.duelResult.duelId);

    // WS gave us a hint the duel is resolved — verify on-chain before showing result
    (async () => {
      try {
        const duel = await publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelIdBn],
        });
        const createdBlock = duel[6] as bigint;
        await fetchAndResolveDuel(publicClient, duelIdBn, createdBlock);
      } catch (err) {
        console.error(JSON.stringify({
          action: 'verify_ws_result_onchain',
          duelId,
          error: String(err),
          timestamp: Date.now(),
        }));
      }
    })();
  }, [ws.matchPhase, ws.duelResult, duelId, publicClient]);

  // On-chain polling fallback: if WS doesn't deliver duel:resolved within 10s,
  // poll the contract directly. Handles WS reconnects, missed messages during
  // page navigation (matchmaking → duel), and fast VRF resolution on testnet.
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

  // For non-chooser CoinFlip, skip straight to resolving
  useMountEffect(() => {
    if (gameId !== 0) return;
    if (!isChooser) {
      const assignedChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
      setPlayerChoice(assignedChoice);
      setPhase('resolving');
    }
  });

  function handleChoice(choice: CoinSide) {
    setPlayerChoice(choice);
    setPhase('resolving');

    // Send choice to server (cosmetic for CoinFlip — VRF determines outcome)
    if (duelId) {
      ws.send({
        type: 'duel:choose',
        requestId: crypto.randomUUID(),
        payload: {
          duelId,
          choice,
          timestamp: Date.now(),
        },
      });
    }
  }

  function handleChoiceTimeout() {
    const randomChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
    setPlayerChoice(randomChoice);
    setPhase('resolving');
  }

  function handleAnimationComplete() {
    setPhase('result');
  }

  function handlePlayAgain() {
    if (gameId === null || tierId === null) return;
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  if (gameId === null || tierId === null) return null;

  // Skill games
  if (gamePlugin && 'GameComponent' in gamePlugin) {
    return (
      <SkillDuelContent
        gamePlugin={gamePlugin as import('@/games/types').GamePlugin & { resolutionMode: 'skill' }}
        gameId={gameId}
        tierId={tierId}
      />
    );
  }

  const isWin = result?.outcome === 'win';
  const glowColor = getGlowColor(phase, isWin);

  return (
    <div
      className={cn(
        'relative flex min-h-[100dvh] flex-col items-center',
        'bg-background px-6 pt-6 pb-12',
      )}
    >
      {/* Background radial glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[200px] -translate-x-1/2 transition-all duration-[800ms] ease-out"
        aria-hidden="true"
        style={{
          width: 680,
          height: 360,
          borderRadius: '50%',
          background: `radial-gradient(ellipse at center, ${glowColor} 0%, transparent 70%)`,
        }}
      />

      {/* Nav */}
      <div className="relative z-10 w-full max-w-[1392px]">
        <DuelNav balance={balance} />
      </div>

      {/* Bot indicator */}
      {ws.isOpponentBot && (
        <div className="relative z-10 mt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1 font-display text-[11px] font-medium text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-opponent-blue" aria-hidden="true" />
            Jugando contra Bot
          </span>
        </div>
      )}

      {/* Context pill */}
      <div className="relative z-10 mt-8">
        <DuelContextPill
          gameName={gamePlugin?.name ?? 'Coin Flip'}
          GameIcon={GameIcon}
          phase={phase}
          outcome={result?.outcome}
          entryAmount={tier?.amount ?? '0.00'}
          prizeAmount={result?.prizeAmount}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Phase content */}
      <div
        className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {phase === 'choosing' && (
            <motion.div
              key="choosing"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <CoinFlipChoice
                isChooser={isChooser}
                onChoice={handleChoice}
                onTimeout={handleChoiceTimeout}
              />
            </motion.div>
          )}

          {phase === 'resolving' && (
            <motion.div
              key="resolving"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ResolvingState
                playerAddress={playerAddress}
                opponentAddress={opponentAddress}
              />
            </motion.div>
          )}

          {phase === 'result' && result && (
            <motion.div
              key="result"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ResultState
                result={result}
                playerAddress={playerAddress}
                opponentAddress={opponentAddress}
                onPlayAgain={handlePlayAgain}
              />
            </motion.div>
          )}
          {phase === 'animating' && gamePlugin && gamePlugin.resolutionMode === 'vrf' && gameResult && (
            <motion.div
              key="animating"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ErrorBoundary title="Error en la animacion">
                <gamePlugin.Animation result={gameResult} playerAddress={playerAddress} onComplete={handleAnimationComplete} />
              </ErrorBoundary>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
