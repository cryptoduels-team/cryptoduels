export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

interface DiceFacesInput {
  myRoll: DieFace;
  opponentRoll: DieFace;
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
 * Returns the raw die faces for display.  No tie path exists so every
 * phase shows the actual rolls.
 */
export function resolveDiceFaces({ myRoll, opponentRoll }: DiceFacesInput): DiceFacesOutput {
  return {
    myFace: myRoll,
    opponentFace: opponentRoll,
    displayMy: myRoll,
    displayOpponent: opponentRoll,
  };
}
