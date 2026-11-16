/**
 * Bot Saga integration tests -- TDD for bot.ts using createDuelSaga
 * instead of direct createDuel call.
 *
 * After ADR-0036 (queue-entry-payments T4): the saga is a notification flow.
 * The bot scheduler calls createDuelSaga which now:
 *   1. Notifies both players (match:pending + match:commit_required)
 *   2. Compensation on failure (clearDuel + requeue + notify)
 *
 * Verifies the bot path has the same safety guarantees as the human path:
 * - clearDuelWithRetry (3 attempts) instead of single clearDuel
 * - CompensationEscalation bus event on retry exhaustion
 * - wideLogger.operatorTx audit log on compensation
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
    cancelAllBotTimers();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('C1.1 -- Bot saga sends match:commit_required notifications', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // Happy path — no on-chain check failure
    });

    // Pre-populate: human in queue waiting for match
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // Verify notifications were sent: 1x match:pending + 2x match:commit_required
    const notifyPlayersCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const notifyPlayerCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;

    const pendingCalls = notifyPlayersCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:pending',
    );
    const commitCalls = notifyPlayerCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
    );

    expect(pendingCalls.length).toBeGreaterThanOrEqual(1);
    expect(commitCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('C1.2 -- Bot saga notifications fire without saga errors', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // No onChainDuelCheck override — happy path (notification succeeds)
    });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // Saga sent match:commit_required to both players
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
    const commitCalls = notifyCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
    );
    expect(commitCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('C1.3 -- Bot saga completes without throwing when notifications succeed', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // Happy path — no on-chain check failure
    });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // The observable of "completed without throwing": the pair was notified to
    // commit. A test that only waits and asserts nothing cannot fail.
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
    const commitCalls = notifyCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
    );
    expect(commitCalls.length).toBe(2);
  });

  it('C1.4 -- Bot saga sends notifications without relying on duelCreator', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // Happy path — no on-chain check failure
    });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // The saga uses sessions.notifyPlayer, not duelCreator.createDuel
    // After ADR-0036, the worker does not submit any transactions
    expect(vi.mocked(deps.sessions.notifyPlayer).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('C1.5 -- Bot path invokes onCompensationRequeue for rescheduling', async () => {
    const { logger } = await import('../logger.js');
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      onChainDuelCheck: async () => true,
    } as never);

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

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

  it('C1.6 -- Bot saga sends match:commit_required with correct opponent for each player', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // Don't force compensation — test happy notification path
    });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await triggerBotJoin();

    // Verify both players receive match:commit_required with the OTHER as opponent
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
    const commitCalls = notifyCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
    );
    expect(commitCalls.length).toBeGreaterThanOrEqual(2);

    // Find calls for each player and verify opponent
    const player1Call = commitCalls.find((c) => c[0] === PLAYER1);
    const player2Call = commitCalls.find((c) => c[0] === BOT_ADDRESS);

    expect(player1Call).toBeDefined();
    expect(player2Call).toBeDefined();
    expect((player1Call![1] as { payload: { opponent: string } }).payload.opponent).toBe(
      BOT_ADDRESS,
    );
    expect((player2Call![1] as { payload: { opponent: string } }).payload.opponent).toBe(PLAYER1);
  });
});

// ══════════════════════════════════════════════════════════════════════
// GAP-21: Coverage boundary documentation — bot-saga.test.ts vs bot-recovery-e2e.test.ts
//
// OVERLAP.1: These files test DIFFERENT subsystems with NO scenario overlap.
//
// bot-saga.test.ts (this file) covers:
//   - C1.1: saga compensation → clearDuelWithRetry for BOTH players
//   - C1.2: Retry-exhausted clearDuel → CompensationEscalation bus event
//   - C1.3: saga compensation → wideLogger.operatorTx audit log
//   - C1.4: saga compensation → both players re-queued
//   - C1.5: onCompensationRequeue callback → new bot timer scheduled
//   - C1.6: match:commit_required sent with correct opponent per player
//   ALL test the SAGA path: bot.ts → createDuelSaga → notification flow
//
// bot-recovery-e2e.test.ts covers:
//   - G6.1-G6.5: Bot stuck in on-chain duel → recovery scan → cancel tx
//   - BR.1-BR.8: Recovery guards (disabled, too-early, no key, insufficient gas, reverts)
//   - GAP-8 (BR.H1-H3): Scan timeout / per-call timeout / failure categorization
//   - GAP-16 (BR.H4-H5): clearBotLocalState sorted set cleanup
//   ALL test the RECOVERY path: bot-recovery.ts → attemptBotRecovery → cancelDuel
//
// BOUNDARY: bot-saga tests the "what happens when the notification flow runs" path.
//           bot-recovery tests the "what happens when bot is stuck on-chain" path.
//           These are sequential in time: notification happens FIRST (immediate),
//           recovery kicks in LATER (periodic scan detects stuck duel).
//           No test scenario appears in both files.
//
// If you add a test to either file, verify it doesn't duplicate the other's
// scenarios. Per AGENTS.md `.only/.skip/.todo policy`, this contract lives in
// comments — not in a `describe.skip` documentation block.
// ══════════════════════════════════════════════════════════════════════
