/**
 * Bot Saga integration tests -- TDD for bot.ts using createDuelSaga
 * instead of direct createDuel call.
 *
 * Verifies the bot path has the same safety guarantees as the human path:
 * - clearDuelWithRetry (3 attempts) instead of single clearDuel
 * - CompensationEscalation bus event on retry exhaustion
 * - wideLogger.operatorTx audit log on compensation
 * - 45s timeout on createDuel
 * - Re-queues BOTH players (not just human)
 * - onCompensationRequeue callback for bot rescheduling
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOT,
  BOT_DELAY,
  CHAIN_ID,
  COIN_FLIP,
  DEFAULT_BALANCE,
  PLAYER_1,
  RPC_URL,
  TIER_1,
  VAULT,
} from '../__tests__/factories/constants.js';

import { resetDuelCircuitBreaker } from '../ws/saga/create-duel-saga.js';
import type { BotDeps } from './bot.js';
import { cancelAllBotTimers, resetBotRecoveryState, scheduleBotMatch } from './bot.js';
import { MatchmakingQueue } from './queue.js';

// Mock logger + wideLogger to capture log calls
vi.mock('../logger.js', () => ({
  WideEvent: class WideEvent {
    private fields: Record<string, unknown> = {};
    constructor(private readonly action: string) {}
    add(key: string, value: unknown) {
      this.fields[key] = value;
      return this;
    }
    emit(_level: string) {
      /* no-op mock */
    }
    debug() {
      this.emit('debug');
    }
    info() {
      this.emit('info');
    }
    warn() {
      this.emit('warn');
    }
    error() {
      this.emit('error');
    }
  },
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: {
    operatorTx: vi.fn(),
    duelResolved: vi.fn(),
    matchCreated: vi.fn(),
    rpcCall: vi.fn(),
    balanceChanged: vi.fn(),
  },
}));

// -- Local aliases -------------------------------------------------------

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;

// -- Helpers -------------------------------------------------------------

/**
 * Create BotDeps with a bus for CompensationEscalation tracking.
 * Uses real MatchmakingQueue.
 */
/** Minimal bus shape for test tracking */
interface TestBus {
  emit: ReturnType<typeof vi.fn>;
}

function makeSagaBotDeps(
  overrides?: Partial<BotDeps> & { bus?: TestBus },
): BotDeps & { bus: TestBus } {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  const bus = overrides?.bus ?? { emit: vi.fn() };
  return {
    matchmaking: queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as BotDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as unknown as BotDeps['sessions'],
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as unknown as BotDeps['publicClient'],
    config: {
      botEnabled: true,
      botAddress: BOT_ADDRESS,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as unknown as BotDeps['config'],
    bus,
    ...overrides,
  } as unknown as BotDeps & { bus: TestBus };
}

/**
 * Advance timers to trigger bot join, then flush microtasks.
 */
async function triggerBotJoin(): Promise<void> {
  await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
}

// -- Tests ---------------------------------------------------------------

describe('Bot saga integration (bot.ts -> createDuelSaga)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetDuelCircuitBreaker();
    cancelAllBotTimers();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('C1.1 -- Bot createDuel failure triggers clearDuelWithRetry for BOTH players', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // Pre-populate: human in queue waiting for match
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make createDuel fail
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('tx reverted'),
    );

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // After saga compensation, NEITHER player should be inDuel
    expect(await queue.isInDuel(PLAYER1)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
  });

  it('C1.2 -- Bot createDuel failure emits CompensationEscalation if retry exhausted', async () => {
    const queue = new MatchmakingQueue();
    const busEmit = vi.fn();
    const deps = makeSagaBotDeps({ matchmaking: queue, bus: { emit: busEmit } });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make clearDuel always fail to exhaust retries
    queue.clearDuel = vi.fn().mockRejectedValue(new Error('Redis permanently down'));

    // Make createDuel fail to trigger compensation
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('tx reverted'),
    );

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();
    // Allow backoff delays in clearDuelWithRetry to complete (100ms + 200ms per player)
    await vi.advanceTimersByTimeAsync(1_000);

    // CompensationEscalation should be emitted for the failed clearDuel
    expect(busEmit).toHaveBeenCalledWith(
      'CompensationEscalation',
      expect.objectContaining({
        error: expect.stringContaining('Redis permanently down'),
        step: 'clearDuel',
      }),
    );
  });

  it('C1.3 -- Bot createDuel failure invokes wideLogger.operatorTx', async () => {
    const { wideLogger } = await import('../infra/wide-logger.js');
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make createDuel fail
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('gas estimation failed'),
    );

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // wideLogger.operatorTx should have been called with compensation details
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'createDuel',
        success: false,
        error: expect.stringContaining('gas estimation failed'),
      }),
    );
  });

  it('C1.4 -- Bot createDuel timeout (vrfTimeoutMs) triggers compensation', async () => {
    const queue = new MatchmakingQueue();
    // vrfTimeoutMs flows through deps.config -> sagaDeps.config in bot.ts
    const deps = makeSagaBotDeps({ matchmaking: queue });
    // Override vrfTimeoutMs on the already-built config
    (deps.config as unknown as Record<string, unknown>).vrfTimeoutMs = 2_000;

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // createDuel never resolves on its own (simulates hang); settled at
    // teardown after the assertions so the leak detector sees no pending promise
    let hangReject!: (err: unknown) => void;
    const hang = new Promise<never>((_, reject) => {
      hangReject = reject;
    });
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockReturnValue(hang);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);

    // Advance past bot delay to trigger join
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

    // Advance past saga timeout
    await vi.advanceTimersByTimeAsync(3_000);

    // After timeout compensation, both players should be cleared
    expect(await queue.isInDuel(PLAYER1)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);

    // duel:cancelled notification should have been sent
    const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = calls.find(
      (c) => (c[1] as Record<string, unknown>)?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });

  it('C1.5 -- Bot compensation re-queues BOTH players (not just human)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make createDuel fail
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('nonce too low'),
    );

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // The saga re-queues BOTH players (human AND bot), unlike old code
    expect(await queue.isInQueue(PLAYER1)).toBe(true);
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(true);
  });

  it('C1.6 -- Bot path invokes onCompensationRequeue for rescheduling', async () => {
    const { logger } = await import('../logger.js');
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make createDuel fail
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('tx reverted'),
    );

    // Schedule and trigger bot join
    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // After compensation, the saga calls onCompensationRequeue -> scheduleBotMatch.
    // This should schedule a NEW bot timer. Verify by checking logger.debug was called
    // with bot:scheduled AFTER the initial one.
    const scheduledCalls = vi
      .mocked(logger.debug)
      .mock.calls.filter((c) => c[0] === 'bot:scheduled');
    // Should have been called at least twice: initial schedule + compensation reschedule
    expect(scheduledCalls.length).toBeGreaterThanOrEqual(2);
  });
});

// ══════════════════════════════════════════════════════════════════════
// GAP-21: Coverage boundary documentation — bot-saga.test.ts vs bot-recovery-e2e.test.ts
//
// OVERLAP.1: These files test DIFFERENT subsystems with NO scenario overlap.
//
// bot-saga.test.ts (this file) covers:
//   - C1.1: createDuel failure → clearDuelWithRetry for BOTH players
//   - C1.2: Retry-exhausted clearDuel → CompensationEscalation bus event
//   - C1.3: createDuel failure → wideLogger.operatorTx audit log
//   - C1.4: createDuel 45s timeout → compensation fires
//   - C1.5: Compensation re-queues BOTH players (human AND bot)
//   - C1.6: onCompensationRequeue callback → new bot timer scheduled
//   ALL test the SAGA path: bot.ts → createDuelSaga → compensation flow
//
// bot-recovery-e2e.test.ts covers:
//   - G6.1-G6.5: Bot stuck in on-chain duel → recovery scan → cancel tx
//   - BR.1-BR.8: Recovery guards (disabled, too-early, no key, insufficient gas, reverts)
//   - GAP-8 (BR.H1-H3): Scan timeout / per-call timeout / failure categorization
//   - GAP-16 (BR.H4-H5): clearBotLocalState sorted set cleanup
//   ALL test the RECOVERY path: bot-recovery.ts → attemptBotRecovery → cancelDuel
//
// BOUNDARY: bot-saga tests the "what happens when createDuel fails" path.
//           bot-recovery tests the "what happens when bot is stuck on-chain" path.
//           These are sequential in time: saga compensation happens FIRST (immediate),
//           recovery kicks in LATER (periodic scan detects stuck duel).
//           No test scenario appears in both files.
//
// If you add a test to either file, verify it doesn't duplicate the other's
// scenarios. Per AGENTS.md `.only/.skip/.todo policy`, this contract lives in
// comments — not in a `describe.skip` documentation block.
// ══════════════════════════════════════════════════════════════════════
