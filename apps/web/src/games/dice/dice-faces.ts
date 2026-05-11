import type { DicePhase } from '@/games/dice/useDicePhaseSequence';

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

// Re-roll faces: winner shows 6, loser shows 1 for maximum visual drama.
// This is cosmetic — the actual result comes from the VRF seed.
export const REROLL_WINNER_FACE: DieFace = 6;
export const REROLL_LOSER_FACE: DieFace = 1;

interface DiceFacesInput {
  phase: DicePhase;
  myRoll: DieFace;
  opponentRoll: DieFace;
  tiedValue: DieFace;
  isTie: boolean;
  isPlayerWinner: boolean;
}

interface DiceFacesOutput {
  /** Cara mostrada en el dado físico izquierdo (jugador). */
  myFace: DieFace;
  /** Cara mostrada en el dado físico derecho (oponente). */
  opponentFace: DieFace;
  /** Valor numérico que el texto de estado muestra para el jugador. */
  displayMy: DieFace;
  /** Valor numérico que el texto de estado muestra para el oponente. */
  displayOpponent: DieFace;
}

/**
 * Computes the face values shown on each die and the text labels for a given
 * animation phase.
 *
 * The original `DiceAnimation` mixed display logic with `getMyFace` / `getOpponentFace`
 * ternaries spread across three blocks. Consolidating the rules here keeps the
 * presentational components pure and lets us unit-test every phase combination
 * without rendering.
 */
export function resolveDiceFaces({
  phase,
  myRoll,
  opponentRoll,
  tiedValue,
  isTie,
  isPlayerWinner,
}: DiceFacesInput): DiceFacesOutput {
  const showFinalResult = phase === 'reveal' || phase === 'feedback';
  const isTiedDisplay = phase === 'tied-reveal' || phase === 'tie-text';
  const isReroll = phase === 'reroll-reveal';

  if (isTiedDisplay) {
    return {
      myFace: tiedValue,
      opponentFace: tiedValue,
      displayMy: tiedValue,
      displayOpponent: tiedValue,
    };
  }

  if (isReroll || showFinalResult) {
    if (!isTie) {
      return {
        myFace: myRoll,
        opponentFace: opponentRoll,
        displayMy: myRoll,
        displayOpponent: opponentRoll,
      };
    }

    const myReroll = isPlayerWinner ? REROLL_WINNER_FACE : REROLL_LOSER_FACE;
    const opponentReroll = isPlayerWinner ? REROLL_LOSER_FACE : REROLL_WINNER_FACE;
    return {
      myFace: myReroll,
      opponentFace: opponentReroll,
      displayMy: myReroll,
      displayOpponent: opponentReroll,
    };
  }

  return {
    myFace: myRoll,
    opponentFace: opponentRoll,
    displayMy: myRoll,
    displayOpponent: opponentRoll,
  };
}
