'use client';

import { useRef, useState } from 'react';
import { MOCK_OPPONENT_ADDRESS, RESOLVE_DURATION_MS } from '@/duels/data/duel-constants';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

interface UseMockDuelMachineArgs {
  gameId: number;
  tierId: number;
  playerAddress: `0x${string}`;
  gamePlugin: GamePlugin | undefined;
  tierAmount: string;
  /**
   * E2E-only: hold the duel in its resolving phase instead of auto-resolving
   * after RESOLVE_DURATION_MS. Opt-in because the auto-resolve is real product
   * behaviour that other scenarios depend on to reach a result.
   */
  pinPhase?: boolean;
}

export interface MockDuelMachineState {
  phase: DuelPhase;
  result: DuelResult | null;
  gameResult: GameResult | null;
  handleAnimationComplete: () => void;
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
 * @security MOCK ONLY. In production, the VRF seed decides the outcome
 * on-chain — never client-side randomness.
 */
export function useMockDuelMachine({
  gameId,
  tierId,
  playerAddress,
  gamePlugin,
  tierAmount,
  pinPhase,
}: UseMockDuelMachineArgs): MockDuelMachineState {
  const [phase, setPhase] = useState<DuelPhase>('resolving');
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
  async function resolveDuel(gen: number) {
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
      const resolved = gamePlugin.interpretResult(mockSeed, [playerAddress, MOCK_OPPONENT_ADDRESS]);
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

  function scheduleResolve(gen: number) {
    resolveTimerRef.current = setTimeout(() => resolveDuel(gen), RESOLVE_DURATION_MS);
  }

  // Initial mount: schedule resolution. All games auto-resolve after
  // RESOLVE_DURATION_MS. `pinPhase` keeps the machine in 'resolving' for
  // scenario testing.
  useMountEffect(() => {
    generationRef.current += 1;
    const gen = generationRef.current;

    const cleanup = () => {
      // Bump generation so any awaited promise from this mount becomes stale.
      generationRef.current += 1;
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };

    if (pinPhase) return cleanup;

    scheduleResolve(gen);
    return cleanup;
  });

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
    handleAnimationComplete,
  };
}
