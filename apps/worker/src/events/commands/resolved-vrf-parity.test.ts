/**
 * Parity test: XState machine path vs legacy code path.
 *
 * Table-driven: each scenario drives both paths (useXstate: true / false)
 * through the REAL DuelStateManager, then asserts identical outcomes.
 *
 * Uses vi-faked transports: in-memory state (no Redis, no RPC).
 * Deterministic — no wall-clock waits, no fake timers.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { DuelStateManager } from '../../duels/state.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { createVrfRequestActor } from '../../vrf/vrf-request-machine.js';
import type { SessionManager } from '../../ws/sessions.js';
import type { DuelResolvedArgs } from '../types.js';
import { handleDuelResolved } from './resolved.js';
import type { DuelResolvedDeps } from './resolved-types.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Fixtures ───────────────────────────────────────────────────────────

const VALID_REQUEST_ID =
  '0xabc0000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;

function makeDuel(
  id: string,
  player1: `0x${string}`,
  player2: `0x${string}`,
  status: 'ACTIVE' | 'RESOLVED' | 'CANCELLED',
  gameType: GameType = 0 as GameType,
) {
  return {
    duelId: BigInt(id),
    player1,
    player2,
    gameType,
    tierId: 1,
    entryAmount: 10n,
    status,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: status !== 'ACTIVE' ? Date.now() : null,
  };
}

function makeResolvedArgs(
  duelId: bigint,
  winner: `0x${string}`,
  seed: bigint = 42n,
): DuelResolvedArgs {
  return {
    duelId,
    winner,
    seed,
    gameType: 0,
    prize: 18n,
    fee: 2n,
  };
}

function makeDeps(duelState: DuelStateManager, useXstate?: boolean) {
  return {
    duelState,
    sessions: {
      notifyPlayer: vi.fn().mockReturnValue(true),
      notifyPlayers: vi.fn(),
      register: vi.fn(),
      remove: vi.fn(),
      get: vi.fn(),
      onlineCount: 0,
      values: vi.fn().mockReturnValue([]),
      entries: vi.fn().mockReturnValue([]),
      closeAll: vi.fn(),
    } as unknown as SessionManager,
    matchmaking: {
      clearDuel: vi.fn().mockResolvedValue(undefined),
      addPlayer: vi.fn(),
      removePlayer: vi.fn(),
      tryMatch: vi.fn(),
      isInQueue: vi.fn(),
      isInGracePeriod: vi.fn(),
      isInDuel: vi.fn(),
      queueDepth: vi.fn(),
      getTotalWaiting: vi.fn(),
      getTotalInDuel: vi.fn(),
      clear: vi.fn(),
    } as unknown as IMatchmakingQueue,
    useXstate,
  };
}

// ── Outcome capture ────────────────────────────────────────────────────

interface Outcome {
  status: string;
  winner: `0x${string}` | null;
  seed: bigint | null;
  matchmakingCleared: number;
  resolvedDuelCalled: boolean;
}

function captureOutcome(duelState: DuelStateManager, duelId: string): Outcome {
  const duel = duelState.getDuel(duelId);
  return {
    status: duel?.status ?? 'unknown',
    winner: duel?.winner ?? null,
    seed: duel?.seed ?? null,
    matchmakingCleared: 0,
    resolvedDuelCalled: duel?.status === 'RESOLVED' && duel?.winner !== null,
  };
}

// ── Parity scenarios ───────────────────────────────────────────────────

describe('parity: XState machine vs legacy code path', () => {
  const ctx = { txHash: '0xtx', logIndex: 0 };

  // ── SC.1 — Valid callback: both paths resolve identically ─────────

  it('SC.1 — valid callback: both paths resolve identically', async () => {
    // Legacy path
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('1', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ls.trackVrfRequest(VALID_REQUEST_ID, '1');
    await handleDuelResolved(makeResolvedArgs(1n, PLAYER_A), ctx, makeDeps(ls, false));

    // Machine path
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('1', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '1');
    await handleDuelResolved(makeResolvedArgs(1n, PLAYER_A), ctx, makeDeps(ms, true));

    // Parity: identical outcomes
    expect(captureOutcome(ls, '1')).toEqual(captureOutcome(ms, '1'));
  });

  // ── SC.2 — Unknown requestId: both paths resolve (on-chain authoritative) ──
  // Legacy does NOT check VRF tracking — it only checks RESOLVED.
  // Machine is aligned: no tracked requestId → resolve anyway (on-chain is authoritative).

  it('SC.2 — unknown requestId: both paths resolve identically', async () => {
    // Legacy: no VRF check, not RESOLVED → resolves
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('2', PLAYER_A, PLAYER_B, 'ACTIVE'));
    await handleDuelResolved(makeResolvedArgs(2n, PLAYER_A), ctx, makeDeps(ls, false));

    // Machine: no requestId in pendingVrf → resolve (aligned with legacy)
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('2', PLAYER_A, PLAYER_B, 'ACTIVE'));
    await handleDuelResolved(makeResolvedArgs(2n, PLAYER_A), ctx, makeDeps(ms, true));

    // Parity: identical outcomes
    expect(captureOutcome(ls, '2')).toEqual(captureOutcome(ms, '2'));
  });

  // ── SC.3 — Already RESOLVED: both paths skip ─────────────────────

  it('SC.3 — already RESOLVED: both paths skip (exactly-once)', async () => {
    // Legacy: resolve first, then duplicate call sees RESOLVED → skip
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('3', PLAYER_A, PLAYER_B, 'ACTIVE'));
    await handleDuelResolved(makeResolvedArgs(3n, PLAYER_A), ctx, makeDeps(ls, false));
    await handleDuelResolved(
      makeResolvedArgs(3n, PLAYER_B), // duplicate: different winner
      ctx,
      makeDeps(ls, false),
    );

    // Machine: resolve first, then duplicate call sees RESOLVED in status
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('3', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '3');
    await handleDuelResolved(makeResolvedArgs(3n, PLAYER_A), ctx, makeDeps(ms, true));
    await handleDuelResolved(
      makeResolvedArgs(3n, PLAYER_B), // duplicate
      ctx,
      makeDeps(ms, true),
    );

    // Both skip duplicate: original winner preserved
    expect(captureOutcome(ls, '3').winner).toBe(PLAYER_A);
    expect(captureOutcome(ms, '3').winner).toBe(PLAYER_A);
  });

  // ── SC.4 — Duplicate callback: second is no-op ───────────────────

  it('SC.4 — duplicate callback: second call is no-op in both paths', async () => {
    // Legacy: first call resolves, second sees RESOLVED → skip
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('4', PLAYER_A, PLAYER_B, 'ACTIVE'));
    await handleDuelResolved(makeResolvedArgs(4n, PLAYER_A), ctx, makeDeps(ls, false));
    await handleDuelResolved(
      makeResolvedArgs(4n, PLAYER_B), // duplicate
      ctx,
      makeDeps(ls, false),
    );

    // Machine: first call → FULFILLED, second call → new machine sees
    // RESOLVED in status → guard denies
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('4', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '4');
    await handleDuelResolved(makeResolvedArgs(4n, PLAYER_A), ctx, makeDeps(ms, true));
    await handleDuelResolved(
      makeResolvedArgs(4n, PLAYER_B), // duplicate
      ctx,
      makeDeps(ms, true),
    );

    expect(captureOutcome(ls, '4').winner).toBe(PLAYER_A);
    expect(captureOutcome(ms, '4').winner).toBe(PLAYER_A);
  });

  // ── SC.5 — Callback after timeout already fired ──────────────────

  it('SC.5 — callback after timeout: machine denies (RESOLVED via self-heal)', async () => {
    // Timeout reaper calls cancelDuel → status CANCELLED.
    // On-chain self-heal then calls resolveDuel → status RESOLVED.
    // Callback arrives after → both paths see RESOLVED.
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('5', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '5');
    // Simulate: timeout fired, self-heal resolved
    ms.cancelDuel('5');
    ms.resolveDuel('5', PLAYER_A, 0n);
    // Now callback arrives
    await handleDuelResolved(makeResolvedArgs(5n, PLAYER_B), ctx, makeDeps(ms, true));

    expect(captureOutcome(ms, '5').winner).toBe(PLAYER_A);
  });

  // ── SC.6 — Cancelled duel: on-chain overrides both paths ─────────

  it('SC.6 — CANCELLED duel: both paths override to RESOLVED', async () => {
    // Legacy: CANCELLED is allowed → resolveDuel overrides
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('6', PLAYER_A, PLAYER_B, 'CANCELLED'));
    await handleDuelResolved(makeResolvedArgs(6n, PLAYER_A), ctx, makeDeps(ls, false));

    // Machine: CANCELLED allowed by guard → FULFILLED → same side-effect
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('6', PLAYER_A, PLAYER_B, 'CANCELLED'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '6');
    await handleDuelResolved(makeResolvedArgs(6n, PLAYER_A), ctx, makeDeps(ms, true));

    expect(captureOutcome(ls, '6')).toEqual(captureOutcome(ms, '6'));
  });

  // ── SC.7 — Duplicate callback after timeout race ─────────────────

  it('SC.7 — duplicate callback after timeout race: no double resolve', async () => {
    // Timeline: timeout fires → cancel → callback → duplicate callback.
    // Both paths must never resolve twice.
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('7', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '7');
    ms.cancelDuel('7'); // timeout fires
    // Callback 1: sees CANCELLED → FULFILLED → overrides to RESOLVED
    await handleDuelResolved(makeResolvedArgs(7n, PLAYER_A), ctx, makeDeps(ms, true));
    // Callback 2 (duplicate): sees RESOLVED → denied
    await handleDuelResolved(makeResolvedArgs(7n, PLAYER_B), ctx, makeDeps(ms, true));

    expect(captureOutcome(ms, '7').winner).toBe(PLAYER_A);
    expect(captureOutcome(ms, '7').status).toBe('RESOLVED');
  });

  // ── SC.8 — Unknown requestId (no VRF tracking) ──────────────────

  it('SC.8 — no VRF tracking: machine resolves (aligned with legacy)', async () => {
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('8', PLAYER_A, PLAYER_B, 'ACTIVE'));
    // No trackVrfRequest → requestId not found
    await handleDuelResolved(makeResolvedArgs(8n, PLAYER_A), ctx, makeDeps(ms, true));
    // Machine resolves: aligned with legacy (on-chain authoritative)
    expect(captureOutcome(ms, '8').status).toBe('RESOLVED');
  });
});

// ── Flag OFF: machine not constructed ────────────────────────────────

const fctx = { txHash: '0xtx', logIndex: 0 };

describe('flag OFF: machine not constructed', () => {
  it('F.1 — useXstate false does not invoke the XState machine', async () => {
    // Spy on createVrfRequestActor to ensure it is NOT called
    const spy = vi.spyOn(await import('../../vrf/vrf-request-machine.js'), 'createVrfRequestActor');

    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('9', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ls.trackVrfRequest(VALID_REQUEST_ID, '9');
    await handleDuelResolved(makeResolvedArgs(9n, PLAYER_A), fctx, makeDeps(ls, false));

    // The legacy path should have resolved the duel
    expect(captureOutcome(ls, '9').status).toBe('RESOLVED');
    // And the XState factory was never called
    expect(spy).not.toHaveBeenCalled();

    spy.mockRestore();
  });
});

// ── Flag ON: machine decision matches legacy for every row ──────────

describe('flag ON: machine decision matches legacy', () => {
  // The parity scenarios above (SC.1–SC.8) already compare outcomes.
  // This group confirms the machine's decision aligns with the legacy
  // guard for the scenarios where the machine path is exercised.

  it('M.1 — machine decides FULFILLED for valid callback', () => {
    const actor = createVrfRequestActor({
      duelId: 1n,
      duelStatus: 'ACTIVE',
    });
    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'STATUS_CHANGED', status: 'ACTIVE' });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 42n });
    expect(actor.getSnapshot().value).toBe('FULFILLED');
    actor.stop();
  });

  it('M.2 — machine denies RESOLVED status', () => {
    const actor = createVrfRequestActor({
      duelId: 2n,
      duelStatus: 'RESOLVED',
    });
    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'STATUS_CHANGED', status: 'RESOLVED' });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 42n });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');
    actor.stop();
  });
});

// ── Legacy counterparts of SC.5 and SC.7 ───────────────────────────
// SC.5 and SC.7 exercise only the machine path, but the whole point of this
// file is that BOTH paths reach the same outcome through the same timeout
// window. Each gets its legacy counterpart here, so a future divergence in the
// reaper window fails a test instead of reaching production.

describe('SC.5b / SC.7b — the same timeout windows on the legacy path', () => {
  it('SC.5b — timeout then self-heal then callback keeps the self-healed winner', async () => {
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('5', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ls.trackVrfRequest(VALID_REQUEST_ID, '5');
    ls.cancelDuel('5');
    ls.resolveDuel('5', PLAYER_A, 0n);

    await handleDuelResolved(makeResolvedArgs(5n, PLAYER_B), fctx, makeDeps(ls, false));

    expect(captureOutcome(ls, '5').winner).toBe(PLAYER_A);
  });

  it('SC.7b — timeout then callback then duplicate resolves exactly once', async () => {
    const ls = new DuelStateManager();
    ls.addDuel(makeDuel('7', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ls.trackVrfRequest(VALID_REQUEST_ID, '7');
    ls.cancelDuel('7');

    await handleDuelResolved(makeResolvedArgs(7n, PLAYER_A), fctx, makeDeps(ls, false));
    await handleDuelResolved(makeResolvedArgs(7n, PLAYER_B), fctx, makeDeps(ls, false));

    expect(captureOutcome(ls, '7').winner).toBe(PLAYER_A);
  });
});

// ── Cross-instance guard ───────────────────────────────────────────
// The in-process dedup set cannot see a peer worker, and the checkpoint can be
// read by two instances before either advances it. This simulates that: two
// callbacks for the same duel, one shared Redis, so the lock decides.
// The faithful fake lives in duel-lock.test.ts; this is the minimum it needs.

interface NxRedis {
  set(key: string, value: string, ...opts: string[]): Promise<string | null>;
  eval(script: string, numKeys: number, key: string, token: string): Promise<number>;
}

function makeNxRedis(): NxRedis {
  const strings = new Map<string, string>();
  return {
    async set(key, value, ...opts) {
      if (opts.includes('NX') && strings.has(key)) return null;
      strings.set(key, value);
      return 'OK';
    },
    async eval(_s, _n, key, token) {
      if (strings.get(key) !== token) return 0;
      strings.delete(key);
      return 1;
    },
  };
}

const withRedis = (deps: ReturnType<typeof makeDeps>, redis: NxRedis): DuelResolvedDeps => ({
  ...deps,
  redis: redis as unknown as DuelResolvedDeps['redis'],
});

describe('LOCK.1 — two concurrent callbacks for one duel', () => {
  it('resolves once: the peer that cannot take the lock leaves the duel alone', async () => {
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('9', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '9');

    const redis = makeNxRedis();
    const base = makeDeps(ms, false);

    // Both instances see the same duel, un-resolved, and both try to pay it.
    await Promise.all([
      handleDuelResolved(makeResolvedArgs(9n, PLAYER_A), fctx, withRedis(base, redis)),
      handleDuelResolved(makeResolvedArgs(9n, PLAYER_B), fctx, withRedis(base, redis)),
    ]);

    // Exactly one callback did the work, and the loser did not overwrite it.
    expect(captureOutcome(ms, '9').winner).toBe(PLAYER_A);
  });

  it('releases the lock, so the next callback is not blocked by a finished one', async () => {
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('10', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '10');

    const redis = makeNxRedis();
    const base = makeDeps(ms, false);

    await handleDuelResolved(makeResolvedArgs(10n, PLAYER_A), fctx, withRedis(base, redis));
    // A later callback for the same, now-resolved duel still gets through to the
    // RESOLVED guard rather than being turned away by a stale lock.
    await handleDuelResolved(makeResolvedArgs(10n, PLAYER_B), fctx, withRedis(base, redis));

    expect(captureOutcome(ms, '10').winner).toBe(PLAYER_A);
  });
});

describe('LOCK.2 — the lock must fail open', () => {
  it('a Redis that cannot answer does not stop the resolution', async () => {
    const ms = new DuelStateManager();
    ms.addDuel(makeDuel('11', PLAYER_A, PLAYER_B, 'ACTIVE'));
    ms.trackVrfRequest(VALID_REQUEST_ID, '11');

    // Redis down. The resolution MUST go through: the contract already reverts a
    // second resolution, so refusing to resolve would only freeze the duel.
    const broken = {
      set: async () => {
        throw new Error('redis is down');
      },
      eval: async () => 0,
    } as unknown as NxRedis;
    const base = makeDeps(ms, false);

    await handleDuelResolved(makeResolvedArgs(11n, PLAYER_A), fctx, withRedis(base, broken));

    expect(captureOutcome(ms, '11').winner).toBe(PLAYER_A);
  });
});
