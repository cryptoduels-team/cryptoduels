/**
 * Tests for engine-detection-wiring.ts — unit tests for the wiring logic.
 *
 * Covers:
 * - Detection disabled (no-op)
 * - Detection enabled: flagged game enqueued (regardless of random draw)
 * - Detection enabled: sampled game enqueued when random draw succeeds
 * - Detection enabled: sampled game NOT enqueued when random draw fails
 * - 0% sample rate never samples non-flagged games
 * - 100% sample rate always samples non-flagged games
 * - Bot game: skipped
 * - Drain waits for in-flight work
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OriginValidator } from '../auth/origin-validator.js';

import type { Config } from '../config.js';
import { TypedEventBus } from '../infra/event-bus.js';
import { createEngineAnalysisQueue } from './engine-analysis-queue.js';
import { wireEngineDetection } from './engine-detection-wiring.js';

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('./engine-analysis-queue.js', () => ({
  createEngineAnalysisQueue: vi.fn(),
}));

vi.mock('../infra/metrics.js', () => ({
  metrics: {
    engineAnalysisJobsSkipped: { increment: vi.fn() },
    engineAnalysisJobsEnqueued: { increment: vi.fn() },
  },
}));

// ── Helpers ──────────────────────────────────────────────────────────────────

const FAKE_ORIGIN_VALIDATOR = {
  patterns: [],
  isAllowedOrigin: () => true,
  isAllowedDomain: () => true,
} as unknown as OriginValidator;

function buildConfig(overrides: Partial<Config> = {}): Config {
  return {
    engineDetectionEnabled: true,
    stockfishPath: '/usr/bin/stockfish',
    engineStdCplThreshold: 80,
    engineCvThreshold: 60,
    engineMinMoves: 8,
    engineQueueMaxPending: 100,
    engineAnalysisConcurrency: 2,
    engineMaxAnalysisMs: 30_000,
    engineNodesPerMove: 500,
    engineSamplePercent: 2,
    // Minimal config — only fields the wiring touches.
    port: 8080,
    chainId: 202601,
    roninRpcUrl: 'https://rpc',
    roninRpcFallbackUrls: '',
    roninWsUrl: '',
    roninWsApiKey: '',
    operatorPrivateKey:
      '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
    vaultAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
    usdcAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
    vrfAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
    siweDomains: FAKE_ORIGIN_VALIDATOR,
    siweVerboseAuthLog: false,
    waypointClientId: undefined,
    nodeEnv: 'test',
    allowedOrigins: FAKE_ORIGIN_VALIDATOR,
    drainingSeconds: 30,
    redisUrl: '',
    botEnabled: false,
    botAddress: '0xb070000000000000000000000000000000000dead' as `0x${string}`,
    botPrivateKey: '',
    botMatchDelayMs: 5000,
    maxQueueWaitMs: 60_000,
    testnetVrfAddress: '' as const,
    vrfAutoFulfillQa: false,
    vrfUseXstate: false,
    vrfTimeoutMs: 300_000,
    vrfCheckIntervalMs: 60_000,
    vaultDeployBlock: 0,
    eventsPollIntervalMs: 2000,
    reaperIntervalMs: 30_000,
    reaperInstantTimeoutMs: 90_000,
    reaperSkillTimeoutMs: 150_000,
    reaperEmergencyTimeoutBlocks: 300,
    reaperVrfTimeoutBlocks: 20,
    trustProxy: false,
    trustedProxyCidrs: [] as readonly string[],
    maxConnectionsPerIp: 3,
    chessTimeLimitMs: 60_000,
    chessMaxConcurrentGames: 100,
    chessBotDelayMinMs: 300,
    chessBotDelayMaxMs: 800,
    chessDisconnectGraceMs: 60_000,
    vrfEstimatorGasPriceFloorGwei: 21,
    vrfEstimatorBufferBps: 15_000,
    vrfCallbackGasLimit: 500_000,
    wsRequestIdReplayWindowMs: 300_000,
    ...overrides,
  } as Config;
}

import type { ChessEndReason } from './types.js';

/** Build a ChessGameEnded event payload. */
function gameEndedPayload(
  overrides: {
    isBot?: boolean;
    reason?: ChessEndReason;
    whiteAddress?: `0x${string}`;
    blackAddress?: `0x${string}`;
    winner?: `0x${string}` | null;
  } = {},
) {
  return {
    duelId: BigInt(42),
    winner: overrides.winner ?? ('0x0000000000000000000000000000000000000001' as `0x${string}`),
    reason: overrides.reason ?? 'checkmate',
    replayLog: [
      {
        move: 'e2e4',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
        timestamp: Date.now(),
      },
    ],
    whiteAddress:
      overrides.whiteAddress ?? ('0x0000000000000000000000000000000000000001' as `0x${string}`),
    blackAddress:
      overrides.blackAddress ?? ('0x0000000000000000000000000000000000000002' as `0x${string}`),
    isBot: overrides.isBot ?? false,
  };
}

/**
 * Create a deterministic random generator that yields a fixed sequence.
 */
function makeSequenceRandom(...values: number[]) {
  let index = 0;
  return () => {
    const val = values[index % values.length];
    index++;
    return val;
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('engine-detection-wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('detection disabled: returns no-op drain', () => {
    const bus = new TypedEventBus();
    const config = buildConfig({ engineDetectionEnabled: false });

    const { drain } = wireEngineDetection({ config, bus });

    // Emit a game-ended event — nothing should happen.
    bus.emit('ChessGameEnded', gameEndedPayload());

    // drain should be a no-op function.
    expect(typeof drain).toBe('function');
  });

  it('detection disabled when stockfish path empty: returns no-op drain', () => {
    const bus = new TypedEventBus();
    const config = buildConfig({ engineDetectionEnabled: true, stockfishPath: '' });

    const { drain } = wireEngineDetection({ config, bus });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(typeof drain).toBe('function');
  });

  it('detection enabled: flagged game enqueued regardless of random draw', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 0 }); // No sampling at all.

    const flaggedCalls: Array<{ duelId: bigint }> = [];
    const wiring = wireEngineDetection({
      config,
      bus,
      random: () => 1.0, // Would fail the draw — but flagged games ignore it.
      isFlagged: ({ duelId }) => {
        flaggedCalls.push({ duelId });
        return true;
      },
    });

    bus.emit('ChessGameEnded', gameEndedPayload({ reason: 'checkmate' }));

    expect(flaggedCalls).toHaveLength(1);
    expect(flaggedCalls[0]!.duelId).toBe(BigInt(42));

    expect(queueEnqueue).toHaveBeenCalledTimes(1);
    const job = queueEnqueue.mock.calls[0]![0];
    expect(job.priority).toBe('flagged');
    expect(job.isBot).toBe(false);
    expect(job.moves).toEqual(['e2e4']);

    // Cleanup.
    wiring.drain();
  });

  it('detection enabled: sampled game enqueued when random draw succeeds', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 2 }); // 2% sample rate.

    // Inject deterministic random: 0.01 → floor(0.01 * 100) = 1, 1 < 2 → sampled.
    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.01),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueEnqueue).toHaveBeenCalledTimes(1);
    const job = queueEnqueue.mock.calls[0]![0];
    expect(job.priority).toBe('sampled');

    wiring.drain();
  });

  it('detection enabled: sampled game NOT enqueued when random draw fails', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 2 });

    // Inject deterministic random: 0.99 → floor(0.99 * 100) = 99, 99 NOT < 2 → not sampled.
    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.99),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    // Random draw 0.99 * 100 = 99, which is NOT < 2, so not enqueued.
    expect(queueEnqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('0% sample rate: non-flagged games are never enqueued', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 0 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.0), // Even 0 < 0 is false.
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    // No enqueue for non-flagged games at 0%.
    expect(queueEnqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('100% sample rate: non-flagged games are always enqueued', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.99), // 99 < 100 → sampled.
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    // Even at boundary 99/100, should always enqueue at 100%.
    expect(queueEnqueue).toHaveBeenCalledTimes(1);
    const job = queueEnqueue.mock.calls[0]![0];
    expect(job.priority).toBe('sampled');

    wiring.drain();
  });

  it('bot game: skipped', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.0),
    });

    bus.emit('ChessGameEnded', gameEndedPayload({ isBot: true }));

    // No enqueue for bot games.
    expect(queueEnqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('drain() forwards to queue drain', async () => {
    const queueDrain = vi.fn().mockResolvedValue(undefined);
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: vi.fn(),
      drain: queueDrain,
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });
    const wiring = wireEngineDetection({ config, bus });

    await wiring.drain();

    expect(queueDrain).toHaveBeenCalledTimes(1);
  });

  it('multiple sequential games with deterministic sequence', () => {
    const queueEnqueue = vi.fn();
    vi.mocked(createEngineAnalysisQueue).mockReturnValue({
      enqueue: queueEnqueue,
      drain: vi.fn().mockResolvedValue(undefined),
      stats: () => ({ pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 }),
    });

    const bus = new TypedEventBus();
    // 5% sample rate: 0,1,2,3,4 → enqueued; 5,6,7,8,9 → not enqueued.
    const config = buildConfig({ engineSamplePercent: 5 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.02, 0.03, 0.04, 0.05, 0.99),
    });

    // 0.02 → 2 < 5 → enqueued (sampled)
    bus.emit('ChessGameEnded', gameEndedPayload());
    // 0.03 → 3 < 5 → enqueued (sampled)
    bus.emit('ChessGameEnded', gameEndedPayload());
    // 0.04 → 4 < 5 → enqueued (sampled)
    bus.emit('ChessGameEnded', gameEndedPayload());
    // 0.05 → 5 NOT < 5 → NOT enqueued
    bus.emit('ChessGameEnded', gameEndedPayload());
    // 0.99 → 99 NOT < 5 → NOT enqueued
    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueEnqueue).toHaveBeenCalledTimes(3);
    expect(queueEnqueue.mock.calls[0]![0].priority).toBe('sampled');
    expect(queueEnqueue.mock.calls[1]![0].priority).toBe('sampled');
    expect(queueEnqueue.mock.calls[2]![0].priority).toBe('sampled');

    wiring.drain();
  });
});
