/**
 * Pure prize calculation for duel resolution.
 *
 * Mirrors the on-chain formula: fee = (2 * entryAmount * feeBps) / 10000.
 * Extracted from useDuelOnChainResolver for testability.
 *
 * @security MUST produce identical results to the Vault contract.
 */
export function calculateDuelPrize(
  entryAmount: bigint,
  feeBps: bigint,
): { pot: bigint; fee: bigint; prize: bigint } {
  const pot = entryAmount * 2n;
  const fee = (pot * feeBps) / 10000n;
  const prize = pot - fee;
  return { pot, fee, prize };
}
