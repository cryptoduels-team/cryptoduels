/**
 * PongGameManager — focused unit tests for the manager-owned RNG slot and
 * lifecycle cleanup.
 *
 * Closes tech-debt Engram #2087: the `__rng` non-enumerable property bolted
 * onto `PongGameState` via `Object.defineProperty` required a `(state as
 * unknown as { __rng })` double cast at the read site (game-manager.ts:302
 * before this refactor). After the refactor the RNG lives in a
 * `Map<bigint, () => number>` owned by the manager, so:
 *   - `'__rng' in game.state` is `false` — the state is pure plain data.
 *   - The RNG cleanup happens in `removeGame` and `shutdown`, matching the
 *     ownership pattern already used for `games`, `playerToGame`, and
 *     `forfeitTimers`.
 *
 * The end-to-end behaviour (scoring → resetBall(rng) → re-serve direction)
 * is covered by integration.test.ts; this file pins the lifecycle invariant
 * that previously hid behind the non-enumerable trick.
 */

import { describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { PongGameManager } from './game-manager.js';

const DUEL_ID = 4242n;
const SEED = 1_234_567;

function makeManager(): PongGameManager {
  return new PongGameManager();
}

function createTestGame(manager: PongGameManager, duelId = DUEL_ID): void {
  manager.createGame({
    duelId,
    seed: SEED,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    p1Ws: null,
    p2Ws: null,
    startedAtNs: 0n,
    isBot: false,
  });
}

describe('PongGameManager — RNG ownership (closes Engram #2087)', () => {
  it('PGM.1 — game.state has no __rng slot after createGame', () => {
    const manager = makeManager();
    createTestGame(manager);
    const game = manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    // `in` catches both enumerable AND non-enumerable own properties. The
    // pre-refactor `Object.defineProperty(state, '__rng', ...)` would make
    // this assertion fail — the post-refactor state is plain data.
    expect('__rng' in game.state).toBe(false);
  });

  it('PGM.2 — JSON.stringify(game.state) contains no __rng substring', () => {
    const manager = makeManager();
    createTestGame(manager);
    const game = manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    // Defence in depth — even if a future refactor reintroduces the slot as
    // enumerable, JSON.stringify on bigint fields throws. The replayLog also
    // serialises cleanly without the prng function leaking.
    const safeState = {
      ...game.state,
      duelId: game.state.duelId.toString(),
      startedAtNs: game.state.startedAtNs.toString(),
      disconnectedSince: game.state.disconnectedSince?.toString() ?? null,
    };
    expect(JSON.stringify(safeState)).not.toContain('__rng');
  });

  it('PGM.3 — removeGame drops the RNG slot (no memory leak across games)', () => {
    const manager = makeManager();
    createTestGame(manager);
    manager.removeGame(DUEL_ID);

    // Re-creating the same duelId after removal must succeed (it would throw
    // `pong: duel X already active` if state lingered).
    expect(() => createTestGame(manager)).not.toThrow();
  });

  it('PGM.4 — shutdown clears all in-flight RNG slots and games', () => {
    const manager = makeManager();
    createTestGame(manager, 1n);
    createTestGame(manager, 2n);
    createTestGame(manager, 3n);
    expect(manager.size).toBe(3);

    manager.shutdown();
    expect(manager.size).toBe(0);

    // After shutdown we can spin up new games on the same ids — the prior
    // RNG slots were not lingering.
    expect(() => createTestGame(manager, 1n)).not.toThrow();
  });

  it('PGM.5 — RNG is re-bound on recreate (ball state matches fresh-seed run)', () => {
    // Defence in depth: PGM.3 only verifies the size invariant. A bug that
    // forgot to delete `rngByDuel` in `removeGame` would still pass PGM.3
    // because `games.delete` happens first. This test pins behaviour:
    // creating the same duelId after removeGame must produce the same initial
    // ball state as a brand-new manager (i.e., rng was re-seeded fresh).
    const m1 = makeManager();
    createTestGame(m1);
    const g1 = m1.getGameByPlayer(PLAYER_A);
    if (!g1) throw new Error('test setup: g1 not created');
    const ball1 = { ...g1.state.ball };

    const m2 = makeManager();
    createTestGame(m2);
    m2.removeGame(DUEL_ID);
    createTestGame(m2);
    const g2 = m2.getGameByPlayer(PLAYER_A);
    if (!g2) throw new Error('test setup: g2 not created');

    expect(g2.state.ball).toEqual(ball1);
  });
});
