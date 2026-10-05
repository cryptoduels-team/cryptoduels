/**
 * Vault duel event constants — SINGLE SOURCE OF TRUTH shared by the live
 * capture script (scripts/capture-golden-events.ts) and the dev-only
 * synthetic fixture generator (tests/golden/make-synthetic-fixtures.ts).
 * Import from here; never redeclare the event list.
 */

/**
 * Every duel event the vault emits — capture covers all of them.
 *
 * Inbound (processed by EventProcessor): DuelCreated, DuelResolved,
 * DuelCancelled, Deposited, Withdrawn, SkillDuelResolved, SkillDuelDrawDecided,
 * DuelSeedStored.
 * Outbound-only (captured for ABI-drift detection; the processor ignores them
 * because the VRF request flows OUT to the coordinator, never back in):
 * DuelSeedRequested.
 */
export const VAULT_DUEL_EVENT_NAMES = [
  'DuelCreated',
  'DuelResolved',
  'DuelCancelled',
  'Deposited',
  'Withdrawn',
  'SkillDuelResolved',
  'SkillDuelDrawDecided',
  'DuelSeedStored',
  'DuelSeedRequested',
] as const;

/** Events whose capture quota gates the backward scan (rare draw events excluded). */
export const QUOTA_EVENT_NAMES = [
  'DuelCreated',
  'DuelResolved',
  'DuelCancelled',
  'Deposited',
  'Withdrawn',
] as const;

/** Fixture directory name that screams what it holds: raw captured vault duel events. */
export const CAPTURED_DIR_NAME = 'captured-duel-events';
