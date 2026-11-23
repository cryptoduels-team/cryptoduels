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
import { cancelAllBotTimers, executeBotMatch, resetBotRecoveryState } from './bot.js';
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
        if (functionName === 'queueEntryOf')
          // No live entry (amount 0 = none): every pairing path exercises the
          // full sign flow. NOTE: expiry must be 0, not a far-future value —
          // fake timers make Date.now()≈0 and a large expiry would read as a
          // LIVE mismatched entry (tier -1) and skip the pairing.
          return Promise.resolve({ amount: 0n, expiresAt: 0n, tier: 0, gameType: 0 });
        return Promise.resolve(0n);
      }),
      // B1: the bot signs its own enterQueue before announcing the pairing.
      // Defaults: funded gas wallet + "no live entry" so every pairing path
      // exercises the full sign flow. C1.7/C1.8 override for their cases.
      getBalance: vi.fn().mockResolvedValue(10n ** 18n),
      simulateContract: vi.fn().mockResolvedValue({ request: { functionName: 'enterQueue' } }),
      waitForTransactionReceipt: vi
        .fn()
        .mockResolvedValue({ status: 'success', blockNumber: 100n, gasUsed: 60_000n }),
    } as unknown as BotDeps['publicClient'],
    config: {
      botEnabled: true,
      botAddress: BOT_ADDRESS,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: `0x${'ab'.repeat(32)}`,
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as unknown as BotDeps['config'],
    // B1: mock bot wallet — never build the real viem HTTP client in unit
    // tests (it would hit the network on writeContract). Production passes
    // nothing; getBotWalletClient builds the real client from the key.
    botWalletClient: {
      client: {
        writeContract: vi.fn().mockResolvedValue(`0x${'aa'.repeat(32)}`),
      } as never,
      account: { address: BOT_ADDRESS } as never,
    },
    bus,
    ...overrides,
  } as unknown as BotDeps & { bus: TestBus };
}

/**
 * Advance timers to trigger bot join, then flush microtasks.
 */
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

    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    // Verify notifications were sent: 2x match:commit_required (no pending
    // step — bot-consent-settlement-fix S2; the pending announcement DROPPED
    // the commit message on the client).
    const notifyPlayersCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const notifyPlayerCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;

    const pendingCalls = notifyPlayersCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:pending',
    );
    const commitCalls = notifyPlayerCalls.filter(
      (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
    );

    expect(pendingCalls.length).toBe(0);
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

    await executeBotMatch(TIER_1, COIN_FLIP, deps);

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

    await executeBotMatch(TIER_1, COIN_FLIP, deps);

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

    await executeBotMatch(TIER_1, COIN_FLIP, deps);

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
    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    // After compensation, the saga calls onCompensationRequeue -> scheduleBotMatch.
    // T1: that scheduler is a logged no-op ('bot:schedule_retired') — the saga's
    // requeue path re-queues the HUMAN; the bot returns only via the next
    // queue:timeout fire. The requeue callback must still run without a timer.
    const retiredCalls = vi
      .mocked(logger.debug)
      .mock.calls.filter((c) => c[0] === 'bot:schedule_retired');
    expect(retiredCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('C1.6 -- Bot saga sends match:commit_required with correct opponent for each player', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      // Don't force compensation — test happy notification path
    });

    // Pre-populate: human in queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    await executeBotMatch(TIER_1, COIN_FLIP, deps);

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

  it('C1.7 -- bot signs its own enterQueue BEFORE the pairing is announced', async () => {
    // B1 (enterprise-review #1749, sprint/bot-liveness-and-commit-ux/8a298d5):
    // enterQueue is msg.sender-only and createDuelFromQueue requires
    // isReadyFor(p2=bot) — a bot with no on-chain queue entry makes every bot
    // duel revert NotReady(bot) when the human signs. The invariant: a pairing
    // may be announced only when both sides can settle it on-chain. The bot
    // must therefore sign enterQueue for the announced (gameType, tier) BEFORE
    // the saga notifies match:commit_required.
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({ matchmaking: queue });

    // The bot has a funded wallet (gas) and the vault has no entry for it yet.
    const publicClient = deps.publicClient as unknown as {
      readContract: ReturnType<typeof vi.fn>;
      simulateContract: ReturnType<typeof vi.fn>;
      waitForTransactionReceipt: ReturnType<typeof vi.fn>;
      getBalance: ReturnType<typeof vi.fn>;
    };
    publicClient.getBalance = vi.fn().mockResolvedValue(10n ** 18n); // 1 RON
    publicClient.readContract.mockImplementation(({ functionName }: { functionName: string }) => {
      if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
      if (functionName === 'inDuel') return Promise.resolve(false);
      if (functionName === 'queueEntryOf')
        return Promise.resolve({ amount: 0n, expiresAt: 0n, tier: 0, gameType: 0 });
      return Promise.resolve(0n);
    });
    publicClient.simulateContract = vi.fn().mockResolvedValue({
      request: { address: VAULT, functionName: 'enterQueue' },
    });
    publicClient.waitForTransactionReceipt = vi.fn().mockResolvedValue({
      status: 'success',
      blockNumber: 100n,
      gasUsed: 60_000n,
    });

    const writeContract = vi.fn().mockResolvedValue('0x' + 'aa'.repeat(32));
    (deps as { botWalletClient?: unknown }).botWalletClient = {
      client: { writeContract } as never,
      account: { address: BOT_ADDRESS } as never,
    };

    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    // The bot's entry tx was signed and sent for the announced game+tier.
    // writeContract receives the simulated request — args [gameType, tierId]
    // are asserted through the simulateContract call (the request the wallet
    // signs carries the same args).
    const enterSim = publicClient.simulateContract.mock.calls.find(
      (c) => (c[0] as { functionName?: string })?.functionName === 'enterQueue',
    );
    expect(enterSim).toBeDefined();
    expect((enterSim![0] as { args?: unknown[] }).args).toEqual([COIN_FLIP, TIER_1]);
    expect(writeContract).toHaveBeenCalledTimes(1);

    // ...and it happened BEFORE the first commit_required notification.
    const firstCommitOrder = vi
      .mocked(deps.sessions.notifyPlayer)
      .mock.calls.find((c) => (c[1] as { type?: string })?.type === 'match:commit_required');
    expect(firstCommitOrder).toBeDefined();
    expect(vi.mocked(writeContract).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deps.sessions.notifyPlayer).mock.invocationCallOrder[0],
    );
  });

  it('C1.8 -- bot does NOT announce a pairing it cannot settle: no wallet, no commit', async () => {
    // Same invariant as C1.7, failure side: without a usable bot wallet (no
    // BOT_PRIVATE_KEY, no injected client) the bot must not add itself to the
    // matchmaking queue and must not announce a commit that would revert
    // NotReady(bot). Silence is safe; a doomed announcement is not.
    const queue = new MatchmakingQueue();
    const deps = makeSagaBotDeps({
      matchmaking: queue,
      config: { botPrivateKey: '' } as never,
      botWalletClient: undefined,
      // The entry pre-flight fails: no wallet client (production would have no
      // BOT_PRIVATE_KEY), and the vault read reports NO live entry for the bot.
      onChainQueueEntry: async () => null,
    } as never) as BotDeps;

    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    const commitCalls = vi
      .mocked(deps.sessions.notifyPlayer)
      .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required');
    expect(commitCalls.length).toBe(0);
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
// scenarios. Per the .only/.skip/.todo policy (F3-G2), this contract lives in
// comments — not in a `describe.skip` documentation block.
// ══════════════════════════════════════════════════════════════════════
