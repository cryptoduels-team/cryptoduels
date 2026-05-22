# Game Animation — Full Code Sequences

Complete runnable per-game components for CryptoDuels instant games (coin flip,
dice, higher/lower). For the shared lifecycle hook, the `GameAnimationProps`/
`DuelResult` types, and the WebSocket wiring, see `game-animation-contract.md`.

All examples use TypeScript + React + `motion/react`.

---

## 1. CoinFlipAnimation

Full component: suspense spin loop → VRF result → 3D flip reveal → winner/loser feedback.

```tsx
'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence, useAnimate } from 'motion/react';
import type { DuelResult, GameAnimationProps } from '@cryptoduels/shared';

type CoinFace = 'heads' | 'tails';
type Phase = 'suspense' | 'flipping' | 'result' | 'feedback';

export function CoinFlipAnimation({ onResult, onComplete }: GameAnimationProps) {
  const [scope, animate] = useAnimate();
  const [phase, setPhase] = useState<Phase>('suspense');
  const [result, setResult] = useState<DuelResult | null>(null);
  const suspenseRef = useRef<ReturnType<typeof animate> | null>(null);

  // Start suspense spin on mount
  useEffect(() => {
    suspenseRef.current = animate(
      '#coin-body',
      { rotateY: [0, 360] },
      { duration: 0.35, repeat: Infinity, ease: 'linear' }
    ) as unknown as ReturnType<typeof animate>;

    return () => {
      (suspenseRef.current as any)?.stop?.();
    };
  }, [animate]);

  // Called when WebSocket delivers VRF result
  const handleResult = useCallback(async (duelResult: DuelResult) => {
    const face = duelResult.outcome as CoinFace;

    // Stop suspense loop
    (suspenseRef.current as any)?.stop?.();
    setPhase('flipping');

    // Dramatic spin + land on correct face
    const targetRotation = face === 'heads' ? 0 : 180;
    await animate('#coin-body', { rotateY: 720 + targetRotation }, {
      duration: 1.1,
      ease: [0.25, 0.1, 0.25, 1],
    });

    setResult(duelResult);
    setPhase('result');

    // Brief hold, then feedback
    await new Promise(r => setTimeout(r, 400));
    setPhase('feedback');

    // Hold feedback, then signal completion
    await new Promise(r => setTimeout(r, 2000));
    onComplete?.(duelResult);
  }, [animate, onComplete]);

  // Expose handleResult to parent via onResult callback ref
  useEffect(() => {
    onResult?.(handleResult);
  }, [handleResult, onResult]);

  const isWinner = result?.isWinner ?? false;

  return (
    <div ref={scope} className="flex flex-col items-center gap-6">
      {/* Coin */}
      <div style={{ perspective: 800 }}>
        <motion.div
          id="coin-body"
          style={{ transformStyle: 'preserve-3d', position: 'relative', width: 120, height: 120 }}
          animate={phase === 'feedback' ? {
            scale: isWinner ? [1, 1.15, 1] : [1, 0.95, 1],
            boxShadow: isWinner
              ? '0 0 40px rgba(234,179,8,0.8)'
              : '0 0 20px rgba(239,68,68,0.5)',
          } : {}}
          transition={{ duration: 0.4 }}
        >
          {/* Heads face */}
          <div
            className="absolute inset-0 rounded-full bg-gradient-to-br from-yellow-300 to-yellow-500 flex items-center justify-center text-3xl"
            style={{ backfaceVisibility: 'hidden' }}
          >
            👑
          </div>
          {/* Tails face */}
          <div
            className="absolute inset-0 rounded-full bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-3xl"
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          >
            ⭕
          </div>
        </motion.div>
      </div>

      {/* Phase label */}
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <motion.p
            key="suspense"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="text-muted-foreground text-sm"
          >
            Waiting for result...
          </motion.p>
        )}
        {phase === 'result' && result && (
          <motion.p
            key="result"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="text-lg font-semibold capitalize"
          >
            {result.outcome}!
          </motion.p>
        )}
        {phase === 'feedback' && result && (
          <motion.div
            key="feedback"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className={`text-xl font-bold ${isWinner ? 'text-green-400' : 'text-red-400'}`}
          >
            {isWinner ? 'You won the duel!' : 'Better luck next time'}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
```

---

## 2. DiceRollAnimation

Multi-axis spring rotation with pip stagger reveal.

```tsx
'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, useAnimate, stagger } from 'motion/react';
import type { DuelResult, GameAnimationProps } from '@cryptoduels/shared';

// Face rotation maps: [rotateX, rotateY] to show face 1-6
const FACE_ROTATIONS: Record<number, [number, number]> = {
  1: [0, 0],
  2: [0, -90],
  3: [-90, 0],
  4: [90, 0],
  5: [0, 90],
  6: [180, 0],
};

// Pip positions per face value
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function DiceRollAnimation({ onResult, onComplete }: GameAnimationProps) {
  const [scope, animate] = useAnimate();
  const [phase, setPhase] = useState<'suspense' | 'rolling' | 'result' | 'feedback'>('suspense');
  const [result, setResult] = useState<DuelResult | null>(null);
  const suspenseRef = useRef<any>(null);

  useEffect(() => {
    // Rapid random tumble during suspense
    const tumble = async () => {
      while (true) {
        await animate('#die', {
          rotateX: Math.random() * 360,
          rotateY: Math.random() * 360,
          rotateZ: Math.random() * 30,
        }, { duration: 0.15, ease: 'linear' });
      }
    };
    const handle = { stopped: false };
    if (!handle.stopped) tumble();
    suspenseRef.current = handle;
    return () => { handle.stopped = true; };
  }, [animate]);

  const handleResult = useCallback(async (duelResult: DuelResult) => {
    if (suspenseRef.current) suspenseRef.current.stopped = true;
    setPhase('rolling');

    const value = duelResult.outcome as number;
    const [rx, ry] = FACE_ROTATIONS[value];

    // Spring settle to final face
    await animate('#die', {
      rotateX: rx + 360 * 3,
      rotateY: ry + 360 * 3,
      rotateZ: 0,
    }, { type: 'spring', stiffness: 80, damping: 12, mass: 1.2 });

    setResult(duelResult);
    setPhase('result');

    // Stagger pip reveal
    await animate('.pip', { scale: [0, 1.3, 1], opacity: [0, 1] }, {
      duration: 0.2,
      delay: stagger(0.04),
    });

    await new Promise(r => setTimeout(r, 500));
    setPhase('feedback');
    await new Promise(r => setTimeout(r, 2000));
    onComplete?.(duelResult);
  }, [animate, onComplete]);

  useEffect(() => { onResult?.(handleResult); }, [handleResult, onResult]);

  const value = (result?.outcome as number) ?? 1;
  const activePips = PIPS[value] ?? [];
  const isWinner = result?.isWinner ?? false;

  return (
    <div ref={scope} className="flex flex-col items-center gap-6">
      <div style={{ perspective: 600 }}>
        <motion.div
          id="die"
          style={{ transformStyle: 'preserve-3d', width: 80, height: 80 }}
          animate={phase === 'feedback' ? {
            boxShadow: isWinner ? '0 0 30px rgba(34,197,94,0.7)' : '0 0 20px rgba(239,68,68,0.5)'
          } : {}}
        >
          {/* Only rendering front face for brevity — full die has 6 faces */}
          <div
            className="absolute inset-0 rounded-xl bg-white grid grid-cols-3 gap-1 p-2"
            style={{ backfaceVisibility: 'hidden' }}
          >
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="flex items-center justify-center">
                {activePips.includes(i) && (
                  <motion.div
                    className="pip w-3 h-3 rounded-full bg-gray-800"
                    initial={{ scale: 0, opacity: 0 }}
                  />
                )}
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {phase === 'feedback' && (
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`text-xl font-bold ${isWinner ? 'text-green-400' : 'text-red-400'}`}
        >
          {isWinner ? `Rolled ${value} — you win!` : `Rolled ${value} — opponent wins`}
        </motion.p>
      )}
    </div>
  );
}
```

---

## 3. HigherLowerAnimation

Number counter with guess submission and color feedback.

```tsx
'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform, animate } from 'motion/react';
import type { DuelResult, GameAnimationProps } from '@cryptoduels/shared';

type Guess = 'higher' | 'lower';
type Phase = 'guess' | 'suspense' | 'reveal' | 'feedback';

interface HigherLowerResult extends DuelResult {
  previousNumber: number;
  newNumber: number;
  correctGuess: Guess;
}

export function HigherLowerAnimation({ onResult, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<Phase>('guess');
  const [result, setResult] = useState<HigherLowerResult | null>(null);
  const [playerGuess, setPlayerGuess] = useState<Guess | null>(null);

  const displayNumber = useMotionValue(50);
  const rounded = useTransform(displayNumber, Math.round);

  // Animate counter to target value
  const animateTo = useCallback((target: number, duration = 0.8) => {
    return animate(displayNumber, target, { duration, ease: 'easeOut' });
  }, [displayNumber]);

  // Initial number on mount
  useEffect(() => {
    animateTo(50, 0);
  }, [animateTo]);

  const submitGuess = useCallback((guess: Guess) => {
    setPlayerGuess(guess);
    setPhase('suspense');
  }, []);

  const handleResult = useCallback(async (duelResult: DuelResult) => {
    const r = duelResult as HigherLowerResult;
    setResult(r);
    setPhase('reveal');

    // Animate counter from previous to new number
    await animateTo(r.previousNumber, 0);
    await animateTo(r.newNumber, 1.0);

    await new Promise(res => setTimeout(res, 600));
    setPhase('feedback');
    await new Promise(res => setTimeout(res, 2000));
    onComplete?.(duelResult);
  }, [animateTo, onComplete]);

  useEffect(() => { onResult?.(handleResult); }, [handleResult, onResult]);

  const isCorrect = result && playerGuess === result.correctGuess;
  const isWinner = result?.isWinner ?? false;

  return (
    <div className="flex flex-col items-center gap-8">
      {/* Number display */}
      <div className="relative">
        <motion.span
          className="text-7xl font-black tabular-nums"
          animate={phase === 'feedback' ? {
            color: isWinner ? '#4ade80' : '#f87171',
            textShadow: isWinner
              ? '0 0 30px rgba(74,222,128,0.6)'
              : '0 0 20px rgba(248,113,113,0.5)',
          } : { color: '#ffffff' }}
          transition={{ duration: 0.3 }}
        >
          <motion.span>{rounded}</motion.span>
        </motion.span>
      </div>

      {/* Guess buttons */}
      <AnimatePresence mode="wait">
        {phase === 'guess' && (
          <motion.div
            key="buttons"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex gap-4"
          >
            <motion.button
              onClick={() => submitGuess('higher')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="px-8 py-3 bg-green-500 rounded-xl font-bold text-white"
            >
              Higher ↑
            </motion.button>
            <motion.button
              onClick={() => submitGuess('lower')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="px-8 py-3 bg-red-500 rounded-xl font-bold text-white"
            >
              Lower ↓
            </motion.button>
          </motion.div>
        )}

        {phase === 'suspense' && (
          <motion.p
            key="suspense"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="text-muted-foreground"
          >
            Waiting for VRF result...
          </motion.p>
        )}

        {phase === 'feedback' && (
          <motion.div
            key="feedback"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`text-xl font-bold ${isWinner ? 'text-green-400' : 'text-red-400'}`}
          >
            {isWinner ? 'Correct! You win the duel.' : 'Wrong guess — opponent wins.'}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
```
