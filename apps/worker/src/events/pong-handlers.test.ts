/**
 * pong-handlers.test.ts — T-M1 regression suite.
 *
 * @security Money path. These tests cover the `pong:game_over` reason field
 * plumbing: the reason from endGame() must reach the wire payload, not the
 * previously hardcoded 'points' literal.
 *
 * TDD: all tests were written (RED) before any production code changes.
 *
 * Test map:
 *   PH.1 — endGame('p1', 'time') sets state.lastEndReason === 'time'
 *   PH.3 — emitPongResolved with cached reason='time' → wire reason + finalReason
 *   PH.4 — emitPongResolved with cached reason='forfeit' → correct finalReason
 *   PH.5 — emitPongResolved cache miss → legacy fallback reason='points', no crash
 *   PH.7 — emitPongDrawDecided with cached reason='draw' → wire reason + finalReason
 *   PH.8 — emitPongDrawDecided cache miss → default fallback reason='draw'
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEndContext } from '../games/pong/game-manager.js';
import { PongGameManager } from '../games/pong/game-manager.js';
import { logger } from '../logger.js';
import { emitPongDrawDecided, emitPongResolved } from './pong-handlers.js';
import type { SkillDuelDrawDecidedArgs, SkillDuelResolvedArgs } from './types.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

beforeEach(() => {
  vi.mocked(logger.info).mockClear();
});

// ── Shared constants ──────────────────────────────────────────────────────────

const P1 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const P2 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
const DUEL_ID = 42n;
const REPLAY_HASH = '0xdeadbeef' as `0x${string}`;

// ── Mock factory helpers ──────────────────────────────────────────────────────

function makeSessions() {
  return {
    notifyPlayer: vi.fn(),
    notifyPlayers: vi.fn(),
    clearGameType: vi.fn(),
    markGameType: vi.fn(),
    get: vi.fn(),
  };
}

function makeDeliveryManager() {
  return {
    trackCritical: vi.fn(),
  };
}

function makeResolvedArgs(): SkillDuelResolvedArgs {
  return {
    duelId: DUEL_ID,
    winner: P1,
    replayHash: REPLAY_HASH,
    prize: 1000n,
    fee: 50n,
    gameType: 2,
  };
}

function makeDrawArgs(): SkillDuelDrawDecidedArgs {
  return {
    duelId: DUEL_ID,
    winner: 1,
    replayHash: REPLAY_HASH,
    gameType: 2,
    seed: 42n,
    prize: 1000n,
    fee: 50n,
  };
}

// ── PH.1: endGame sets lastEndReason on PongGameState ─────────────────────────

describe('PH.1 — endGame sets lastEndReason on state', () => {
  it("endGame(game, 'p1', 'time') sets state.lastEndReason === 'time'", () => {
    const manager = new PongGameManager();
    const game = manager.createGame({
      duelId: 1n,
      seed: 0,
      p1Address: P1,
      p2Address: P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: true,
    });

    // Must be null before endGame is called.
    expect(game.state.lastEndReason).toBeNull();

    manager.endGame(game, 'p1', 'time');

    expect(game.state.lastEndReason).toBe('time');
  });

  it("endGame with reason='forfeit' sets state.lastEndReason === 'forfeit'", () => {
    const manager = new PongGameManager();
    const game = manager.createGame({
      duelId: 2n,
      seed: 0,
      p1Address: P1,
      p2Address: P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: true,
    });

    manager.endGame(game, 'p2', 'forfeit');

    expect(game.state.lastEndReason).toBe('forfeit');
  });
});

// ── PH.3: emitPongResolved with cached reason='time' ─────────────────────────

describe("PH.3 — emitPongResolved with cached reason='time'", () => {
  it('delivers pong:game_over with reason=time and finalReason=Tiempo agotado', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    endedGames.set(DUEL_ID, { reason: 'time' });

    emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    expect(deliveryManager.trackCritical).toHaveBeenCalledTimes(2);
    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string; finalReason: string } },
    ];
    expect(msg.payload.reason).toBe('time');
    expect(msg.payload.finalReason).toBe('Tiempo agotado');
  });
});

// ── PH.4: emitPongResolved with cached reason='forfeit' ──────────────────────

describe("PH.4 — emitPongResolved with cached reason='forfeit'", () => {
  it('delivers pong:game_over with reason=forfeit and finalReason=Oponente abandonó', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    endedGames.set(DUEL_ID, { reason: 'forfeit' });

    emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string; finalReason: string } },
    ];
    expect(msg.payload.reason).toBe('forfeit');
    expect(msg.payload.finalReason).toBe('Oponente abandonó');
  });
});

// ── PH.5: emitPongResolved cache miss → legacy fallback ──────────────────────

describe('PH.5 — emitPongResolved cache miss', () => {
  it("falls back to reason='points' when endedGames cache is empty, no crash", () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    // Deliberately no entry for DUEL_ID.

    expect(() => {
      emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
        sessions: sessions as never,
        deliveryManager: deliveryManager as never,
        endedGames,
      });
    }).not.toThrow();

    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string } },
    ];
    expect(msg.payload.reason).toBe('points');
  });

  it("falls back to reason='points' when endedGames dep is absent (no cache at all)", () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();

    expect(() => {
      emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
        sessions: sessions as never,
        deliveryManager: deliveryManager as never,
        // endedGames intentionally omitted — tests optional-field path
      });
    }).not.toThrow();

    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string } },
    ];
    expect(msg.payload.reason).toBe('points');
  });
});

// ── PH.7: emitPongDrawDecided with cached reason='draw' ─────────────────────────────

describe("PH.7 — emitPongDrawDecided with cached reason='draw'", () => {
  it('delivers pong:game_over with reason=draw and finalReason=Empate', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    endedGames.set(DUEL_ID, { reason: 'draw' });

    emitPongDrawDecided(makeDrawArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    expect(deliveryManager.trackCritical).toHaveBeenCalledTimes(2);
    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string; finalReason: string; winner: 'p1' | 'p2' } },
    ];
    expect(msg.payload.winner).toBe('p1');
    expect(msg.payload.reason).toBe('draw');
    expect(msg.payload.finalReason).toBe('Empate');
  });
});

// ── PH.8: emitPongDrawDecided cache miss → default fallback ─────────────────────────

describe('PH.8 — emitPongDrawDecided cache miss', () => {
  it("falls back to reason='draw' when no cache entry, no crash", () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();

    expect(() => {
      emitPongDrawDecided(makeDrawArgs(), P1, P2, P1, {
        sessions: sessions as never,
        deliveryManager: deliveryManager as never,
        endedGames,
      });
    }).not.toThrow();

    const [, msg] = deliveryManager.trackCritical.mock.calls[0] as [
      unknown,
      { payload: { reason: string } },
    ];
    expect(msg.payload.reason).toBe('draw');
  });
});

// ── PH.9: Audit log emitted on resolved path with reasonSource ───────────────
// Regression for enterprise-review cross-model adversarial finding A1.

describe('PH.9 — emitPongResolved audit log', () => {
  function findEmitLog(calls: ReadonlyArray<readonly unknown[]>) {
    return calls.find((c) => c[0] === 'event:pong_resolved_emit') as
      | [string, Record<string, unknown>]
      | undefined;
  }

  it('logs pong_resolved_emit with reasonSource=cache_hit when cache has the reason', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    endedGames.set(DUEL_ID, { reason: 'time' });

    emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    const entry = findEmitLog(vi.mocked(logger.info).mock.calls);
    expect(entry).toBeDefined();
    expect(entry?.[1]).toMatchObject({
      action: 'pong_resolved_emit',
      duelId: DUEL_ID.toString(),
      winner: 'p1',
      reason: 'time',
      reasonSource: 'cache_hit',
    });
  });

  it('logs reasonSource=fallback_cache_miss when cache exists but is empty', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    // empty map — fallback path

    emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    const entry = findEmitLog(vi.mocked(logger.info).mock.calls);
    expect(entry?.[1]).toMatchObject({
      reason: 'points',
      reasonSource: 'fallback_cache_miss',
    });
  });

  it('logs reasonSource=fallback_no_cache when endedGames dep is absent', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();

    emitPongResolved(makeResolvedArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
    });

    const entry = findEmitLog(vi.mocked(logger.info).mock.calls);
    expect(entry?.[1]).toMatchObject({
      reason: 'points',
      reasonSource: 'fallback_no_cache',
    });
  });
});

// ── PH.10: Audit log emitted on draw path ────────────────────────────────────

describe('PH.10 — emitPongDrawDecided audit log', () => {
  it('logs pong_draw_decided_emit with reasonSource=cache_hit when cache has draw', () => {
    const sessions = makeSessions();
    const deliveryManager = makeDeliveryManager();
    const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();
    endedGames.set(DUEL_ID, { reason: 'draw' });

    emitPongDrawDecided(makeDrawArgs(), P1, P2, P1, {
      sessions: sessions as never,
      deliveryManager: deliveryManager as never,
      endedGames,
    });

    const entry = vi
      .mocked(logger.info)
      .mock.calls.find((c) => c[0] === 'event:pong_draw_decided_emit') as
      | [string, Record<string, unknown>]
      | undefined;
    expect(entry?.[1]).toMatchObject({
      action: 'pong_draw_decided_emit',
      duelId: DUEL_ID.toString(),
      reason: 'draw',
      reasonSource: 'cache_hit',
    });
  });
});
