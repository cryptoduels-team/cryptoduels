import { GameType } from '@cryptoduels/shared/types/duel';
import { describe, expect, it, vi } from 'vitest';
import { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import type { SettlementControllerDeps } from './controller.js';
import { SettlementController } from './controller.js';

const P1 = `0x${'11'.repeat(20)}` as const;
const P2 = `0x${'22'.repeat(20)}` as const;
const DUEL_ID = 77n;

// Minimal harness copied from controller.test.ts (vitest test files cannot
// share module scope): a controller whose consensus store is a working
// in-memory double with real full-record CAS semantics, and a real
// DuelStateManager double exposing setPendingDrawSeed/clearPendingDrawSeed.
type ConsensusRecord = {
  state: 'proposed' | 'agreed' | 'disagreed';
  proposedBy: string;
  winner: string;
  replayHash: string | null;
  v: number;
};
const sameRecord = (a: ConsensusRecord, b: ConsensusRecord): boolean =>
  a.state === b.state &&
  a.proposedBy === b.proposedBy &&
  a.winner === b.winner &&
  a.replayHash === b.replayHash &&
  a.v === b.v;

class FakeConsensusStore {
  private records = new Map<string, ConsensusRecord>();
  async load(duelId: bigint): Promise<ConsensusRecord | null> {
    return this.records.get(duelId.toString()) ?? null;
  }
  async save(
    duelId: bigint,
    expected: ConsensusRecord | null,
    next: ConsensusRecord | null,
  ): Promise<boolean> {
    const key = duelId.toString();
    const current = this.records.get(key) ?? null;
    if (expected === null) {
      if (current !== null) return false;
    } else if (current === null || !sameRecord(current, expected)) {
      return false;
    }
    if (next === null) this.records.delete(key);
    else this.records.set(key, next);
    return true;
  }
}

function makeController(deps: Partial<SettlementControllerDeps> = {}) {
  const store = new FakeConsensusStore();
  const duelState = new DuelStateManager();
  duelState.addDuel({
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
  });
  const sessions = { notifyPlayers: vi.fn() } as unknown as ISessionManager;
  const queue = {} as IMatchmakingQueue;
  const submit = deps.submit ?? vi.fn().mockResolvedValue({ kind: 'submitted' });
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  const controller = new SettlementController({
    store,
    duelState,
    sessions,
    matchmaking: queue,
    submit,
    logger,
    ...deps,
  } as unknown as SettlementControllerDeps);
  return { controller, store, duelState, submit, sessions, logger };
}

describe('pending draw-seed compensation clear (JD-K-001)', () => {
  it('clears the persisted record only after a successful (submitted) settle', async () => {
    const { controller, duelState } = makeController();
    const clear = vi.spyOn(duelState, 'clearPendingDrawSeed');
    await duelState.setPendingDrawSeed(DUEL_ID.toString(), `0x${'cd'.repeat(32)}` as `0x${string}`);

    await controller.report(DUEL_ID, P1, 'won', null);
    const second = await controller.report(DUEL_ID, P2, 'lost', null);
    expect(second).toEqual({ kind: 'agreed' });

    // The submission is fire-and-forget — flush the microtask queue first.
    await new Promise((r) => setTimeout(r, 0));
    expect(clear).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith(DUEL_ID.toString());
  });

  it('keeps the record when the submission was dropped (the on-chain ladder still needs it)', async () => {
    const submit = vi.fn().mockResolvedValue({ kind: 'dropped', reason: 'submission_failed' });
    const { controller, duelState } = makeController({ submit });
    const clear = vi.spyOn(duelState, 'clearPendingDrawSeed');

    await controller.report(DUEL_ID, P1, 'won', null);
    await controller.report(DUEL_ID, P2, 'lost', null);

    await new Promise((r) => setTimeout(r, 0));
    expect(clear).not.toHaveBeenCalled();
  });
});
