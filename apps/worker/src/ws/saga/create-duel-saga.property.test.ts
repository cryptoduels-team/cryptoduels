/**
 * Invariant tests for `createDuelSaga` — executable §1.1-§1.4 of
 * `docs/constitutions/WS-SAGA-CONSTITUTION.md`.
 *
 * ADR-0036 rewrote the saga as a notification flow: the worker no longer submits
 * an on-chain transaction, so the old "createDuel error" generator no longer
 * exists as an input — the only failure source is the pre-flight inDuel check
 * (PlayerAlreadyInDuelError). Properties whose generator stopped affecting the
 * outcome became plain tests; the invariants themselves are unchanged:
 *
 *   INV-Atomicity        — both players end in pre-match state on any failure
 *   INV-Compensation     — every failure executes the full compensation pipeline
 *   INV-NoCrash          — the saga always resolves, never rejects
 *   INV-NotifyOrdering   — commit_required is the only pairing announcement;
 *                          duel:cancelled only on failure (the pending step
 *                          was removed — bot-consent-settlement-fix S2)
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { observeWideEvents } from '../../logger.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { createDuelSaga, type SagaDeps } from './create-duel-saga.js';

// ─── Shared fixtures ───────────────────────────────────────────────────

function makeMatch(
  p1 = PLAYER1,
  p2 = PLAYER2,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
): MatchResult {
  return { player1: p1, player2: p2, tierId, gameType };
}

type NotifyPlayersFn = SagaDeps['sessions']['notifyPlayers'];
type NotifyPlayerFn = SagaDeps['sessions']['notifyPlayer'];
type OnChainCheckFn = NonNullable<SagaDeps['onChainDuelCheck']>;
type BusEmitFn = (event: string, payload: Record<string, unknown>) => void;
type OnCompensationRequeueFn = (tierId: number, gameType: GameType) => void;

// Typed mock helper: collapses the repeated `vi.fn() as unknown as T` cast.
function mockFn<T>(impl?: ReturnType<typeof vi.fn>): T {
  return (impl ?? vi.fn()) as unknown as T;
}

interface MakeDepsOpts {
  readonly matchmaking?: IMatchmakingQueue;
  /** When true, the pre-flight check reports a player already inDuel: the saga fails. */
  readonly failCheck?: boolean;
  readonly notifyPlayers?: NotifyPlayersFn;
  readonly notifyPlayer?: NotifyPlayerFn;
  readonly bus?: { emit: BusEmitFn };
  readonly onCompensationRequeue?: OnCompensationRequeueFn;
}

function makeDeps(opts: MakeDepsOpts = {}): SagaDeps {
  const queue = opts.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    onChainDuelCheck: opts.failCheck ? ((async () => true) as OnChainCheckFn) : undefined,
    sessions: {
      notifyPlayers: opts.notifyPlayers ?? mockFn<NotifyPlayersFn>(),
      notifyPlayer: opts.notifyPlayer ?? mockFn<NotifyPlayerFn>(),
    },
    bus: opts.bus ?? { emit: mockFn<BusEmitFn>() },
    onCompensationRequeue: opts.onCompensationRequeue,
  };
}

// Wide-event capture for INV-NoCrash — observe log output without snapshotting.
const wideEvents: Array<{ level: string; action: string; fields: Record<string, unknown> }> = [];
let stopCapture: (() => void) | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  stopCapture?.();
  stopCapture = undefined;
  wideEvents.length = 0;
});

beforeEach(() => {});

// ─── INV-Atomicity ─────────────────────────────────────────────────────
// Constitution §1.1 — on ANY failure, both players end at !inDuel.
// Mutation kills: BlockStatement on `if (!p1Cleared)` / `if (!p2Cleared)`.

describe('INV-Atomicity — both players end in pre-match state on any failure', () => {
  it('check failure → both players cleared from inDuel and requeued', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue, failCheck: true });

    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    expect(await queue.isInDuel(PLAYER1)).toBe(false);
    expect(await queue.isInDuel(PLAYER2)).toBe(false);
    expect(await queue.isInQueue(PLAYER1)).toBe(true);
    expect(await queue.isInQueue(PLAYER2)).toBe(true);
  });
});

// ─── INV-Compensation ──────────────────────────────────────────────────
// Constitution §1.2 — every failure runs the full compensation pipeline.

describe('INV-Compensation — every failure executes the full compensation pipeline', () => {
  it('failure → notifyPlayers receives duel:cancelled (no match:pending step)', async () => {
    const notifyPlayers = vi.fn();
    const deps = makeDeps({
      failCheck: true,
      notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const types = notifyPlayers.mock.calls.map((c) => (c[1] as { type: string }).type);
    // bot-consent-settlement-fix S2: the pending step is gone; the failure
    // path announces the cancellation, never a pending pairing.
    expect(types.filter((t) => t === 'match:pending')).toHaveLength(0);
    expect(types.filter((t) => t === 'duel:cancelled')).toHaveLength(1);
  });

  it('failure → addPlayer attempted EXACTLY ONCE for each player', async () => {
    const queue = new MatchmakingQueue();
    const addSpy = vi.spyOn(queue, 'addPlayer');
    const deps = makeDeps({ matchmaking: queue, failCheck: true });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // Strict count (anti-pattern #8): a buggy retry loop that called
    // addPlayer twice for one player would pass `toContain` but fails
    // strict count. Compensation must call each player exactly once.
    expect(addSpy).toHaveBeenCalledTimes(2);
    const addressesCalled = addSpy.mock.calls.map((c) => c[0]);
    expect(addressesCalled).toContain(PLAYER1);
    expect(addressesCalled).toContain(PLAYER2);
  });
});

// ─── INV-NoCrash ───────────────────────────────────────────────────────
// Constitution §1.3 — saga NEVER propagates exceptions, even when ALL
// dependencies throw. The bot.ts caller never sees a rejection.
//
// REGRESSION P1.4 — a SYNC notify inside a step (match:pending, retired in
// bot-consent-settlement-fix S2) used to run outside the engine's try block;
// a throwing notify (closed sockets, OOM in JSON.stringify) crashed the saga
// before any later step ran. The engine now owns every notify inside a step.
// This property keeps the crash-free guarantee pinned against future sync
// notifies added OUTSIDE steps.

describe('INV-NoCrash — saga always resolves, never rejects', () => {
  // numRuns deliberately low: each run triggers real linear backoff
  // (100ms + 200ms) inside clearDuelWithRetry × 2 players.
  it('failing check + every compensation step throws → saga still resolves', {
    timeout: 30_000,
  }, async () => {
    wideEvents.length = 0;
    stopCapture = observeWideEvents((e) =>
      wideEvents.push({ level: e.level, action: e.action, fields: e.fields ?? {} }),
    );

    const brokenQueue = {
      clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
      addPlayer: vi.fn().mockRejectedValue(new Error('Redis down')),
      isInDuel: vi.fn().mockResolvedValue(false),
      isInQueue: vi.fn().mockResolvedValue(false),
    } as unknown as IMatchmakingQueue;

    const brokenNotify = vi.fn().mockImplementation(() => {
      throw new Error('sessions broken');
    });
    const brokenBus = {
      emit: vi.fn().mockImplementation(() => {
        throw new Error('bus broken');
      }),
    };

    const deps = makeDeps({
      matchmaking: brokenQueue,
      failCheck: true,
      notifyPlayers: mockFn<NotifyPlayersFn>(brokenNotify),
      bus: brokenBus,
    });

    await expect(createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();

    // Pin the regression: the broken notify must surface somewhere in the
    // wide events (compensation/step error), never as a silent swallow that
    // would let "always resolves" hide a data loss.
    const sagaFailed = wideEvents.find(
      (e) => e.action === 'saga:duel:create' && e.level === 'error',
    );
    expect(sagaFailed).toBeDefined();
    expect(sagaFailed!.fields).toMatchObject({
      outcome: 'error',
    });
  });
});

// ─── INV-NotifyOrdering ────────────────────────────────────────────────
// Constitution §1.4 — match:pending precedes match:commit; duel:cancelled
// only emitted on the failure path, always AFTER match:pending in time.

describe('INV-NotifyOrdering — commit_required is the only pairing announcement; duel:cancelled only on failure', () => {
  it('SUCCESS path: commit_required to each player, no pending announcement', async () => {
    const notifyPlayers = vi.fn();
    const notifyPlayer = vi.fn();
    const deps = makeDeps({
      notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
      notifyPlayer: mockFn<NotifyPlayerFn>(notifyPlayer),
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const pendingTypes = notifyPlayers.mock.calls.map((c) => (c[1] as { type: string }).type);
    expect(pendingTypes).not.toContain('match:pending');
    expect(pendingTypes).not.toContain('duel:cancelled');

    // Each player gets commit_required with the OTHER address as opponent.
    const commitCalls = notifyPlayer.mock.calls.filter(
      (c) => (c[1] as { type: string }).type === 'match:commit_required',
    );
    expect(commitCalls).toHaveLength(2);
    const [first, second] = commitCalls;
    expect(first[0]).toBe(PLAYER1);
    expect((first[1] as { payload: { opponent: string } }).payload.opponent).toBe(PLAYER2);
    expect(second[0]).toBe(PLAYER2);
    expect((second[1] as { payload: { opponent: string } }).payload.opponent).toBe(PLAYER1);
  });

  it('FAILURE path: duel:cancelled arrives, no pending announcement preceded it', async () => {
    const notifyPlayers = vi.fn();
    const deps = makeDeps({
      failCheck: true,
      notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const calls = notifyPlayers.mock.calls;
    const pendingIdx = calls.findIndex((c) => (c[1] as { type: string }).type === 'match:pending');
    const cancelledIdx = calls.findIndex(
      (c) => (c[1] as { type: string }).type === 'duel:cancelled',
    );

    expect(pendingIdx).toBe(-1); // no pending announcement exists anymore
    expect(cancelledIdx).toBeGreaterThanOrEqual(0);
  });
});
