'use client';

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import { useRef, useState } from 'react';
import { MOCK_OPPONENT_ADDRESS, RESOLVE_DURATION_MS } from '@/duels/data/duel-constants';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cryptoRandomByte } from '@/shared/lib/random';

interface UseMockDuelMachineArgs {
  gameId: number;
  tierId: number;
  playerAddress: `0x${string}`;
  gamePlugin: GamePlugin | undefined;
  tierAmount: string;
}

export interface MockDuelMachineState {
  phase: DuelPhase;
  result: DuelResult | null;
  gameResult: GameResult | null;
  isChooser: boolean;
  handleChoice: (choice: CoinSide) => void;
  handleChoiceTimeout: () => void;
  handleAnimationComplete: () => void;
}

const COIN_FLIP_GAME_ID = 0;

type AddressedChoices = Readonly<Record<`0x${string}`, CoinSide>>;

function buildMockChoices(
  playerAddr: `0x${string}`,
  opponentAddr: `0x${string}`,
  playerChoice: CoinSide,
): AddressedChoices {
  return {
    [playerAddr]: playerChoice,
    [opponentAddr]: playerChoice === 'CARA' ? 'CRUZ' : 'CARA',
  };
}

/**
 * State machine for mock-mode duels. Owns phase/result/gameResult, the
 * resolve timer, and every event handler the UI exposes.
 *
 * Extracted from `MockDuelContent` (DuelContent.tsx) to satisfy
 * react-doctor/no-giant-component and to make the timing-sensitive logic
 * unit-testable in isolation. Router, search params, wallet, and wake lock
 * stay in the host component.
 *
 * @security MOCK ONLY. In production, the server decides who chooses and the
 * resolver runs against an on-chain VRF seed — never client-side randomness.
 */
export function useMockDuelMachine({
  gameId,
  tierId,
  playerAddress,
  gamePlugin,
  tierAmount,
}: UseMockDuelMachineArgs): MockDuelMachineState {
  // @security MOCK ONLY: production reads chooser from the duel:choice_required WS message.
  const [isChooser] = useState(() => cryptoRandomByte() % 2 === 0);

  const [phase, setPhase] = useState<DuelPhase>(() =>
    gameId === COIN_FLIP_GAME_ID ? 'choosing' : 'resolving',
  );
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);

  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  function safeSetPhase(next: DuelPhase) {
    if (isMountedRef.current) setPhase(next);
  }

  function safeSetResult(next: DuelResult) {
    if (isMountedRef.current) setResult(next);
  }

  function safeSetGameResult(next: GameResult) {
    if (isMountedRef.current) setGameResult(next);
  }

  // Resolve the duel: generate mock seed, compute result, transition to animation/result.
  // @security In production, replace with an on-chain event listener for `DuelResolved`.
  // The seed MUST come from the blockchain — never client-generated.
  async function resolveDuel(choices?: AddressedChoices) {
    try {
      // Dynamic import: mock-duel.ts has assertMockMode() — only loaded in mock mode.
      const { generateMockSeed, generateMockResultFromSeed } = await import(
        '@/duels/data/mock-duel'
      );
      const mockSeed = generateMockSeed();

      const resolved =
        gamePlugin && gamePlugin.resolutionMode === 'vrf'
          ? gamePlugin.interpretResult(mockSeed, [playerAddress, MOCK_OPPONENT_ADDRESS], choices)
          : null;

      const mockResult = generateMockResultFromSeed(
        mockSeed,
        resolved,
        gameId,
        tierId,
        playerAddress,
      );

      safeSetResult(mockResult);

      if (resolved !== null) {
        safeSetGameResult(resolved);
        safeSetPhase('animating');
      } else {
        console.error(JSON.stringify({ action: 'resolveDuel', error: 'no_plugin', gameId }));
        safeSetPhase('result');
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          action: 'resolveDuel',
          error: 'interpretResult_failed',
          gameId,
          message: err instanceof Error ? err.message : String(err),
        }),
      );
      // Fallback result so UI is not blank
      safeSetResult({
        outcome: 'lose',
        playerResult: '?',
        opponentResult: '?',
        prizeAmount: '0.00',
        entryAmount: tierAmount,
        feeAmount: '0.00',
        txHash: '',
      });
      safeSetPhase('result');
    }
  }

  function scheduleResolve(choices: AddressedChoices) {
    resolveTimerRef.current = setTimeout(() => resolveDuel(choices), RESOLVE_DURATION_MS);
  }

  // Initial mount: schedule resolution depending on game type.
  useMountEffect(() => {
    isMountedRef.current = true;

    const cleanup = () => {
      isMountedRef.current = false;
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };

    if (gameId === COIN_FLIP_GAME_ID) {
      if (!isChooser) {
        // Non-chooser: simulate opponent making a choice after a brief delay
        const opponentChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
        const assignedChoice: CoinSide = opponentChoice === 'CARA' ? 'CRUZ' : 'CARA';
        setPhase('resolving');
        scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, assignedChoice));
      }
      return cleanup;
    }

    resolveTimerRef.current = setTimeout(() => resolveDuel(), RESOLVE_DURATION_MS);
    return cleanup;
  });

  function handleChoice(choice: CoinSide) {
    safeSetPhase('resolving');

    // @security PRODUCTION: setChoice() on-chain MUST be called BEFORE VRF request.
    // The order is: player chooses → setChoice(duelId, choice) tx → VRF request tx.
    // Reversing this order allows choosing after seeing the seed. See docs/GAMES.md §v2.
    scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, choice));
  }

  function handleChoiceTimeout() {
    // Server would assign randomly — for mock, use crypto RNG
    const randomChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
    safeSetPhase('resolving');
    scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, randomChoice));
  }

  // @note Page Visibility: browser may throttle timers in background tabs.
  // Animation onComplete may be delayed but will still fire. No action needed
  // unless animation uses requestAnimationFrame (which IS throttled to 0fps).
  function handleAnimationComplete() {
    safeSetPhase('result');
  }

  return {
    phase,
    result,
    gameResult,
    isChooser,
    handleChoice,
    handleChoiceTimeout,
    handleAnimationComplete,
  };
}
