/**
 * Unit tests for the stuck-duel recovery decision logic.
 *
 * Run: pnpm exec tsx --test scripts/e2e-integration/lib/recover-duel-decision.test.ts
 *
 * These cover the pure block-arithmetic + status branching that decides whether
 * a player left `inDuel` on-chain (by a dropped/late Saigon VRF callback) can be
 * recovered via emergencyCancel (operator), forceClearInDuel (admin), or must
 * wait for the emergency timeout window. The chain I/O around this is the shell
 * in recover-stuck-duel.ts; only this decision is risk-bearing, so only this is
 * unit-tested.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuelStatus, decideRecoveryAction } from './recover-duel-decision.ts';

const base = {
  playerInDuel: true,
  duelStatus: DuelStatus.ACTIVE,
  currentBlock: 1_000n,
  createdBlock: 700n,
  emergencyTimeoutBlocks: 300n,
} as const;

test('player not flagged inDuel → noop (nothing to recover)', () => {
  const d = decideRecoveryAction({ ...base, playerInDuel: false });
  assert.equal(d.action, 'noop');
});

test('ACTIVE duel before the emergency timeout → wait with exact remaining blocks', () => {
  // unlock at 700 + 300 = 1000; current 999 → 1 block to go.
  const d = decideRecoveryAction({ ...base, currentBlock: 999n });
  assert.equal(d.action, 'wait');
  assert.equal(d.waitBlocks, 1n);
});

test('ACTIVE duel exactly at the unlock block → emergency-cancel', () => {
  const d = decideRecoveryAction({ ...base, currentBlock: 1_000n });
  assert.equal(d.action, 'emergency-cancel');
});

test('ACTIVE duel past the unlock block → emergency-cancel', () => {
  const d = decideRecoveryAction({ ...base, currentBlock: 5_000n });
  assert.equal(d.action, 'emergency-cancel');
  assert.equal(d.waitBlocks, undefined);
});

test('RESOLVED duel with a stale inDuel flag → force-clear (admin)', () => {
  const d = decideRecoveryAction({ ...base, duelStatus: DuelStatus.RESOLVED });
  assert.equal(d.action, 'force-clear');
});

test('CANCELLED duel with a stale inDuel flag → force-clear (admin)', () => {
  const d = decideRecoveryAction({ ...base, duelStatus: DuelStatus.CANCELLED });
  assert.equal(d.action, 'force-clear');
});

test('NONE status but inDuel flag set → manual (contract anomaly)', () => {
  const d = decideRecoveryAction({ ...base, duelStatus: DuelStatus.NONE });
  assert.equal(d.action, 'manual');
});
