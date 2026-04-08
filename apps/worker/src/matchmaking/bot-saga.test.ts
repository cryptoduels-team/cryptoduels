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

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  scheduleBotMatch,
  cancelAllBotTimers,
  resetBotRecoveryState,
} from './bot.js';
import { resetDuelCircuitBreaker } from '../ws/saga/create-duel-saga.js';
import { MatchmakingQueue } from './queue.js';
import type { BotDeps } from './bot.js';
import {
  BOT,
  PLAYER_1,
  VAULT,
  BOT_DELAY,
  TIER_1,
  COIN_FLIP,
  DEFAULT_BALANCE,
  CHAIN_ID,
  RPC_URL,
} from '../__tests__/factories/constants.js';

// Mock logger + wideLogger to capture log calls
vi.mock('../logger.js', () => ({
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
function makeSagaBotDeps(overrides?: Partial<BotDeps> & { bus?: any }): BotDeps & { bus: any } {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  const bus = overrides?.bus ?? { emit: vi.fn() };
  return {
    matchmaking: queue,
    duelCreator: { createDuel: vi.fn().mockResolvedValue(undefined) } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: any) => {
        if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as any,
    config: {
      botEnabled: true,
      botAddress: BOT_ADDRESS,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      sagaTimeoutMs: 45_000,
      ...overrides?.config,
    } as any,
    bus,
    ...overrides,
  } as any;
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
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // After saga compensation, NEITHER player should be inDuel
    expect(await queue.isInDuel(PLAYER1)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
  });

  it('C1.2 -- Bot createDuel failure emits CompensationEscalation if retry exhausted', async () => {
    const queue = new MatchmakingQueue();
    const busEmit = vi.fn();
    const deps = makeSagaBotDeps({ matchmaking: queue, bus: { emit: busEmit } as any });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make clearDuel always fail to exhaust retries
    queue.clearDuel = vi.fn().mockRejectedValue(new Error('Redis permanently down'));

    // Make createDuel fail to trigger compensation
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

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
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('gas estimation failed'));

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

  it('C1.4 -- Bot createDuel timeout (45s) triggers compensation', async () => {
    const queue = new MatchmakingQueue();
    // sagaTimeoutMs flows through deps.config -> sagaDeps.config in bot.ts
    const deps = makeSagaBotDeps({ matchmaking: queue });
    // Override sagaTimeoutMs on the already-built config
    (deps.config as any).sagaTimeoutMs = 2_000;

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // createDuel never resolves (simulates hang)
    (deps.duelCreator.createDuel as any).mockReturnValue(new Promise(() => {}));

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);

    // Advance past bot delay to trigger join
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

    // Advance past saga timeout
    await vi.advanceTimersByTimeAsync(3_000);

    // After timeout compensation, both players should be cleared
    expect(await queue.isInDuel(PLAYER1)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);

    // duel:cancelled notification should have been sent
    const calls = (deps.sessions.notifyPlayers as any).mock.calls;
    const cancelledCall = calls.find(
      (c: any[]) => c[1]?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();
  });

  it('C1.5 -- Bot compensation re-queues BOTH players (not just human)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Make createDuel fail
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('nonce too low'));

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
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

    // Schedule and trigger bot join
    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // After compensation, the saga calls onCompensationRequeue -> scheduleBotMatch.
    // This should schedule a NEW bot timer. Verify by checking logger.debug was called
    // with bot:scheduled AFTER the initial one.
    const scheduledCalls = (logger.debug as any).mock.calls.filter(
      (c: any[]) => c[0] === 'bot:scheduled',
    );
    // Should have been called at least twice: initial schedule + compensation reschedule
    expect(scheduledCalls.length).toBeGreaterThanOrEqual(2);
  });
});
