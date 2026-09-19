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
  /** E2E-only deterministic override for the mock 50/50 chooser assignment. */
  chooserOverride?: boolean;
  /**
   * E2E-only: hold the duel in its playing phase instead of auto-resolving after
   * RESOLVE_DURATION_MS. Opt-in (the `?k=pin…` key) because the auto-resolve is
   * real product behaviour that other scenarios depend on to reach a result.
   */
  pinPhase?: boolean;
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

/**
 * E2E-only deterministic override for the mock 50/50 chooser assignment.
 *
 * The E2E harness already pins mock scenarios through `?k=` (see `PongGameMock`).
 * With no pin the draw stays random and production behaviour is untouched;
 * `?k=chooser` and `?k=non-chooser` pin the assignment so the chooser path can be
 * asserted directly instead of being probed with a retry loop.
 *
 * @security MOCK ONLY — the same guarantee level as the random draw it replaces.
 */
export function chooserOverrideFromKey(key: string | null): boolean | undefined {
  if (key === null) return undefined;
  // Order matters: 'non-chooser' contains 'chooser'.
  if (key.includes('non-chooser')) return false;
  if (key.includes('chooser')) return true;
  return undefined;
}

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
  chooserOverride,
  pinPhase,
}: UseMockDuelMachineArgs): MockDuelMachineState {
  // @security MOCK ONLY: production reads chooser from the duel:choice_required WS message.
  // A provided override wins over the random draw so the E2E can exercise the
  // chooser path deterministically; without one the 50/50 behaviour is unchanged.
  const [isChooser] = useState(() => chooserOverride ?? cryptoRandomByte() % 2 === 0);

  const [phase, setPhase] = useState<DuelPhase>(() =>
    gameId === COIN_FLIP_GAME_ID ? 'choosing' : 'resolving',
  );
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);

  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Generation counter — superior to a boolean isMountedRef for guarding async
  // chains across StrictMode double-mount cycles. The dynamic import in
  // resolveDuel can resolve AFTER unmount + remount; a boolean ref would have
  // been flipped back to `true` by the second mount, letting the first mount's
  // promise apply state to the second mount's machine. Each mount captures its
  // own generation and bails on mismatch.
  const generationRef = useRef(0);

  function isAliveGeneration(gen: number) {
    return generationRef.current === gen;
  }

  function safeSetPhase(gen: number, next: DuelPhase) {
    if (isAliveGeneration(gen)) setPhase(next);
  }

  function safeSetResult(gen: number, next: DuelResult) {
    if (isAliveGeneration(gen)) setResult(next);
  }

  function safeSetGameResult(gen: number, next: GameResult) {
    if (isAliveGeneration(gen)) setGameResult(next);
  }

  // Resolve the duel: generate mock seed, compute result, transition to animation/result.
  // @security In production, replace with an on-chain event listener for `DuelResolved`.
  // The seed MUST come from the blockchain — never client-generated.
  //
  // Three error classes are distinguished so observability can pinpoint root cause:
  //  - `mock_module_load_failed`  → chunk load error / assertMockMode mismatch
  //  - `no_plugin`                → registry/validation regression (programmer error)
  //  - `interpretResult_failed`   → plugin threw during resolution
  // Each surfaces a fallback DuelResult so the UI is never blank.
  async function resolveDuel(gen: number, choices?: AddressedChoices) {
    let mockDuel: typeof import('@/duels/data/mock-duel');
    try {
      // Dynamic import: mock-duel.ts has assertMockMode() — only loaded in mock mode.
      mockDuel = await import('@/duels/data/mock-duel');
    } catch (err) {
      reportResolveFailure(gen, 'mock_module_load_failed', err);
      return;
    }

    if (gamePlugin?.resolutionMode !== 'vrf') {
      // Reaching here means the registry advertised a gameId we cannot resolve
      // (validateGameId + getGame upstream should have prevented it). Treat as
      // a programmer-visible error, not a fabricated outcome.
      reportResolveFailure(gen, 'no_plugin', new Error(`No VRF plugin for gameId=${gameId}`));
      return;
    }

    try {
      const mockSeed = mockDuel.generateMockSeed();
      const resolved = gamePlugin.interpretResult(
        mockSeed,
        [playerAddress, MOCK_OPPONENT_ADDRESS],
        choices,
      );
      const mockResult = mockDuel.generateMockResultFromSeed(
        mockSeed,
        resolved,
        gameId,
        tierId,
        playerAddress,
      );

      safeSetResult(gen, mockResult);
      safeSetGameResult(gen, resolved);
      safeSetPhase(gen, 'animating');
    } catch (err) {
      reportResolveFailure(gen, 'interpretResult_failed', err);
    }
  }

  function reportResolveFailure(
    gen: number,
    error: 'mock_module_load_failed' | 'no_plugin' | 'interpretResult_failed',
    err: unknown,
  ) {
    console.error(
      JSON.stringify({
        action: 'resolveDuel',
        error,
        gameId,
        errorName: err instanceof Error ? err.name : 'unknown',
        message: err instanceof Error ? err.message : String(err),
      }),
    );
    safeSetResult(gen, {
      outcome: 'lose',
      playerResult: '?',
      opponentResult: '?',
      prizeAmount: '0.00',
      entryAmount: tierAmount,
      feeAmount: '0.00',
      txHash: '',
    });
    safeSetPhase(gen, 'result');
  }

  function scheduleResolve(gen: number, choices: AddressedChoices) {
    resolveTimerRef.current = setTimeout(() => resolveDuel(gen, choices), RESOLVE_DURATION_MS);
  }

  // Initial mount: schedule resolution depending on game type. Each mount
  // captures its own generation token; cleanup bumps the counter so any
  // pending async work from this mount is silently discarded by safeSet*.
  useMountEffect(() => {
    generationRef.current += 1;
    const gen = generationRef.current;

    const cleanup = () => {
      // Bump generation so any awaited promise from this mount becomes stale.
      generationRef.current += 1;
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };

    if (gameId === COIN_FLIP_GAME_ID) {
      if (pinPhase) return cleanup;
      if (!isChooser) {
        // Non-chooser: simulate opponent making a choice after a brief delay
        const opponentChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
        const assignedChoice: CoinSide = opponentChoice === 'CARA' ? 'CRUZ' : 'CARA';
        setPhase('resolving');
        scheduleResolve(
          gen,
          buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, assignedChoice),
        );
      }
      return cleanup;
    }

    // Scenario pin (see pinPhase): the 3s auto-resolve unmounts the canvas, which
    // races any scenario that samples the playing phase -- it does not test the
    // resolve. Unset by default, so plain browsing and every other scenario keep
    // the real auto-resolve.
    if (pinPhase) return cleanup;

    resolveTimerRef.current = setTimeout(() => resolveDuel(gen), RESOLVE_DURATION_MS);
    return cleanup;
  });

  function handleChoice(choice: CoinSide) {
    const gen = generationRef.current;
    safeSetPhase(gen, 'resolving');

    // @security PRODUCTION: setChoice() on-chain MUST be called BEFORE VRF request.
    // The order is: player chooses → setChoice(duelId, choice) tx → VRF request tx.
    // Reversing this order allows choosing after seeing the seed. See docs/product/GAMES.md §v2.
    scheduleResolve(gen, buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, choice));
  }

  function handleChoiceTimeout() {
    const gen = generationRef.current;
    // @security MOCK ONLY: Server would assign randomly — for mock, use crypto RNG.
    const randomChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
    safeSetPhase(gen, 'resolving');
    scheduleResolve(gen, buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, randomChoice));
  }

  // @note Page Visibility: browser may throttle timers in background tabs.
  // Animation onComplete may be delayed but will still fire. No action needed
  // unless animation uses requestAnimationFrame (which IS throttled to 0fps).
  function handleAnimationComplete() {
    safeSetPhase(generationRef.current, 'result');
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
