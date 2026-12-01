# Game Animation — Full Code Sequences

Complete runnable components for CryptoDuels instant games. All examples use TypeScript + React + `motion/react`.

> **CSS-first 3D**: CoinFlip and Dice use CSS `@keyframe` + CSS `transition` for 3D rotation. Framer Motion is only for non-3D elements (pulse ring, glow, status text). HigherLower (no 3D) uses FM throughout. See [`SKILL.md` §4](../SKILL.md#4-3d-transforms-coin-flip-css-first) for the full pattern.

---

## 1. CoinFlipAnimation (CSS-first 3D)

Full component: suspense spin (CSS @keyframe) → VRF result → 3D flip (CSS transition) → winner/loser feedback (FM non-3D).

```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { usePrefersReducedMotion } from '@/shared/motion/reduced-motion';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import type { GameAnimationProps } from '@/games/types';

type AnimPhase = 'suspense' | 'flipping' | 'reveal' | 'feedback';

/**
 * Coin Flip animation — CSS-first 3D, Framer Motion only for non-3D elements.
 *
 * Architecture:
 * - Single perspective container (plain div, NO m.div)
 * - No opacity wrapper around the 3D coin (opacity on ancestor flattens preserve-3d)
 * - Suspense spin: CSS @keyframe class toggle
 * - Flip: CSS transition on rotateY prop
 * - Framer Motion: ONLY text, glow, pulse ring (non-3D elements)
 */
export function CoinFlipAnimation({ result, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<AnimPhase>('suspense');
  const [rotateY, setRotateY] = useState(0);
  const face = result.winnerDisplay.toUpperCase();
  const isHeads = face === 'CARA';
  const reduceMotion = usePrefersReducedMotion();
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    setPhase('suspense');
    setRotateY(0);

    if (reduceMotion) {
      // Instant resolve — no spin, no flip
      setRotateY(isHeads ? 0 : 180);
      setPhase('feedback');
      const timer = setTimeout(() => onCompleteRef.current(), 500);
      return () => clearTimeout(timer);
    }

    // Phase 1→2: After 2s suspense spin, start the flip
    const t1 = setTimeout(() => {
      setRotateY(360 * 5 + (isHeads ? 0 : 180));
      setPhase('flipping');

      // Phase 2→3: CSS transition duration is 1.5s
      const t2 = setTimeout(() => {
        setPhase('reveal');
        const t3 = setTimeout(() => {
          setPhase('feedback');
          const t4 = setTimeout(() => onCompleteRef.current(), 800);
        }, 500);
      }, 1500);
    }, 2000);

    return () => clearTimeout(t1);
  }, [reduceMotion, isHeads]);

  const showFeedback = phase === 'feedback';
  const winnerGlow = isHeads ? 'var(--coin-heads-glow)' : 'var(--coin-tails-glow)';

  return (
    <div
      data-game-animation
      className="flex flex-col items-center gap-8 motion-reduce:transition-none"
      aria-live="assertive"
    >
      {/* Coin scene */}
      <div className="relative flex items-center justify-center">
        {/* Suspense pulse ring — Framer Motion OK (not ancestor of 3D) */}
        <AnimatePresence>
          {phase === 'suspense' && (
            <m.div
              key="pulse-ring"
              className="absolute rounded-full"
              style={{ width: 200, height: 200 }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: [0.5, 0.15], scale: [1, 1.3] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, repeat: Infinity, ease: 'linear' }}
            />
          )}
        </AnimatePresence>

        {/* Feedback glow — sibling of coin scene, not ancestor */}
        {showFeedback && (
          <m.div
            className="absolute rounded-full pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${winnerGlow} 0%, transparent 70%)`,
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1.2 }}
            transition={{ duration: 0.3, ease: motionEase.interaction }}
          />
        )}

        {/* Single perspective container — plain div, NO m.div */}
        <div
          style={{
            perspective: 800,
            transform: showFeedback ? 'scale(1.1)' : 'scale(1)',
            transition: showFeedback
              ? `transform ${motionDurationS.interaction}s ease-out`
              : 'none',
          }}
        >
          <div
            style={{
              transformStyle: 'preserve-3d',
              transition: phase === 'flipping' ? 'rotateY 1.5s ease-out' : 'none',
              rotateY: phase === 'suspense' ? 0 : rotateY,
              width: 120,
              height: 120,
            }}
          >
            <div className="absolute inset-0 rounded-full bg-yellow-400" style={{ backfaceVisibility: 'hidden' }}>
              CARA
            </div>
            <div
              className="absolute inset-0 rounded-full bg-yellow-600"
              style={{ backfaceVisibility: 'hidden', rotateY: '180deg' }}
            >
              CRUZ
            </div>
          </div>
        </div>
      </div>

      {/* Phase label — FM AnimatePresence (safe, NOT inside perspective) */}
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <m.p key="suspense" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            Resolviendo...
          </m.p>
        )}
        {phase === 'reveal' && (
          <m.p key="result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            {result.winnerDisplay}!
          </m.p>
        )}
        {phase === 'feedback' && (
          <m.div
            key="feedback"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`text-xl font-bold ${result.isWinner ? 'text-green-400' : 'text-red-400'}`}
          >
            {result.isWinner ? '¡Ganaste el duelo!' : 'Mejor suerte la próxima'}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
```

---

## 2. DiceAnimation (CSS-first 3D)

Each die in its OWN perspective container. FM only for pulse ring/glow overlays.

> This mirrors the CoinFlipAnimation architecture. Full implementation: `apps/web/src/games/dice/DiceAnimation.tsx`, `DiceField.tsx`, `dice-faces.ts`, `useDicePhaseSequence.ts`.

```tsx
// DiceField.tsx — presentational component, each die in separate perspective container
'use client';

import { AnimatePresence, m } from 'motion/react';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import { DiceVisual } from './DiceVisual';
import type { DieFace } from './dice-faces';

interface DiceFieldProps {
  phase: 'suspense' | 'rolling' | 'reveal' | 'feedback';
  myFace: DieFace;
  opponentFace: DieFace;
  isPlayerWinner: boolean;
}

export function DiceField({ phase, myFace, opponentFace, isPlayerWinner }: DiceFieldProps) {
  const isSuspense = phase === 'suspense';
  const showFeedback = phase === 'feedback';

  return (
    <div className="relative flex items-center justify-center gap-8 py-8">
      {/* Pulse ring — FM safe, NOT ancestor of dice */}
      <AnimatePresence>
        {isSuspense && (
          <m.div
            key="pulse-ring"
            className="absolute rounded-full"
            style={{ width: 220, height: 120 }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: [0.5, 0.15], scale: [1, 1.2] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, repeat: Infinity, ease: 'linear' }}
          />
        )}
      </AnimatePresence>

      {/* Winner glow — sibling, not inside perspective */}
      {showFeedback && (
        <m.div
          className="absolute rounded-full pointer-events-none"
          style={{ background: `radial-gradient(ellipse, var(--dice-glow-win) 0%, transparent 70%)` }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1.2 }}
          transition={{ duration: 0.3, ease: motionEase.interaction }}
        />
      )}

      {/* Two dice side by side, EACH in its OWN perspective container */}
      <div className="flex gap-8">
        <div style={{ perspective: 600 }}>
          <div
            className="w-20 h-20"
            style={{
              transformStyle: 'preserve-3d',
              transition: phase === 'rolling' ? 'none' : 'transform 1s ease-out',
              transform: `rotateX(${myFace.rx}deg) rotateY(${myFace.ry}deg)`,
            }}
          >
            <DiceVisual face={myFace} isWinner={isPlayerWinner} />
          </div>
        </div>
        <div style={{ perspective: 600 }}>
          <div
            className="w-20 h-20"
            style={{
              transformStyle: 'preserve-3d',
              transition: phase === 'rolling' ? 'none' : 'transform 1s ease-out',
              transform: `rotateX(${opponentFace.rx}deg) rotateY(${opponentFace.ry}deg)`,
            }}
          >
            <DiceVisual face={opponentFace} isWinner={!isPlayerWinner} />
          </div>
        </div>
      </div>
    </div>
  );
}
```

> **Key architectural notes**:
> - Each die has its OWN `perspective: 600` container — shared perspective causes 3D distortion when dice rotate at different angles.
> - No `m.div` wrapping 3D dice — CSS `transform` and `transition` handle rotation.
> - FM only for the pulse ring and glow overlay — these are siblings, not ancestors.
> - Face resolution: `dice-faces.ts` maps VRF seed → `[rotateX, rotateY]` per face 1-6.
> - Phase sequence: `useDicePhaseSequence.ts` orchestrates the timing (suspense→rolling→reveal→feedback).

---

## 3. HigherLowerAnimation (FM throughout — no 3D)

HigherLower has NO 3D, so FM is safe everywhere. Uses `AnimatePresence mode="wait"` + `useRevealTimeline` for choreographed transitions.

> Full component: `apps/web/src/games/higher-lower/HigherLowerAnimation.tsx`.
> Phase sequence: `@/games/shared/useRevealTimeline` (shared across all instant games).

```tsx
'use client';

import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';
import { useRevealTimeline } from '@/games/shared/useRevealTimeline';
import type { GameAnimationProps } from '@/games/types';
import { Halo } from './Halo';
import { NumberCard } from './NumberCard';
import { type HLPhase, PHASES, StatusText } from './StatusText';

/**
 * Higher/Lower duel animation — Framer Motion throughout (no CSS 3D needed).
 *
 * Normal: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s) → comparison(0.5s) → feedback(0.8s) ≈ 6.3s
 */
export function HigherLowerAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<HLPhase>('suspense');

  // RevealTimeline: shared across all instant games
  useRevealTimeline(setPhase, onComplete);

  const winnerValue = Number(result.winnerDisplay);
  const loserValue = Number(result.loserDisplay);
  const isPlayerWinner = result.winnerId.toLowerCase() === playerAddress.toLowerCase();
  const myValue = isPlayerWinner ? winnerValue : loserValue;
  const opponentValue = isPlayerWinner ? loserValue : winnerValue;

  const phaseIndex = PHASES.indexOf(phase);
  const isMyRevealed = phaseIndex >= 1;
  const isOpponentRevealed = phaseIndex >= 2;
  const showComparison = phase === 'comparison' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  return (
    <section
      data-game-animation
      className="flex flex-col items-center gap-6 motion-reduce:transition-none"
      aria-live="assertive"
    >
      {/* Two numbers side by side — revealed with FM AnimatePresence */}
      <div className="flex gap-12">
        {isMyRevealed && (
          <NumberCard value={myValue} isPlayer />
        )}
        {isOpponentRevealed && (
          <NumberCard value={opponentValue} />
        )}
      </div>

      {/* Comparison highlight + Halo glow */}
      {showComparison && (
        <Halo value={myValue} isWinner={isPlayerWinner} />
      )}

      {/* Phase status */}
      <StatusText phase={phase} />

      {/* Feedback */}
      {showFeedback && (
        <AnimatePresence mode="wait">
          <m.div
            key="feedback"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`text-xl font-bold ${isPlayerWinner ? 'text-green-400' : 'text-red-400'}`}
          >
            {isPlayerWinner ? '¡Correcto! Ganaste el duelo.' : 'Error — el oponente gana.'}
          </m.div>
        </AnimatePresence>
      )}
    </section>
  );
}
```

> **Key patterns**:
> - `AnimatePresence mode="wait"` for phase choreography (suspense → reveal → comparison → feedback).
> - No `useMotionValue` needed — the counter display is handled by `NumberCard` component (CSS-first number reveal).
> - `useRevealTimeline` is shared across all instant games — same phase sequence, same timing.

---

## 4. GameAnimationProps Interface

TypeScript interface matching the repo's game animation contract.

```ts
import type { DuelResult } from '@/games/types';

/**
 * Props passed to every game animation component.
 */
export interface GameAnimationProps {
  /** VRF result delivered over WebSocket */
  result: DuelResult;

  /** Player's wallet address — used to determine winner/loser side */
  playerAddress?: `0x${string}`;

  /** Called when the full animation sequence completes */
  onComplete?: () => void;
}

export interface DuelResult {
  duelId: string;
  winnerId: `0x${string}`;
  loserId: `0x${string}`;
  winnerDisplay: string;  // 'CARA'/'CRUZ' for CoinFlip, '1'-'6' for Dice, number for HigherLower
  isPlayerWinner: boolean;
  vrfSeed?: `0x${string}`;
}
```

> Source: `apps/web/src/games/types.ts`

---

## 5. Shared Phase Sequences

All instant games share the same phase timeline. The timing is controlled by `motion-tokens.ts`.

| Hook/Module | Games | Purpose |
|-------------|-------|---------|
| `useRevealTimeline` (coin-flip, higher-lower) | CoinFlip, HigherLower | suspense → reveal → comparison → feedback |
| `useDicePhaseSequence` (dice) | Dice | suspense → rolling → reveal → feedback |
| `REDUCED_FEEDBACK_MS` constant | All | 500ms for reduced-motion fast exit |
| `motionDurationS` tokens | All | Centralized duration constants |
| `motionEase` tokens | All | Centralized easing curves |

> Source: `@/games/shared/useRevealTimeline`, `@/games/dice/useDicePhaseSequence`, `@/shared/lib/motion-tokens`, `@/shared/motion/reduced-motion`.
