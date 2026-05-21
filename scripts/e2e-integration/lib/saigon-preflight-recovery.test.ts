/**
 * Unit tests for the stuck-fixture recovery planning logic.
 *
 * Run: pnpm exec tsx --test scripts/e2e-integration/lib/saigon-preflight-recovery.test.ts
 *
 * Only the pure planning (which duels to recover, deduped) is unit-tested; the
 * on-chain execution is a thin shell over decideRecoveryAction + emergencyCancel.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planStuckDuelIds } from './saigon-preflight-recovery.ts';

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;

test('no stuck players → no duels to recover', () => {
  const ids = planStuckDuelIds([
    { address: A, inDuel: false, lastActiveDuelId: 0n },
    { address: B, inDuel: false, lastActiveDuelId: 0n },
  ]);
  assert.deepEqual(ids, []);
});

test('two players stuck in the SAME duel → that duel once (deduped)', () => {
  const ids = planStuckDuelIds([
    { address: A, inDuel: true, lastActiveDuelId: 161n },
    { address: B, inDuel: true, lastActiveDuelId: 161n },
  ]);
  assert.deepEqual(ids, [161n]);
});

test('players stuck in DIFFERENT duels → both ids', () => {
  const ids = planStuckDuelIds([
    { address: A, inDuel: true, lastActiveDuelId: 161n },
    { address: B, inDuel: true, lastActiveDuelId: 162n },
  ]);
  assert.deepEqual([...ids].sort(), [161n, 162n]);
});

test('a stuck player with lastActiveDuelId 0 is excluded (cannot recover by id — anomaly)', () => {
  const ids = planStuckDuelIds([
    { address: A, inDuel: true, lastActiveDuelId: 0n },
    { address: B, inDuel: false, lastActiveDuelId: 0n },
  ]);
  assert.deepEqual(ids, []);
});

test('only stuck players contribute (free player ignored)', () => {
  const ids = planStuckDuelIds([
    { address: A, inDuel: true, lastActiveDuelId: 200n },
    { address: B, inDuel: false, lastActiveDuelId: 199n },
  ]);
  assert.deepEqual(ids, [200n]);
});
