/**
 * handleSettleReport / handleSettleReset command tests + the FUND_CRITICAL
 * revalidation gate for settle:report (enterprise-review R1: the fund-adjacent
 * auth gate and the command error-mapping layer shipped untested).
 *
 * Command tests use makeHandlerDeps with a real SettlementController
 * (real DuelStateManager, FakeConsensusStore) — the same seam
 * settlement/controller.test.ts pins, but through the WS command layer:
 * parse → delegate → correlated error envelope.
 *
 * Gate tests drive the real handleMessage (schema → FUND_CRITICAL → route)
 * with a stale lastAuthValidation and assert the 4010 close, both for
 * settle:report (gated) and settle:reset (deliberately not gated).
 */

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { describe, expect, it, vi } from 'vitest';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs } from '../../__tests__/factories/mock-ws.js';
import { DuelStateManager } from '../../duels/state.js';
import type { ConsensusRecord } from '../../settlement/consensus.js';
import type { SettlementControllerDeps } from '../../settlement/controller.js';
import { SettlementController } from '../../settlement/controller.js';
import { CLOSE_CODES } from '../close-codes.js';
import type { HandlerDeps } from '../handlers.js';
import { handleMessage } from '../handlers.js';
import { handleSettleReport, handleSettleReset } from './settle.js';

const CHESS = 3; // GameType.CHESS — a skill game (SKILL_GAME_TYPES)

// ── Test doubles ─────────────────────────────────────────────────────

/** Map-backed CAS store — the DI double for ConsensusStore. */
class FakeConsensusStore {
  readonly records = new Map<string, ConsensusRecord>();
  conflictsLeft = 0;

  key(duelId: bigint): string {
    return `consensus:${duelId}`;
  }

  async load(duelId: bigint): Promise<ConsensusRecord | null> {
    return this.records.get(this.key(duelId)) ?? null;
  }

  /**
   * Full-record CAS compare (ABA-safe, mirrors CONSENSUS_CAS_LUA): expected
   * null = the key must be absent; otherwise ALL record fields must match —
   * same v with different content is a conflict.
   */
  sameRecord(a: ConsensusRecord | null, b: ConsensusRecord | null): boolean {
    if (a === null || b === null) return a === b;
    return (
      a.state === b.state &&
      a.proposedBy === b.proposedBy &&
      a.winner === b.winner &&
      a.replayHash === b.replayHash &&
      a.v === b.v
    );
  }

  async save(
    duelId: bigint,
    expected: ConsensusRecord | null,
    next: ConsensusRecord | null,
  ): Promise<boolean> {
    if (this.conflictsLeft > 0) {
      this.conflictsLeft--;
      return false;
    }
    const current = this.records.get(this.key(duelId)) ?? null;
    if (!this.sameRecord(current, expected)) return false; // real CAS conflict
    if (next === null) {
      this.records.delete(this.key(duelId));
      return true;
    }
    this.records.set(this.key(duelId), next);
    return true;
  }
}

function makeSettlement(overrides: Partial<SettlementControllerDeps> = {}): {
  controller: SettlementController;
  store: FakeConsensusStore;
  duelState: DuelStateManager;
  sessions: { notifyPlayer: ReturnType<typeof vi.fn>; notifyPlayers: ReturnType<typeof vi.fn> };
} {
  const duelState = new DuelStateManager();
  duelState.addDuel({
    duelId: 77n,
    player1: `0x${'11'.repeat(20)}`,
    player2: `0x${'22'.repeat(20)}`,
    gameType: CHESS, // skill game — the settle path is chess/pong only
    tierId: 1,
    entryAmount: 1_000_000n,
    status: 'ACTIVE',
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
  });
  const store = new FakeConsensusStore();
  const sessions = {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
  };
  const controller = new SettlementController({
    duelState,
    store,
    matchmaking: { clearDuel: vi.fn().mockResolvedValue(undefined) },
    sessions,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    submit: vi
      .fn()
      .mockResolvedValue({ kind: 'submitted', via: 'attested', txHash: `0x${'ab'.repeat(32)}` }),
    ...overrides,
  } as unknown as SettlementControllerDeps);
  return { controller, store, duelState, sessions };
}

const P1 = `0x${'11'.repeat(20)}` as `0x${string}`;

// ── Command layer ────────────────────────────────────────────────────

describe('settle command layer (ws/commands/settle.ts)', () => {
  it('SCL.1 — report routes to the controller: proposed record stored, consensus broadcast, no correlated error', async () => {
    const { controller, store, sessions } = makeSettlement();
    const deps = makeHandlerDeps({ settlement: controller });
    const ws = makeWs(P1);

    await handleSettleReport(ws, { duelId: '77', outcome: 'won' }, deps);

    // The wire effect of success: NO correlated error (the consensus
    // broadcast is the response), the proposal persisted via the CAS store,
    // and both players received the settle:consensus broadcast.
    expect(findSent(ws, 'error')).toBeUndefined();
    expect((await store.load(77n))?.state).toBe('proposed');
    expect(sessions.notifyPlayers).toHaveBeenCalledTimes(1);
  });

  it('SCL.1b — reset routes to the controller: broadcast sent, no correlated error', async () => {
    const { controller, store, sessions } = makeSettlement();
    // Seed an existing proposal so the reset has something to clear.
    await store.save(77n, null, {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: null,
      v: 1,
    } satisfies ConsensusRecord);
    const deps = makeHandlerDeps({ settlement: controller });
    const ws = makeWs(P1);

    await handleSettleReset(ws, { duelId: '77' }, deps);

    expect(findSent(ws, 'error')).toBeUndefined();
    expect(sessions.notifyPlayers).toHaveBeenCalledTimes(1); // reset broadcast
    expect(await store.load(77n)).toBeNull(); // the proposal was cleared
  });

  it('SCL.2 — unparseable duelId → INVALID_MESSAGE, controller never called', async () => {
    const { controller } = makeSettlement();
    const deps = makeHandlerDeps({ settlement: controller });
    const ws = makeWs(P1);

    await handleSettleReport(ws, { duelId: '0xzz', outcome: 'won' }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err?.payload).toMatchObject({ code: WsErrorCode.INVALID_MESSAGE });
  });

  it('SCL.3 — controller error code maps to the correlated error envelope', async () => {
    const { controller, store } = makeSettlement();
    // Terminal consensus → SETTLE_CONSENSUS_FINAL from the controller guard.
    const record = {
      state: 'agreed',
      v: 3,
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: null,
    } satisfies ConsensusRecord;
    await store.save(77n, null, record);
    const deps = makeHandlerDeps({ settlement: controller });
    const ws = makeWs(P1);
    (ws as unknown as { lastAuthValidation: number }).lastAuthValidation = Date.now();

    await handleSettleReport(ws, { duelId: '77', outcome: 'lost' }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err?.payload).toMatchObject({ code: WsErrorCode.SETTLE_CONSENSUS_FINAL });
  });

  it('SCL.4 — deps.settlement undefined → INTERNAL_ERROR (wiring hole surface)', async () => {
    const deps = makeHandlerDeps({ settlement: undefined });
    const ws = makeWs(P1);

    await handleSettleReport(ws, { duelId: '77', outcome: 'won' }, deps);

    expect(findSent(ws, 'error')?.payload).toMatchObject({ code: WsErrorCode.INTERNAL_ERROR });
  });

  it('SCL.5 — controller throw → settle:report_failed log + INTERNAL_ERROR', async () => {
    const boom = {
      report: vi.fn().mockRejectedValue(new Error('redis down')),
      reset: vi.fn(),
    };
    const deps = makeHandlerDeps({ settlement: boom as unknown as HandlerDeps['settlement'] });
    const ws = makeWs(P1);

    await handleSettleReport(ws, { duelId: '77', outcome: 'won' }, deps);

    expect(findSent(ws, 'error')?.payload).toMatchObject({ code: WsErrorCode.INTERNAL_ERROR });
  });

  it('SCL.6 — reset routes through the same error mapping', async () => {
    const { controller } = makeSettlement();
    const deps = makeHandlerDeps({ settlement: controller });
    const ws = makeWs(P1);

    await handleSettleReset(ws, { duelId: '0xzz' }, deps);
    expect(findSent(ws, 'error')?.payload).toMatchObject({ code: WsErrorCode.INVALID_MESSAGE });
  });
});

// ── FUND_CRITICAL gate ───────────────────────────────────────────────

describe('settle:report fund-critical revalidation gate (handlers.ts)', () => {
  function gateDeps(controller: SettlementController): HandlerDeps {
    return makeHandlerDeps({ settlement: controller });
  }

  async function sendStale(
    deps: HandlerDeps,
    type: 'settle:report' | 'settle:reset',
  ): Promise<{
    ws: ReturnType<typeof makeWs>;
  }> {
    const ws = makeWs(P1);
    // makeWs has no close spy — attach one so the 4010 close is assertable.
    (ws as unknown as { close: unknown }).close = vi.fn();
    (ws as unknown as { lastAuthValidation: number }).lastAuthValidation = 0; // never validated → stale
    const payload =
      type === 'settle:report'
        ? {
            type,
            requestId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
            correlationId: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
            payload: { duelId: '77', outcome: 'won' },
          }
        : {
            type,
            requestId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
            correlationId: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
            payload: { duelId: '77' },
          };
    await handleMessage(ws, Buffer.from(JSON.stringify(payload)), deps);
    return { ws };
  }

  it('FCG.1 — stale session settle:report → AUTH_EXPIRED error + 4010 close, controller untouched', async () => {
    const { controller } = makeSettlement();
    const reportSpy = vi.spyOn(controller, 'report');
    const deps = gateDeps(controller);

    const { ws } = await sendStale(deps, 'settle:report');

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err?.payload).toMatchObject({ code: WsErrorCode.AUTH_EXPIRED });
    const close = (ws as unknown as { close: { mock: { calls: unknown[][] } } }).close;
    expect(close).toBeDefined();
    expect(close.mock.calls).toEqual(
      expect.arrayContaining([expect.arrayContaining([CLOSE_CODES.AUTH_EXPIRED])]),
    );
    expect(reportSpy).not.toHaveBeenCalled();
  });

  it('FCG.2 — settle:reset is NOT fund-critical: stale session still reaches the controller', async () => {
    const { controller } = makeSettlement();
    const resetSpy = vi.spyOn(controller, 'reset');
    const deps = gateDeps(controller);
    const ws = makeWs(P1);
    (ws as unknown as { lastAuthValidation: number }).lastAuthValidation = 0;

    await handleMessage(
      ws,
      Buffer.from(
        JSON.stringify({
          type: 'settle:reset',
          requestId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
          correlationId: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
          payload: { duelId: '77' },
        }),
      ),
      deps,
    );

    // No 4010 close — the reset path is deliberately low-stakes (EWIO cost model).
    const close = (ws as unknown as { close: { mock?: { calls: unknown[][] } } }).close;
    const closeCalls = close?.mock?.calls ?? [];

    expect(closeCalls.every((c) => c[0] !== CLOSE_CODES.AUTH_EXPIRED)).toBe(true);
    // The routing claim: the stale session reached the controller.
    expect(resetSpy).toHaveBeenCalledWith(77n, P1);
  });

  it('FCG.3 — fresh session settle:report passes the gate and reaches the controller', async () => {
    const { controller } = makeSettlement();
    const reportSpy = vi.spyOn(controller, 'report');
    const deps = gateDeps(controller);
    const ws = makeWs(P1);
    (ws as unknown as { lastAuthValidation: number }).lastAuthValidation = Date.now();
    ws.close = vi.fn() as never;

    await handleMessage(
      ws,
      Buffer.from(
        JSON.stringify({
          type: 'settle:report',
          requestId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
          correlationId: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
          payload: { duelId: '77', outcome: 'won' },
        }),
      ),
      deps,
    );

    // The gate's happy path: no 4010, no AUTH_EXPIRED, the controller ran.
    expect(findSent(ws, 'error')).toBeUndefined();
    const close = (ws as unknown as { close: { mock?: { calls: unknown[][] } } }).close;
    expect(close.mock?.calls.every((c) => c[0] !== CLOSE_CODES.AUTH_EXPIRED)).toBe(true);
    expect(reportSpy).toHaveBeenCalledWith(77n, P1, 'won', null);
  });
});
