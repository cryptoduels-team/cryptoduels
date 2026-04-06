/**
 * G3: Worker restart mid-matchmaking — state recovery tests.
 *
 * Tests DESIRED behavior when the worker process restarts while players
 * are in the matchmaking queue or have pending duels.
 *
 * The MatchmakingQueue is in-memory and does NOT survive restarts.
 * Recovery depends on the EventListener replaying on-chain events
 * and the checkpoint store persisting the last processed block.
 *
 * Most of these tests describe desired behavior that is partially
 * implemented — they may be RED or GREEN depending on the scenario.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MatchmakingQueue } from './queue.js';
import { EventListener } from '../events/listener.js';
import { InMemoryCheckpointStore } from '../infra/interfaces.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
} from './bot.js';
import type { PublicClient, Log } from 'viem';
import type { Config } from '../config.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const BOT_ADDRESS = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT_ADDRESS = '0x000000000000000000000000000000000000dead' as `0x${string}`;
const COIN_FLIP = 0;
const TIER_1 = 1;

// ── Mock factories ────────────────────────────────────────────────────

function createMockConfig(overrides?: Partial<Config>): Config {
  return {
    port: 8080,
    chainId: 202601,
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    roninWsUrl: '',
    roninWsApiKey: '',
    operatorPrivateKey: '0x' + 'ab'.repeat(32),
    vaultAddress: VAULT_ADDRESS,
    usdcAddress: '0x0000000000000000000000000000000000000001' as `0x${string}`,
    vrfAddress: '0x0000000000000000000000000000000000000002' as `0x${string}`,
    botEnabled: true,
    botAddress: BOT_ADDRESS,
    botMatchDelayMs: 5_000,
    botPrivateKey: '',
    testnetVrfAddress: '',
    vaultDeployBlock: 1000,
    nodeEnv: 'test',
    ...overrides,
  } as Config;
}

function createMockHttpClient(overrides?: Record<string, any>): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(1100n),
    getContractEvents: vi.fn().mockResolvedValue([]),
    readContract: vi.fn().mockResolvedValue(0n),
    ...overrides,
  } as unknown as PublicClient;
}

/**
 * Create a mock DuelResolved log entry.
 */
function makeDuelResolvedLog(duelId: bigint, blockNumber: bigint): Log {
  return {
    address: VAULT_ADDRESS,
    blockNumber,
    blockHash: '0x' + 'aa'.repeat(32) as `0x${string}`,
    transactionHash: '0x' + 'bb'.repeat(32) as `0x${string}`,
    transactionIndex: 0,
    logIndex: 0,
    removed: false,
    data: '0x',
    topics: [
      // DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed)
      '0x' + 'cc'.repeat(32) as `0x${string}`,
      ('0x' + duelId.toString(16).padStart(64, '0')) as `0x${string}`,
    ],
  } as unknown as Log;
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('G3: Worker restart mid-matchmaking — state recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  it('G3.1 — worker restarts with players in queue → queue is empty (in-memory lost), event replay catches on-chain state', async () => {
    // Simulate pre-restart state: player was in queue
    const preRestartQueue = new MatchmakingQueue();
    await preRestartQueue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(await preRestartQueue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);

    // --- RESTART: new queue is empty ---
    const postRestartQueue = new MatchmakingQueue();

    // Queue state is lost — this is expected for in-memory queue
    expect(await postRestartQueue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    expect(await postRestartQueue.isInQueue(PLAYER1)).toBe(false);

    // EventListener replays from checkpoint — catches any DuelCreated events
    // that happened before restart. Players who were only in queue (no duel)
    // are NOT recovered — they must re-join manually.
    const checkpointStore = new InMemoryCheckpointStore();
    await checkpointStore.setLastProcessedBlock(1000n);

    const onLogs = vi.fn().mockResolvedValue(undefined);
    const httpClient = createMockHttpClient({
      getBlockNumber: vi.fn().mockResolvedValue(1050n),
      getContractEvents: vi.fn().mockResolvedValue([]),
    });

    const cfg = createMockConfig();
    const listener = new EventListener(httpClient, null, cfg, onLogs, checkpointStore);

    await listener.start();

    // Event replay was called (getContractEvents invoked for block range)
    expect(httpClient.getContractEvents).toHaveBeenCalled();

    // Queue is still empty — no way to recover pure queue state from chain
    expect(await postRestartQueue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    listener.stop();
  });

  it('G3.2 — worker restarts with pending duel (VRF in flight) → event listener catches DuelResolved', async () => {
    const checkpointStore = new InMemoryCheckpointStore();
    await checkpointStore.setLastProcessedBlock(1000n);

    const duelResolvedLog = makeDuelResolvedLog(42n, 1025n);

    const onLogs = vi.fn().mockResolvedValue(undefined);
    const httpClient = createMockHttpClient({
      getBlockNumber: vi.fn().mockResolvedValue(1050n),
      getContractEvents: vi.fn().mockResolvedValue([duelResolvedLog]),
    });

    const cfg = createMockConfig();
    const listener = new EventListener(httpClient, null, cfg, onLogs, checkpointStore);

    await listener.start();

    // The onLogs callback should have been called with the DuelResolved event
    expect(onLogs).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          blockNumber: 1025n,
        }),
      ]),
    );

    // Checkpoint should advance past the resolved event
    expect(listener.checkpoint).toBeGreaterThanOrEqual(1025n);

    listener.stop();
  });

  it('G3.3 — worker restarts with bot timer pending → bot timers NOT restored (players re-queue manually)', async () => {
    // Before restart: bot timer was scheduled
    const preRestartQueue = new MatchmakingQueue();
    await preRestartQueue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // scheduleBotMatch would have been called...
    // After restart, pendingTimers map is empty (module-level state reset)

    // --- RESTART ---
    const postRestartQueue = new MatchmakingQueue();

    // No bot timers should be active after restart
    // cancelAllBotTimers is a no-op on fresh start (empty map)
    cancelAllBotTimers();

    // Advance time significantly — no bot should fire
    await vi.advanceTimersByTimeAsync(60_000);

    // Queue is empty, no bot was scheduled
    expect(await postRestartQueue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });

  it('G3.4 — queue state cleared on restart → fresh start, no stale entries', async () => {
    // Pre-restart: queue has entries and in-duel players
    const preRestartQueue = new MatchmakingQueue();
    await preRestartQueue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    await preRestartQueue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
    const match = await preRestartQueue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    expect(await preRestartQueue.getTotalInDuel()).toBe(2);

    // --- RESTART: create fresh queue ---
    const postRestartQueue = new MatchmakingQueue();

    // Fresh queue has zero state
    expect(await postRestartQueue.getTotalWaiting()).toBe(0);
    expect(await postRestartQueue.getTotalInDuel()).toBe(0);
    expect(await postRestartQueue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // Players can join fresh
    const result1 = await postRestartQueue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(result1.success).toBe(true);

    const result2 = await postRestartQueue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
    expect(result2.success).toBe(true);
  });
});
