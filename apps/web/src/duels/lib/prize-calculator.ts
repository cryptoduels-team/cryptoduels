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
  if (entryAmount < 0n) throw new RangeError('entryAmount must be non-negative');
  if (feeBps < 0n || feeBps > 10_000n) throw new RangeError('feeBps must be 0-10000');
  const pot = entryAmount * 2n;
  const fee = (pot * feeBps) / 10000n;
  const prize = pot - fee;
  return { pot, fee, prize };
}
