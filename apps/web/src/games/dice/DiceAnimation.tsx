'use client';

import { DiceField } from '@/games/dice/DiceField';
import { DiceStatusText } from '@/games/dice/DiceStatusText';
import type { DieFace } from '@/games/dice/dice-faces';
import { resolveDiceFaces } from '@/games/dice/dice-faces';
import { useDicePhaseSequence } from '@/games/dice/useDicePhaseSequence';
import type { GameAnimationProps } from '@/games/types';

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
 * Flow WITHOUT tie:
 *   suspense(2s) -> rolling(2s) -> reveal(1s) -> feedback(0.8s)
 *
 * Flow WITH tie:
 *   suspense(2s) -> rolling(1.5s) -> tied-reveal(1s) -> tie-text(0.5s)
 *   -> reroll-tumble(1.5s) -> reroll-reveal(1s) -> feedback(0.8s)
 *
 * The phase sequence lives in `useDicePhaseSequence`, face/text resolution in
 * `dice-faces.ts`, and the two visual layers in `DiceField` + `DiceStatusText`.
 * This component is now pure composition.
 */
export function DiceAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  // resolver.ts guarantees winnerDisplay/loserDisplay are "1"-"6"; clamp defensively.
  const rawWinner = Number(result.winnerDisplay);
  const rawLoser = Number(result.loserDisplay);
  const winnerRoll = clampFace(rawWinner);
  const loserRoll = clampFace(rawLoser);

  const isPlayerWinner = result.winnerId === playerAddress;
  const myRoll = isPlayerWinner ? winnerRoll : loserRoll;
  const opponentRoll = isPlayerWinner ? loserRoll : winnerRoll;
  const isTie = result.isTie;
  // tiedValue is only read by consumers when phase ∈ {tied-reveal, tie-text}.
  // When isTie=false those phases never fire, so the fallback is unreachable —
  // we reuse winnerRoll so the value carries semantic meaning instead of a
  // magic placeholder.
  const tiedValue: DieFace = winnerRoll;

  // Game animations ALWAYS play — they are core gameplay, not decorative.
  const forceSkip =
    typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

  const phase = useDicePhaseSequence({ isTie, forceSkip, onComplete });

  const { myFace, opponentFace, displayMy, displayOpponent } = resolveDiceFaces({
    phase,
    myRoll,
    opponentRoll,
    tiedValue,
    isTie,
    isPlayerWinner,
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
      <DiceStatusText
        phase={phase}
        displayMy={displayMy}
        displayOpponent={displayOpponent}
        tiedValue={tiedValue}
      />
    </div>
  );
}

function clampFace(value: number): DieFace {
  return (value >= 1 && value <= 6 ? value : 1) as DieFace;
}
