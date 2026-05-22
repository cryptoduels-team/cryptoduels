# Game Animation — Reusable Contract

The reusable plumbing shared by every CryptoDuels instant-game animation: the
`useGameAnimation` lifecycle hook, the `GameAnimationProps`/`DuelResult` types,
and the WebSocket → animation wiring. For full per-game components (coin flip,
dice, higher/lower) see `game-sequences.md`.

All examples use TypeScript + React + `motion/react`.

---

## 1. useGameAnimation Hook

Reusable hook that encapsulates the suspense→result→feedback lifecycle.

```tsx
import { useEffect, useRef, useCallback, useState } from 'react';
import { useAnimate } from 'motion/react';
import type { DuelResult } from '@cryptoduels/shared';

export type GamePhase = 'suspense' | 'result' | 'feedback' | 'complete';

interface UseGameAnimationOptions {
  /** Selector or element for the suspense loop animation */
  suspenseTarget: string;
  /** Keyframes to loop during suspense */
  suspenseKeyframes: Record<string, unknown>;
  /** Duration of one suspense loop iteration */
  suspenseDuration?: number;
  /** Called when animation sequence completes */
  onComplete?: (result: DuelResult) => void;
}

interface UseGameAnimationReturn {
  scope: ReturnType<typeof useAnimate>[0];
  animate: ReturnType<typeof useAnimate>[1];
  phase: GamePhase;
  result: DuelResult | null;
  /** Call this when WebSocket delivers the VRF result */
  handleResult: (result: DuelResult) => void;
  isWinner: boolean;
}

export function useGameAnimation({
  suspenseTarget,
  suspenseKeyframes,
  suspenseDuration = 0.35,
  onComplete,
}: UseGameAnimationOptions): UseGameAnimationReturn {
  const [scope, animate] = useAnimate();
  const [phase, setPhase] = useState<GamePhase>('suspense');
  const [result, setResult] = useState<DuelResult | null>(null);
  const suspenseAnimation = useRef<any>(null);

  // Start suspense loop on mount
  useEffect(() => {
    suspenseAnimation.current = animate(
      suspenseTarget,
      suspenseKeyframes,
      { duration: suspenseDuration, repeat: Infinity, ease: 'linear' }
    );
    return () => suspenseAnimation.current?.stop?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleResult = useCallback((duelResult: DuelResult) => {
    suspenseAnimation.current?.stop?.();
    setResult(duelResult);
    setPhase('result');

    // Games implement their own result→feedback transition
    // Transition to feedback phase after result animation completes
    setTimeout(() => setPhase('feedback'), 1000);
    setTimeout(() => {
      setPhase('complete');
      onComplete?.(duelResult);
    }, 3000);
  }, [onComplete]);

  return {
    scope,
    animate,
    phase,
    result,
    handleResult,
    isWinner: result?.isWinner ?? false,
  };
}
```

---

## 2. GameAnimationProps Interface

TypeScript interface matching SPEC.md §8 plugin system.

```ts
import type { DuelResult } from './duel';

/**
 * Props passed to every game animation component.
 * Matches the GamePlugin animation contract from SPEC.md §8.
 */
export interface GameAnimationProps {
  /**
   * Register the result handler with the parent.
   * Parent calls handler(result) when WebSocket delivers VRF outcome.
   * Pattern: `onResult?.((handler) => { resultHandlerRef.current = handler; })`
   */
  onResult?: (handler: (result: DuelResult) => void) => void;

  /** Called when the full animation sequence completes (suspense→result→feedback→done) */
  onComplete?: (result: DuelResult) => void;

  /** Entry fee amount in USDC (6 decimals) — used for prize display */
  entryFeeRaw?: bigint;

  /** Player's wallet address — used to determine winner/loser side */
  playerAddress?: `0x${string}`;
}

/**
 * VRF duel result delivered over WebSocket.
 * outcome is game-specific: 'heads'|'tails' for CoinFlip, 1-6 for Dice, number for HigherLower.
 */
export interface DuelResult {
  duelId: string;
  outcome: string | number;
  isWinner: boolean;
  prizeRaw?: bigint;       // prize credited to winner (entry fee × 2 × (1 - feeBps/10000))
  vrfSeed?: `0x${string}`; // on-chain verifiable seed
}
```

---

## 3. Connecting WebSocket to Animation

```tsx
'use client';

import { useRef, useEffect } from 'react';
import { CoinFlipAnimation } from '@/games/coinflip/CoinFlipAnimation';
import { useDuelWebSocket } from '@/lobby/useDuelWebSocket';
import type { DuelResult } from '@cryptoduels/shared';

export function ActiveDuel({ duelId }: { duelId: string }) {
  const resultHandlerRef = useRef<((r: DuelResult) => void) | null>(null);
  const { lastMessage } = useDuelWebSocket(duelId);

  // Forward WS result to animation component
  useEffect(() => {
    if (lastMessage?.type === 'duel_result' && resultHandlerRef.current) {
      resultHandlerRef.current(lastMessage.payload as DuelResult);
    }
  }, [lastMessage]);

  return (
    <CoinFlipAnimation
      onResult={(handler) => { resultHandlerRef.current = handler; }}
      onComplete={(result) => console.log('Duel complete', result.duelId)}
    />
  );
}
```
