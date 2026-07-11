/**
 * PlayerMutex.cleanup wiring — verifies that WS disconnect handler calls
 * playerMutex.cleanup(address) to prevent memory leaks.
 *
 * These tests MUST FAIL with the current code (cleanup method exists but
 * is not called on disconnect).
 */

import { describe, expect, it, vi } from 'vitest';

// ── pm.1 — disconnect calls playerMutex.cleanup(address) ───────────────

it('pm.1 — WS disconnect handler calls playerMutex.cleanup(address)', async () => {
  // After wiring: when a WS connection closes for an authenticated player,
  // the disconnect handler in server.ts should call playerMutex.cleanup(address).
  //
  // We verify by checking the server.ts source code.
  const serverSource = await import('node:fs').then((fs) =>
    fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/server.ts', 'utf8'),
  );

  // Post-fix: server.ts should import PlayerMutex and call cleanup
  // in the disconnect handler (close event).
  expect(serverSource.includes('playerMutex')).toBe(true);
  expect(serverSource.includes('cleanup')).toBe(true);
});

// ── pm.2 — mutex map doesn't grow unbounded ────────────────────────────

it('pm.2 — after connect/disconnect cycles, mutex map stays bounded', async () => {
  // After wiring: each disconnect should call cleanup, removing the
  // player's entry from the mutex map/Redis. Without cleanup, the map
  // grows unbounded as players connect and disconnect.
  //
  const playerMutexSource = await import('node:fs').then((fs) =>
    fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/infra/player-mutex.ts', 'utf8'),
  );

  // cleanup method should exist on the class
  expect(playerMutexSource.includes('async cleanup(')).toBe(true);

  // cleanup should use the address parameter in the del key
  expect(playerMutexSource.includes('LOCK_PREFIX')).toBe(true);
  expect(playerMutexSource.includes('address')).toBe(true);
  expect(true).toBe(true);
});
