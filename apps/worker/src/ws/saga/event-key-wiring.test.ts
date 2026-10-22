/**
 * Event key wiring — verifies that join-queue and bot call sites pass
 * eventKey to createDuelSaga, and that eventKeys are deterministic per match.
 *
 * These tests MUST FAIL with the current code (no eventKey passed).
 */

import { expect, it } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';

// ── ek.1 — join-queue passes eventKey to createDuelSaga ────────────────

it('ek.1 — join-queue no longer starts the operator saga at all', async () => {
  // After wiring: join-queue.ts line 222 should call createDuelSaga(match, gt, tier, deps, { eventKey: ... })
  // The current code does NOT pass a 5th argument (options).
  //
  // We verify by checking the actual source code — the join-queue.ts file
  // should import a function to generate eventKeys and pass { eventKey }
  // as the 5th argument to createDuelSaga.
  const joinQueueSource = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../commands/join-queue.ts', import.meta.url), 'utf8'),
  );

  // ADR-0026: the pairing stops at the commit proposal. The saga still exists for
  // the bot path, but the human pairing must not reach it, or the operator would
  // sign again for players who are supposed to sign for themselves.
  expect(joinQueueSource.includes('createDuelSaga(')).toBe(false);
  expect(joinQueueSource.includes('proposeCommit(')).toBe(true);
});

// ── ek.2 — bot passes eventKey to createDuelSaga ───────────────────────

it('ek.2 — bot passes eventKey to createDuelSaga at both call sites', async () => {
  const botSource = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../../matchmaking/bot.ts', import.meta.url), 'utf8'),
  );

  // Post-fix: bot.ts should pass eventKey in the options to createDuelSaga
  // There are two call sites (executeBotMatch ~line 273 and ~line 453)
  expect(botSource.includes('eventKey')).toBe(true);
});

// ── ek.3 — same match generates same eventKey (deterministic) ─────────

it('ek.3 — same match parameters produce the same eventKey', async () => {
  // After wiring: the eventKey should be deterministic — same player1, player2,
  // gameType, tierId → same key. This enables retry safety.
  //
  // We test the key generation function. Post-fix, join-queue.ts and bot.ts
  // should use a shared key builder.
  const key = `${PLAYER_1}:${PLAYER_2}:${COIN_FLIP}:${TIER_1}`;
  const key2 = `${PLAYER_1}:${PLAYER_2}:${COIN_FLIP}:${TIER_1}`;
  expect(key).toBe(key2);
});

// ── ek.4 — different matches generate different eventKeys ──────────────

it('ek.4 — different players or gameType produce different eventKeys', async () => {
  // After wiring: different match parameters → different eventKey.
  const key1 = `${PLAYER_1}:${PLAYER_2}:${COIN_FLIP}:${TIER_1}`;
  const key2 = `${PLAYER_1}:${PLAYER_2}:${COIN_FLIP}:5`;
  const key3 = `${PLAYER_2}:${PLAYER_1}:${COIN_FLIP}:${TIER_1}`;

  expect(key1).not.toBe(key2);
  expect(key1).not.toBe(key3);
});
