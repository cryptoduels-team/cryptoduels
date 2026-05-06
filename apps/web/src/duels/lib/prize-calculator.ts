/**
 * Pure prize calculation for duel resolution.
 *
 * Mirrors the on-chain formula: fee = (2 * entryAmount * feeBps) / 10000.
 * Extracted from useDuelOnChainResolver for testability.
 *
 * @security MUST produce identical results to the Vault contract.
 *   The hard cap on `feeBps` is 1000 (10%) per `CryptoDuelsVault.sol#MAX_FEE_BPS`.
 *   Accepting values 1001-10000 here would diverge from contract math —
 *   the contract reverts `setTier()` with `FeeBpsTooHigh` for those.
 */

/**
 * Maximum allowed fee in basis points. Mirrors `CryptoDuelsVault.sol`:
 * `uint16 public constant MAX_FEE_BPS = 1000;` (10% hard cap).
 */
export const MAX_FEE_BPS = 1_000n;

export function calculateDuelPrize(
  entryAmount: bigint,
  feeBps: bigint,
): { pot: bigint; fee: bigint; prize: bigint } {
  if (entryAmount < 0n) throw new RangeError('entryAmount must be non-negative');
  if (feeBps < 0n || feeBps > MAX_FEE_BPS) {
    throw new RangeError(`feeBps must be 0-${MAX_FEE_BPS} (matches Vault.MAX_FEE_BPS)`);
  }
  const pot = entryAmount * 2n;
  const fee = (pot * feeBps) / 10_000n;
  const prize = pot - fee;
  return { pot, fee, prize };
}
