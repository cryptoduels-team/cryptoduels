/**
 * Bottom note (frame 05/06, "Note").
 *
 * The text differs between win and lose to match the design's tone.
 * Frame 05 (win): reassuring, points at the balance.
 * Frame 06 (lose): dignified, not punitive — on-chain truth.
 *
 * Geometry:
 *   - font-body 10.5px, normal weight
 *   - color $text-muted
 *   - text-center
 *   - max-width 820px for mobile scaling
 */

interface ResultNoteProps {
  isWin: boolean;
}

/**
 * Note component for the result panel.
 * Frame 06 (lose): dignified, not punitive.
 */
export function ResultNote({ isWin }: ResultNoteProps) {
  return (
    <p
      className="w-full max-w-[820px] text-center font-body text-[10.5px] leading-relaxed text-text-muted"
      role="note"
      aria-label={
        isWin
          ? 'El pago ya está en tu saldo de juego. Retíralo cuando quieras: el contrato no depende del backend.'
          : 'El resultado está firmado on-chain. Nada que interpretar; puedes comprobarlo tú mismo.'
      }
    >
      {isWin
        ? 'El pago ya está en tu saldo de juego. Retíralo cuando quieras: el contrato no depende del backend.'
        : 'El resultado está firmado on-chain. Nada que interpretar; puedes comprobarlo tú mismo.'}
    </p>
  );
}
