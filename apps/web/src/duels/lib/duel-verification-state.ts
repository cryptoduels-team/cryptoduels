/**
 * Verification state machine for on-chain duel results.
 *
 * Lives outside the hook so the persistence helpers can import it without a
 * cycle: the hook owns the effects, this module owns the vocabulary.
 */
import type { VerifiedResult } from '@/duels/lib/duel-log-verifier';

export type VerificationState =
  | { kind: 'pending' }
  | { kind: 'optimistic' }
  | { kind: 'verified'; verifiedResult: VerifiedResult; blockNumber: bigint }
  | { kind: 'finalized'; verifiedResult: VerifiedResult }
  | { kind: 'mismatch'; verifiedResult: VerifiedResult };

export const PENDING: VerificationState = { kind: 'pending' };
export const OPTIMISTIC: VerificationState = { kind: 'optimistic' };
