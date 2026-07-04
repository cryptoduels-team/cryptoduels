export interface FeeDistribution {
  treasuryFee: bigint;
  operatorFee: bigint;
}

export function distributeFees(
  totalFee: bigint,
  calculatedTreasuryFee: bigint,
): FeeDistribution {
  const operatorFee = totalFee - calculatedTreasuryFee;
  return {
    treasuryFee: calculatedTreasuryFee,
    operatorFee,
  };
}
