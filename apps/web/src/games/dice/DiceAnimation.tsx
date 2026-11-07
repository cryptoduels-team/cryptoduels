'use client';

import { DiceField } from '@/games/dice/DiceField';
import { DiceStatusText } from '@/games/dice/DiceStatusText';
import type { DieFace } from '@/games/dice/dice-faces';
import { resolveDiceFaces } from '@/games/dice/dice-faces';
import { useDicePhaseSequence } from '@/games/dice/useDicePhaseSequence';
import type { GameAnimationProps } from '@/games/types';
import { prefersReducedMotion } from '@/shared/motion/reduced-motion';

/**
 * Dice duel animation — CSS-first 3D, Framer Motion only for non-3D elements.
 *
 * Architecture (mirrors CoinFlipAnimation):
 * - Each die in its OWN perspective container (NOT shared)
 * - No m.div wrapping 3D elements (opacity ancestor flattens preserve-3d)
 * - Tumble spin: CSS @keyframe class toggle on the die body
 * - Reveal: CSS transition on transform via FACE_ROTATIONS
 * - Framer Motion: ONLY text, glow, pulse ring (non-3D elements)
 *
 * Flow:
 *   suspense(2s) -> rolling(2s) -> reveal(1s) -> feedback(0.8s)
 *
 * The phase sequence lives in `useDicePhaseSequence`, face/text resolution in
 * `dice-faces.ts`, and the two visual layers in `DiceField` + `DiceStatusText`.
 * This component is now pure composition.
 */
export function DiceAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  const rawWinner = Number(result.winnerDisplay);
  const rawLoser = Number(result.loserDisplay);
  const winnerRoll = clampFace(rawWinner);
  const loserRoll = clampFace(rawLoser);

  // Case-insensitive compare: wallet (EIP-55) vs duel-state (lowercased).
  // See build-duel-result.ts for the precedent.
  const isPlayerWinner = result.winnerId.toLowerCase() === playerAddress.toLowerCase();
  const myRoll = isPlayerWinner ? winnerRoll : loserRoll;
  const opponentRoll = isPlayerWinner ? loserRoll : winnerRoll;

  // Resolve once at mount — shared resolver handles OS preference + both override directions.
  const forceSkip = prefersReducedMotion();

  const phase = useDicePhaseSequence({ forceSkip, onComplete });

  const { myFace, opponentFace, displayMy, displayOpponent } = resolveDiceFaces({
    myRoll,
    opponentRoll,
  });

  const showFinalResult = phase === 'reveal' || phase === 'feedback';

  return (
    <div
      role="img"
      data-game-animation
      className="flex flex-col items-center gap-6 motion-reduce:transition-none"
      aria-live="assertive"
      aria-label={
        showFinalResult
          ? `Resultado: Tú ${displayMy} — Oponente ${displayOpponent}`
          : 'Resolviendo duelo...'
      }
    >
      <DiceField
        phase={phase}
        myFace={myFace}
        opponentFace={opponentFace}
        isPlayerWinner={isPlayerWinner}
      />
      <DiceStatusText phase={phase} displayMy={displayMy} displayOpponent={displayOpponent} />
    </div>
  );
}

function clampFace(value: number): DieFace {
  return (value >= 1 && value <= 6 ? value : 1) as DieFace;
}
