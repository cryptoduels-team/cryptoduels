/**
 * On-chain `CryptoDuelsVault.DuelStatus` enum → UI-relevant classification.
 *
 * The contract enum is: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3. The duel
 * page polls `duels(duelId)` and needs to know whether to show the result,
 * the cancelled/refund screen, or keep waiting. Anything unexpected stays
 * "pending" so a malformed read never falsely resolves or cancels a duel.
 */
export type DuelStatusClass = 'resolved' | 'cancelled' | 'pending';

const RESOLVED = 2;
const CANCELLED = 3;

export function classifyDuelStatus(status: number): DuelStatusClass {
  if (status === RESOLVED) return 'resolved';
  if (status === CANCELLED) return 'cancelled';
  return 'pending';
}
