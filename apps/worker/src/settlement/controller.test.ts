/**
 * TDD for the settlement consensus controller (T2).
 *
 * odd/tasks/permissionless-settlement.md TDD item (c): a disagreement
 * (winner mismatch OR dispute) triggers the VOID PATH — worker state
 * CANCELLED, VRF tracking cleared, matchmaking cleared, `duel:force_cancelled`
 * (reason `dispute`) + `settle:consensus` disagreed broadcast to both players,
 * and NO settlement submission. The refund/no-fee semantics are the on-chain
 * `cancelDuel`/expire ladder (full refund, no fee) — no new on-chain state.
 *
 * The store is a DI double (Map-backed, CAS semantics); DuelStateManager is
 * real (in-memory) and the void path reuses the real `clearMatchmaking`
 * helper, so the test pins the actual reuse, not a re-implementation.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { describe, expect, it, vi } from 'vitest';
import type { WorkerDuel } from '../duels/state.js';
import { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import type { ConsensusRecord } from './consensus.js';
import { SettlementController, type SettlementControllerDeps } from './controller.js';

const P1 = `0x${'11'.repeat(20)}` as const;
const P2 = `0x${'22'.repeat(20)}` as const;
const P3 = `0x${'33'.repeat(20)}` as const;
const DUEL_ID = 77n;

/** Map-backed CAS store — the DI double for ConsensusStore. */
class FakeConsensusStore {
  readonly records = new Map<string, ConsensusRecord>();
  /** Force N CAS failures (conflicts) before succeeding — pins the retry loop. */
  conflictsLeft = 0;

  key(duelId: bigint): string {
    return `consensus:${duelId}`;
  }

  async load(duelId: bigint): Promise<ConsensusRecord | null> {
    const rec = this.records.get(this.key(duelId));
    return rec === undefined ? null : { ...rec };
  }

  async save(
    duelId: bigint,
    expected: ConsensusRecord | null,
    next: ConsensusRecord | null,
  ): Promise<boolean> {
    const key = this.key(duelId);
    const current = this.records.get(key);
    const expectedV = expected === null ? null : expected.v;
    const currentV = current === undefined ? null : current.v;
    if (expectedV !== currentV) return false; // real version conflict
    if (this.conflictsLeft > 0) {
      this.conflictsLeft--;
      return false; // spurious conflict — simulates a concurrent writer
    }
    if (next === null) this.records.delete(key);
    else this.records.set(key, { ...next });
    return true;
  }
}

function makeDuel(overrides: Partial<WorkerDuel> = {}): WorkerDuel {
  return {
    duelId: DUEL_ID,
    player1: P1,
    player2: P2,
    gameType: GameType.CHESS,
    tierId: 1,
    entryAmount: 10_000_000n,
    status: 'ACTIVE',
    seed: null,
    winner: null,
    createdAt: 1_700_000_000_000,
    resolvedAt: null,
    ...overrides,
  };
}

function makeController(deps: Partial<SettlementControllerDeps> = {}) {
  const duelState = new DuelStateManager();
  duelState.addDuel(makeDuel());
  const store = new FakeConsensusStore();
  const matchmaking = {
    clearDuel: vi.fn().mockResolvedValue(undefined),
  } as unknown as IMatchmakingQueue;
  const broadcasts: { address: `0x${string}`; message: ServerMessage }[] = [];
  const pairBroadcasts: ServerMessage[] = [];
  const sessions: ISessionManager = {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
    notifyPlayer: vi.fn((address: `0x${string}`, message: ServerMessage) => {
      broadcasts.push({ address, message });
      return true;
    }),
    notifyPlayers: vi.fn((addresses: `0x${string}`[], message: ServerMessage) => {
      pairBroadcasts.push(message);
      for (const a of addresses) broadcasts.push({ address: a, message });
    }),
    onlineCount: 2,
    values: vi.fn(),
    entries: vi.fn(),
    closeAll: vi.fn(),
  };
  const submit = vi
    .fn()
    .mockResolvedValue({ kind: 'submitted', via: 'attested', txHash: `0x${'ab'.repeat(32)}` });
  const logs: { level: string; name: string; payload: Record<string, unknown> }[] = [];
  const logger = {
    info: vi.fn((name: string, payload: Record<string, unknown>) =>
      logs.push({ level: 'info', name, payload }),
    ),
    warn: vi.fn((name: string, payload: Record<string, unknown>) =>
      logs.push({ level: 'warn', name, payload }),
    ),
    error: vi.fn((name: string, payload: Record<string, unknown>) =>
      logs.push({ level: 'error', name, payload }),
    ),
    debug: vi.fn(),
  };
  // `...deps` may override any field (Partial) — the object literal's inferred
  // union type doesn't narrow, so assert against the port the constructor takes.
  const controller = new SettlementController({
    store,
    duelState,
    sessions,
    matchmaking,
    submit,
    logger,
    ...deps,
  } as SettlementControllerDeps);
  return {
    controller,
    duelState,
    store,
    matchmaking,
    sessions,
    submit,
    broadcasts,
    pairBroadcasts,
    logs,
  };
}

/** One entry per broadcast (notifyPlayers fans out to both players). */
const settleMessages = (pairBroadcasts: ServerMessage[]): ServerMessage[] =>
  pairBroadcasts.filter((m) => m.type === 'settle:consensus');

// ── TDD (c): disagreement triggers the void path ────────────────────────────

describe('void path on disagreement (TDD c)', () => {
  it('a winner mismatch voids: state CANCELLED, matchmaking cleared, void notifications, NO submission', async () => {
    const { controller, duelState, store, matchmaking, broadcasts, pairBroadcasts, submit } =
      makeController();

    const first = await controller.report(DUEL_ID, P1, 'won', null);
    expect(first).toEqual({ kind: 'proposed' });

    // P2 claims to have won too — mismatch.
    const second = await controller.report(DUEL_ID, P2, 'won', null);
    expect(second).toEqual({ kind: 'voided' });

    // Worker state CANCELLED (existing cancel semantics reused).
    expect(duelState.getDuel('77')?.status).toBe('CANCELLED');
    // Consensus record terminal.
    const record = await store.load(DUEL_ID);
    expect(record?.state).toBe('disagreed');
    // Matchmaking inDuel cleared for BOTH players (existing clearDuel reuse).
    expect(matchmaking.clearDuel).toHaveBeenCalledTimes(2);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(P1);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(P2);

    // User-visible disagreement: settle:consensus disagreed + duel:force_cancelled
    // (reason `dispute`) to BOTH players.
    const consensusStates = settleMessages(pairBroadcasts).map(
      (m) => (m as { payload: { state: string } }).payload.state,
    );
    expect(consensusStates).toEqual(['proposed', 'disagreed']);
    const forceCancelled = broadcasts.filter(
      (b) =>
        b.message.type === 'duel:force_cancelled' &&
        (b.message as { payload: { reason: string; duelId: string } }).payload.duelId === '77',
    );
    expect(forceCancelled).toHaveLength(2);
    for (const b of forceCancelled) {
      expect((b.message as { payload: { reason: string } }).payload.reason).toBe('dispute');
    }
    // Every broadcast reached both players.
    const addresses = new Set(broadcasts.map((b) => b.address));
    expect(addresses.has(P1)).toBe(true);
    expect(addresses.has(P2)).toBe(true);

    // NO settlement submission on a void.
    expect(submit).not.toHaveBeenCalled();
  });

  it('a `dispute` with no prior proposal voids immediately (no state needed)', async () => {
    const { controller, duelState, pairBroadcasts, submit } = makeController();
    const result = await controller.report(DUEL_ID, P2, 'dispute', null);
    expect(result).toEqual({ kind: 'voided' });
    expect(duelState.getDuel('77')?.status).toBe('CANCELLED');
    expect(
      settleMessages(pairBroadcasts).map(
        (m) => (m as { payload: { state: string } }).payload.state,
      ),
    ).toEqual(['disagreed']);
    expect(submit).not.toHaveBeenCalled();
  });

  it('does NOT re-void or re-settle after the consensus is terminal', async () => {
    const { controller, duelState, broadcasts, submit, logs } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    await controller.report(DUEL_ID, P2, 'won', null); // void

    // The void path marked the worker state CANCELLED — the state guard rejects
    // further reports before the consensus layer is even consulted (no flapping).
    const third = await controller.report(DUEL_ID, P2, 'dispute', null);
    expect(third).toEqual({ kind: 'error', code: 'DUEL_NOT_FOUND' });

    // Exactly ONE void notification pair, state still CANCELLED, no submission.
    const forceCancelled = broadcasts.filter((b) => b.message.type === 'duel:force_cancelled');
    expect(forceCancelled).toHaveLength(2);
    expect(duelState.getDuel('77')?.status).toBe('CANCELLED');
    expect(submit).not.toHaveBeenCalled();
    expect(logs.some((l) => l.name === 'settle:consensus_disagreed')).toBe(true);
  });

  it('rejects further reports once agreed (SETTLE_CONSENSUS_FINAL — state still ACTIVE)', async () => {
    const { controller, submit } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    await controller.report(DUEL_ID, P2, 'lost', null); // agreed — duel still ACTIVE (settlement is async)
    const third = await controller.report(DUEL_ID, P1, 'won', null);
    expect(third).toEqual({ kind: 'error', code: 'SETTLE_CONSENSUS_FINAL' });
    // The settlement fired exactly once — the duplicate report changed nothing.
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

// ── Agreement trigger (TDD b wiring) ────────────────────────────────────────

describe('agreement triggers the settlement submission', () => {
  it('agreed consensus fires the submission with the server-resolved winner and replay hash', async () => {
    const { controller, duelState, submit, pairBroadcasts } = makeController();
    const duel = duelState.getDuel('77');
    const first = await controller.report(DUEL_ID, P1, 'won', `0x${'ab'.repeat(32)}`);
    expect(first).toEqual({ kind: 'proposed' });

    const second = await controller.report(DUEL_ID, P2, 'lost', null);
    expect(second).toEqual({ kind: 'agreed' });

    expect(submit).toHaveBeenCalledTimes(1);
    const [submitDuel, winner, replayHash] = submit.mock.calls[0] as [
      WorkerDuel,
      1 | 2,
      `0x${string}` | null,
    ];
    expect(submitDuel).toBe(duel);
    expect(winner).toBe(1); // p1 proposed `won` → winner p1 → slot 1
    expect(replayHash).toBe(`0x${'ab'.repeat(32)}`);

    // Both players see the agreed broadcast with the winner.
    const agreed = settleMessages(pairBroadcasts).find(
      (m) => (m as { payload: { state: string } }).payload.state === 'agreed',
    ) as { payload: { winner: string } } | undefined;
    expect(agreed?.payload.winner).toBe('p1');
  });

  it('winner p2 maps to on-chain slot 2', async () => {
    const { controller, submit } = makeController();
    await controller.report(DUEL_ID, P1, 'lost', null); // winner p2
    await controller.report(DUEL_ID, P2, 'won', null);
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0] as [WorkerDuel, 1 | 2, null])[1]).toBe(2);
  });
});

// ── First-tap-locks through the controller (TDD a wiring) ──────────────────

describe('first-tap-locks through the controller (TDD a)', () => {
  it("the proposer's second report is rejected with SETTLE_PROPOSAL_LOCKED", async () => {
    const { controller, store, pairBroadcasts } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    const locked = await controller.report(DUEL_ID, P1, 'lost', null);
    expect(locked).toEqual({ kind: 'error', code: 'SETTLE_PROPOSAL_LOCKED' });
    // The record is untouched — still p1's original proposal.
    const record = await store.load(DUEL_ID);
    expect(record?.state).toBe('proposed');
    expect(record?.proposedBy).toBe('p1');
    expect(record?.winner).toBe('p1');
    // No extra broadcast — the state did not change.
    expect(settleMessages(pairBroadcasts)).toHaveLength(1);
  });
});

// ── EWIO reset through the controller (TDD d wiring) ────────────────────────

describe('consensus reset through the controller (TDD d)', () => {
  it('clears a stale proposal and broadcasts `reset` to both players', async () => {
    const { controller, store, pairBroadcasts } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);

    const result = await controller.reset(DUEL_ID, P2);
    expect(result).toEqual({ kind: 'reset' });
    expect(await store.load(DUEL_ID)).toBeNull();
    const states = settleMessages(pairBroadcasts).map(
      (m) => (m as { payload: { state: string } }).payload.state,
    );
    expect(states).toEqual(['proposed', 'reset']);
  });

  it('is idempotent when nothing was proposed (still broadcasts `reset`)', async () => {
    const { controller, pairBroadcasts } = makeController();
    const result = await controller.reset(DUEL_ID, P1);
    expect(result).toEqual({ kind: 'reset' });
    const states = settleMessages(pairBroadcasts).map(
      (m) => (m as { payload: { state: string } }).payload.state,
    );
    expect(states).toEqual(['reset']);
  });

  it('cannot reset a terminal (agreed) consensus', async () => {
    const { controller, store } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    await controller.report(DUEL_ID, P2, 'lost', null); // agreed
    const result = await controller.reset(DUEL_ID, P1);
    expect(result).toEqual({ kind: 'error', code: 'SETTLE_CONSENSUS_FINAL' });
    // The agreed record survives — the on-chain ladder owns terminal duels.
    expect((await store.load(DUEL_ID))?.state).toBe('agreed');
  });

  it('retries the CAS on a concurrent write and still clears', async () => {
    const { controller, store } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    store.conflictsLeft = 1; // the reset's first CAS write "loses" the race
    const result = await controller.reset(DUEL_ID, P1);
    expect(result).toEqual({ kind: 'reset' });
    expect(await store.load(DUEL_ID)).toBeNull();
  });
});

// ── Authorization guards ────────────────────────────────────────────────────

describe('authorization guards', () => {
  it('unknown duel → DUEL_NOT_FOUND', async () => {
    const { controller } = makeController();
    expect(await controller.report(999n, P1, 'won', null)).toEqual({
      kind: 'error',
      code: 'DUEL_NOT_FOUND',
    });
    expect(await controller.reset(999n, P1)).toEqual({ kind: 'error', code: 'DUEL_NOT_FOUND' });
  });

  it('non-skill duel (VRF instant game) → SETTLE_NOT_SKILL_DUEL', async () => {
    const duelState = new DuelStateManager();
    duelState.addDuel(makeDuel({ gameType: GameType.COIN_FLIP }));
    const { controller } = makeController({ duelState });
    expect(await controller.report(DUEL_ID, P1, 'won', null)).toEqual({
      kind: 'error',
      code: 'SETTLE_NOT_SKILL_DUEL',
    });
    expect(await controller.reset(DUEL_ID, P1)).toEqual({
      kind: 'error',
      code: 'SETTLE_NOT_SKILL_DUEL',
    });
  });

  it('non-ACTIVE duel (resolved race) → DUEL_NOT_FOUND', async () => {
    const duelState = new DuelStateManager();
    duelState.addDuel(makeDuel({ status: 'RESOLVED', winner: P1 }));
    const { controller } = makeController({ duelState });
    expect(await controller.report(DUEL_ID, P1, 'won', null)).toEqual({
      kind: 'error',
      code: 'DUEL_NOT_FOUND',
    });
  });

  it('non-participant → DUEL_NOT_FOUND (no existence leak)', async () => {
    const { controller } = makeController();
    expect(await controller.report(DUEL_ID, P3, 'won', null)).toEqual({
      kind: 'error',
      code: 'DUEL_NOT_FOUND',
    });
    expect(await controller.reset(DUEL_ID, P3)).toEqual({ kind: 'error', code: 'DUEL_NOT_FOUND' });
  });
});

// ── Server-authoritative replayHash (director-flagged gap, T5 pre-flight) ──

describe('server-authoritative replayHash fallback', () => {
  it('falls back to the persisted draw-seed hash when no report carries one', async () => {
    const { controller, duelState, submit } = makeController();
    const persisted = `0x${'cd'.repeat(32)}`;
    duelState.setPendingDrawSeed(DUEL_ID.toString(), persisted as `0x${string}`);

    await controller.report(DUEL_ID, P1, 'won', null);
    const second = await controller.report(DUEL_ID, P2, 'lost', null);
    expect(second).toEqual({ kind: 'agreed' });

    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0] as [WorkerDuel, 1 | 2, `0x${string}` | null])[2]).toBe(persisted);
  });

  it('prefers the report hash over the persisted one (explicit beats inferred)', async () => {
    const { controller, duelState, submit } = makeController();
    duelState.setPendingDrawSeed(DUEL_ID.toString(), `0x${'cd'.repeat(32)}`);
    const reported = `0x${'ab'.repeat(32)}`;

    await controller.report(DUEL_ID, P1, 'won', reported);
    await controller.report(DUEL_ID, P2, 'lost', null);

    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0] as [WorkerDuel, 1 | 2, `0x${string}` | null])[2]).toBe(reported);
  });

  it('drops when neither report nor persistence has a hash (honest ladder)', async () => {
    const { controller, submit } = makeController();
    await controller.report(DUEL_ID, P1, 'won', null);
    await controller.report(DUEL_ID, P2, 'lost', null);
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0] as [WorkerDuel, 1 | 2, `0x${string}` | null])[2]).toBeNull();
  });
});

// ── R3: CAS exhaustion (fund-adjacent retry semantics) ──────────────────────

describe('CAS exhaustion (R3)', () => {
  it('report with 3 consecutive conflicts → INTERNAL_ERROR, cas_exhausted logged, no broadcast, no submit', async () => {
    const { controller, store, pairBroadcasts, submit, logs } = makeController();
    store.conflictsLeft = 10; // every save loses

    const result = await controller.report(DUEL_ID, P1, 'won', null);

    expect(result).toEqual({ kind: 'error', code: 'INTERNAL_ERROR' });
    expect(logs.some((l) => l.name === 'settle:cas_exhausted')).toBe(true);
    expect(pairBroadcasts).toHaveLength(0);
    expect(submit).not.toHaveBeenCalled();
  });

  it('reset with 3 consecutive conflicts → INTERNAL_ERROR, no reset broadcast', async () => {
    const { controller, store, pairBroadcasts, logs } = makeController();
    store.conflictsLeft = 10;

    const result = await controller.reset(DUEL_ID, P1);

    expect(result).toEqual({ kind: 'error', code: 'INTERNAL_ERROR' });
    expect(logs.some((l) => l.name === 'settle:reset_cas_exhausted')).toBe(true);
    expect(pairBroadcasts).toHaveLength(0);
  });
});
