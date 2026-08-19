import type { TierConfig } from './tiers.js';

/**
 * On-chain tier record as read from `CryptoDuelsVault.tiers(uint8)` →
 * `(uint256 amount, uint16 feeBps, bool active)`.
 */
export interface OnChainTier {
  readonly id: number;
  readonly amount: bigint;
  readonly feeBps: number;
  readonly active: boolean;
}

/**
 * A divergence between an active on-chain tier and the shared table. Discriminated
 * on `field` so `expected`/`onChain` carry the right type: `amount` is a USDC
 * `bigint`, `feeBps` is a basis-point `number` — they can never be crossed.
 */
export type TierMismatch =
  | {
      readonly id: number;
      readonly field: 'amount';
      readonly expected: bigint;
      readonly onChain: bigint;
    }
  | {
      readonly id: number;
      readonly field: 'feeBps';
      readonly expected: number;
      readonly onChain: number;
    };

export interface UnseededTier {
  readonly id: number;
  readonly name: string;
}

export interface TierParityResult {
  /** Active on-chain tiers whose amount/feeBps disagree with the shared table. ALWAYS a defect. */
  readonly mismatches: readonly TierMismatch[];
  /** Shared tiers absent or inactive on-chain. Acceptable pre-launch ($1-first); MUST be empty before mainnet. */
  readonly unseeded: readonly UnseededTier[];
}

/**
 * Compares the on-chain tier table against the shared `TIERS` source of truth.
 *
 * `mismatches`: an active on-chain tier whose amount/feeBps differs from shared —
 * the UI would misrepresent the entry fee. Always a defect.
 * `unseeded`: a shared tier with no active on-chain entry — the UI offers a tier
 * the chain would revert on. Acceptable while testing the $1 tier first; a hard
 * error gate before mainnet.
 */
export function findTierParityIssues(
  onChain: ReadonlyArray<OnChainTier>,
  expected: ReadonlyArray<TierConfig>,
): TierParityResult {
  const mismatches: TierMismatch[] = [];
  const unseeded: UnseededTier[] = [];
  const byId = new Map(onChain.map((t) => [t.id, t]));

  for (const tier of expected) {
    const oc = byId.get(tier.id);
    if (!oc || !oc.active) {
      unseeded.push({ id: tier.id, name: tier.name });
      continue;
    }
    if (oc.amount !== tier.entryAmount) {
      mismatches.push({
        id: tier.id,
        field: 'amount',
        expected: tier.entryAmount,
        onChain: oc.amount,
      });
    }
    if (oc.feeBps !== tier.feeBps) {
      mismatches.push({ id: tier.id, field: 'feeBps', expected: tier.feeBps, onChain: oc.feeBps });
    }
  }

  return { mismatches, unseeded };
}
