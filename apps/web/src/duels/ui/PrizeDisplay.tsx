import { formatUnits } from 'viem';

interface PrizeDisplayProps {
  prize: bigint;
}

/**
 * Displays the prize amount won in a duel.
 * Extracted from DuelResultVerifier to eliminate triplicated markup.
 *
 * @security Prize amount must only be shown when verified on-chain.
 * The parent component is responsible for gating display on verification state.
 */
export function PrizeDisplay({ prize }: PrizeDisplayProps) {
  return (
    <p className="tabular-nums">
      Ganaste {formatUnits(prize, 6)} USDC
    </p>
  );
}
