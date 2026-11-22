/**
 * PongResolver unit tests — on-chain settlement via operator nonce queue (T17).
 *
 * Core tests: idempotency guard, winner/draw routing, computeReplayHash
 * determinism and float normalization, address case normalization, idempotent start.
 *
 * Resilience tests (error handling, retries, sudden-death, event bus lifecycle)
 * live in resolver-resilience.test.ts to stay within the 400-LoC file budget.
 * Crash-recovery and timing assertion tests live in resolver-recovery.test.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import type { PongGameResult } from './resolver.js';

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

import { TypedEventBus } from '../../infra/event-bus.js';
import { logger } from '../../logger.js';
import { PongResolver } from './resolver.js';

const DUEL_ID = 42n;
const SEED = 99999;

function mockDuelCreator() {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
  };
}

function mockDuelState(opts?: { status?: string; missing?: boolean }) {
  const duel = opts?.missing
    ? undefined
    : {
        duelId: DUEL_ID,
        player1: PLAYER_A,
        player2: PLAYER_B,
        status: opts?.status ?? 'ACTIVE',
      };
  return {
    getDuel: vi.fn().mockReturnValue(duel),
    setPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
  };
}

function makeDrawSeedService() {
  return {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
}

function makeResult(overrides?: Partial<PongGameResult>): PongGameResult {
  return {
    duelId: DUEL_ID,
    winner: PLAYER_A,
    reason: 'points',
    replayLog: [],
    seed: SEED,
    timeRemainingMs: 30_000,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    ...overrides,
  };
}

// ── Idempotency ──────────────────────────────────────────────────────────────

describe('PongResolver — idempotency guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-01: status=RESOLVED → skip, no DuelCreator call', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState({ status: 'RESOLVED' });
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult());

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(svc.requestDrawSeed).not.toHaveBeenCalled();
  });

  it('T17-02: status=CANCELLED → skip, no DuelCreator call', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState({ status: 'CANCELLED' });
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult());

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('T17-01b: duel unknown (missing from state) → warn + skip, no DuelCreator call', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState({ missing: true });
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult());

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:duel_unknown'),
      expect.any(Object),
    );
  });
});

// ── Winner / Draw routing ─────────────────────────────────────────────────────

describe('PongResolver — winner and draw routing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-03: ACTIVE + winner=PLAYER_A → resolveSkillDuel(duelId, 1, replayHash)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A, reason: 'points' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      1,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(svc.requestDrawSeed).not.toHaveBeenCalled();
  });

  // JD-K-001: the winner path must persist its replayHash via the same
  // DuelStateManager record the settlement controller's getPendingDrawSeed
  // fallback reads — otherwise an agreed report-less consensus drops the
  // missing_replay_hash instead of settling.
  it('T17-03b: winner path persists replayHash via setPendingDrawSeed BEFORE resolveSkillDuel (settle fallback)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A, reason: 'points' }));

    const [duelArg, , hash] = creator.resolveSkillDuel.mock.calls[0];
    expect(duelArg).toBe(DUEL_ID);
    expect(state.setPendingDrawSeed).toHaveBeenCalledWith(String(DUEL_ID), hash);
    // Persistence must happen BEFORE the on-chain resolution (recoverability).
    const persistIdx = state.setPendingDrawSeed.mock.invocationCallOrder[0];
    const resolveIdx = creator.resolveSkillDuel.mock.invocationCallOrder[0];
    expect(persistIdx).toBeLessThan(resolveIdx);
  });

  it('T17-04: ACTIVE + winner=PLAYER_B → resolveSkillDuel(duelId, 2, replayHash)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_B, reason: 'time' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(DUEL_ID, 2, expect.any(String));
  });

  it('T17-05: ACTIVE + winner=null + reason=draw routes to drawSeedService', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: null, reason: 'draw' }));

    expect(svc.requestDrawSeed).toHaveBeenCalledTimes(1);
    expect(svc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });
});

// ── computeReplayHash ─────────────────────────────────────────────────────────

describe('PongResolver.computeReplayHash', () => {
  let resolver: PongResolver;

  beforeEach(() => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );
  });

  it('T17-06: empty replayLog → deterministic 0x hex (32 bytes)', () => {
    const hash1 = resolver.computeReplayHash([]);
    const hash2 = resolver.computeReplayHash([]);
    expect(hash1).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
  });

  it('T17-07: identical input → identical hash (determinism)', () => {
    const log = [
      { tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.5 },
      { tick: 2, playerSlot: 2 as const, sequenceNumber: 1, paddleY: 200.0 },
    ];
    expect(resolver.computeReplayHash(log)).toBe(resolver.computeReplayHash(log));
  });

  it('T17-08: paddleY=250.123456 vs paddleY=250.12 → same hash (normalization)', () => {
    // Math.round(250.123456 * 100) = Math.round(25012.3456) = 25012
    // Math.round(250.12 * 100) = Math.round(25012) = 25012
    const logA = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.123456 }];
    const logB = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.12 }];
    expect(resolver.computeReplayHash(logA)).toBe(resolver.computeReplayHash(logB));
  });

  it('T17-09: paddleY=250.124 vs paddleY=250.125 → DIFFERENT hash (precision boundary)', () => {
    // Math.round(25012.4) = 25012, Math.round(25012.5) = 25013 → different
    const logA = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.124 }];
    const logB = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.125 }];
    expect(resolver.computeReplayHash(logA)).not.toBe(resolver.computeReplayHash(logB));
  });
});

// ── Address case normalization (Cat-A.1) ──────────────────────────────────────

describe('PongResolver — address case normalization', () => {
  it('winner in lowercase, duelState in EIP-55 checksum → returns correct slot index', async () => {
    const creator = mockDuelCreator();
    // Use full-length addresses so getAddress() can apply EIP-55 checksum
    const P1_LOWER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
    const P2_LOWER = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
    // State stores checksummed (all-lowercase 20-byte addresses are their own EIP-55 form)
    const state = {
      getDuel: vi.fn().mockReturnValue({
        duelId: DUEL_ID,
        player1: P1_LOWER,
        player2: P2_LOWER,
        status: 'ACTIVE',
      }),
      setPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
    };
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // Send winner as uppercase variant — resolver must normalize before comparing
    const P1_UPPER = P1_LOWER.toUpperCase().replace('0X', '0x') as `0x${string}`;
    await resolver.resolve(makeResult({ winner: P1_UPPER, reason: 'points' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(DUEL_ID, 1, expect.any(String));
  });
});

// ── Idempotent start (Cat-B.1) ────────────────────────────────────────────────

describe('PongResolver — idempotent start', () => {
  it('start() called twice → only ONE listener registered → emit triggers resolve ONCE', async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );
    const bus = new TypedEventBus();

    resolver.start(bus);
    resolver.start(bus); // second call — must unsubscribe prior listener first

    expect(bus.listenerCount('PongGameEnded')).toBe(1);

    bus.emit('PongGameEnded', makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(0);

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);

    resolver.stop();
    vi.useRealTimers();
  });
});
