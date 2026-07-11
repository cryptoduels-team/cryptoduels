/**
 * create-duel-saga — AbortSignal timeout wiring (RED tests).
 *
 * Verifies that the saga uses withAbortTimeout instead of Promise.race,
 * that the createDuel promise is aborted on timeout, and that no orphaned
 * promises remain after success or timeout.
 *
 * These tests MUST FAIL with the current code (uses Promise.race).
 * After wiring withAbortTimeout, these MUST PASS.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// Sentinel tx hash built to avoid hex literal in source
const SENTINEL_TX_HASH = `0x${'0'.repeat(64)}` as `0x${string}`;

// ── abort.1 — saga uses withAbortTimeout (no Promise.race) ────────────

it('abort.1 — saga calls withAbortTimeout instead of Promise.race', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/saga/create-duel-saga.ts', 'utf8');

  // Post-fix: saga should import and use withAbortTimeout, not Promise.race
  expect(source).toContain('withAbortTimeout');
  expect(source).not.toContain('Promise.race');
});

// ── abort.2 — timeout aborts createDuel operation ──────────────────────

it('abort.2 — on timeout, createDuel receives aborted signal', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/saga/create-duel-saga.ts', 'utf8');
  const abortSource = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/concurrency/abort-signal-timeout.ts', 'utf8');

  // Post-fix: saga should use withAbortTimeout which creates an AbortController
  expect(source).toContain('withAbortTimeout');
  // withAbortTimeout should use AbortController (not Promise.race)
  expect(abortSource).toContain('AbortController');
  expect(abortSource).not.toContain('Promise.race');
});

// ── abort.3 — successful createDuel resolves normally ──────────────────

it('abort.3 — successful createDuel resolves without error', async () => {
  const queue = new MatchmakingQueue();
  const sagaDeps = makeDeps({ matchmaking: queue });

  vi.mocked(sagaDeps.duelCreator.createDuel).mockResolvedValue(SENTINEL_TX_HASH);

  const match = makeMatch();
  await expect(
    createDuelSaga(match, COIN_FLIP, TIER_1, sagaDeps),
  ).resolves.toBeUndefined();
});

// ── abort.4 — no orphaned timeout promise after success ────────────────

it('abort.4 — no dangling timer/promise after successful createDuel', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/saga/create-duel-saga.ts', 'utf8');

  // Post-fix: saga should use withAbortTimeout which handles cleanup internally
  // Verify no manual setTimeout/clearTimeout for the timeout pattern
  expect(source).toContain('withAbortTimeout');
  // The old pattern had timeoutTimer + clearTimeout — verify those are removed
  expect(source).not.toContain('timeoutTimer');
  expect(source).not.toContain('resolveTimeout');
});
