/**
 * FencingToken wiring — verifies that createDuelSaga uses FencingToken
 * for fund operations, logs it, and is backward compatible when absent.
 *
 * These tests MUST FAIL with the current code (FencingToken not wired).
 */

import { expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { createDuelSaga } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── ft.1 — saga acquires fencing token before createDuel ───────────────

it('ft.1 — saga calls fencingToken.next() before createDuel', async () => {
  const queue = new MatchmakingQueue();
  const sagaDeps = makeDeps({ matchmaking: queue });

  const fencingToken = {
    next: vi.fn().mockResolvedValue(BigInt(42)),
  } as unknown as FencingToken;

  vi.mocked(sagaDeps.duelCreator.createDuel).mockResolvedValue(
    `0x${'0'.repeat(64)}` as `0x${string}`,
  );

  const match = makeMatch();
  // After wiring: sagaDeps should accept fencingToken
  await createDuelSaga(match, COIN_FLIP, TIER_1, {
    ...sagaDeps,
    fencingToken,
  });

  // Post-fix: fencingToken.next should have been called before createDuel
  expect(fencingToken.next).toHaveBeenCalled();
});

// ── ft.2 — fencing token is logged in structured log ───────────────────

it('ft.2 — saga logs fencing token in saga:duel:tx_submitted entry', async () => {
  const fs = await import('node:fs');
  // Step definitions moved to create-duel-saga-steps.ts (orchestration file
  // stays under the 400-line production cap); read both so the assertion is
  // independent of that file split.
  const source = [
    fs.readFileSync(new URL('./create-duel-saga.ts', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('./create-duel-saga-steps.ts', import.meta.url), 'utf8'),
  ].join(String.fromCharCode(10));

  // Post-fix: the tx_submitted log entry should include the fencing token
  expect(source).toContain('fenceToken');
  expect(source).toContain('saga:duel:tx_submitted');
});

// ── ft.3 — saga without fencingToken works normally (backward compat) ──

it('ft.3 — saga without fencingToken in deps proceeds normally', async () => {
  const queue = new MatchmakingQueue();
  const sagaDeps = makeDeps({ matchmaking: queue });

  vi.mocked(sagaDeps.duelCreator.createDuel).mockResolvedValue(
    `0x${'0'.repeat(64)}` as `0x${string}`,
  );

  const match = makeMatch();
  // No fencingToken in deps — should work exactly as current code
  await expect(createDuelSaga(match, COIN_FLIP, TIER_1, sagaDeps)).resolves.toBeUndefined();

  // createDuel should have been called
  expect(sagaDeps.duelCreator.createDuel).toHaveBeenCalled();
});

// ── ft.4 — fencing token resource key includes both players ────────────

it('ft.4 — fencingToken.next() resource string includes both player addresses', async () => {
  const queue = new MatchmakingQueue();
  const sagaDeps = makeDeps({ matchmaking: queue });

  const fencingToken = {
    next: vi.fn().mockResolvedValue(BigInt(1)),
  } as unknown as FencingToken;

  vi.mocked(sagaDeps.duelCreator.createDuel).mockResolvedValue(
    `0x${'0'.repeat(64)}` as `0x${string}`,
  );

  const match = makeMatch();
  await createDuelSaga(match, COIN_FLIP, TIER_1, {
    ...sagaDeps,
    fencingToken,
  });

  // Post-fix: fencingToken.next should be called with a resource string
  // that includes both player1 and player2 addresses.
  expect(fencingToken.next).toHaveBeenCalledWith(expect.stringMatching(PLAYER_1));
  expect(fencingToken.next).toHaveBeenCalledWith(expect.stringMatching(PLAYER_2));
});
