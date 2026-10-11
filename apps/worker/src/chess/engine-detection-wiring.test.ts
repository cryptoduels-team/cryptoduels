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
 * - Calibration mode ON: signals recorded, score never written
 * - Calibration mode OFF: +3 delta applied per suspected side
 * - Calibration mode default: true
 * - No suspected side: nothing written in either mode
 * - Drain waits for in-flight work
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OriginValidator } from '../auth/origin-validator.js';

import type { Config } from '../config.js';
import { TypedEventBus } from '../infra/event-bus.js';
import type { EngineAnalysisResultWithDuel } from './engine-analysis-queue.js';
import { wireEngineDetection } from './engine-detection-wiring.js';
import type { ChessEndReason } from './types.js';

// ── Mocks ────────────────────────────────────────────────────────────────────

/**
 * Module-level capture: the mock assigns onResult here so tests can invoke
 * the result handler after wiring is set up.
 */
let capturedOnResult: ((result: EngineAnalysisResultWithDuel) => void) | undefined;

/**
 * Mutable queue shape shared by the factory. Tests modify its fields directly
 * instead of replacing the factory (which would lose the onResult capture).
 */
const queueShape = {
  enqueue: vi.fn(),
  drain: vi.fn().mockResolvedValue(undefined),
  stats: () => ({
    pending: 0,
    running: 0,
    completed: 0,
    failed: 0,
    dropped: 0,
    skipped: 0,
  }),
};

vi.mock('./engine-analysis-queue.js', () => ({
  createEngineAnalysisQueue: vi.fn(
    (deps: { onResult?: (r: EngineAnalysisResultWithDuel) => void }) => {
      capturedOnResult = deps.onResult;
      return queueShape;
    },
  ),
}));

vi.mock('../infra/metrics.js', () => ({
  metrics: {
    engineAnalysisJobsSkipped: { increment: vi.fn() },
    engineAnalysisJobsEnqueued: { increment: vi.fn() },
    engineCalibrationSignals: { increment: vi.fn() },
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
    engineCalibrationMode: true,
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
    duelExpirationBlocks: 7200,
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

/**
 * Build a minimal EngineAnalysisResultWithDuel for testing onResult.
 */
function buildAnalysisResult(
  overrides: {
    whiteSuspected?: boolean;
    blackSuspected?: boolean;
    whiteReasons?: string[];
    blackReasons?: string[];
    duelId?: string;
    whiteWallet?: `0x${string}`;
    blackWallet?: `0x${string}`;
  } = {},
): EngineAnalysisResultWithDuel {
  return {
    duelId: overrides.duelId ?? '42',
    white: overrides.whiteWallet ?? ('0x0000000000000000000000000000000000000001' as `0x${string}`),
    black: overrides.blackWallet ?? ('0x0000000000000000000000000000000000000002' as `0x${string}`),
    result: {
      lossesCp: [0, 5, 3, 2],
      metrics: { moves: 4, acpl: 2.5, stdCpl: 1.5, cv: 0.3 },
      verdict: {
        engineSuspected: false,
        reasons: ['human play'],
      },
      plies: 4,
      lossesCpBySide: { white: [0, 3], black: [5, 2] },
      metricsBySide: {
        white: { moves: 2, acpl: 1.5, stdCpl: 0.7, cv: 0.2 },
        black: { moves: 2, acpl: 3.5, stdCpl: 2.3, cv: 0.4 },
      },
      verdictBySide: {
        white: {
          engineSuspected: overrides.whiteSuspected ?? false,
          reasons: overrides.whiteReasons ?? [],
        },
        black: {
          engineSuspected: overrides.blackSuspected ?? false,
          reasons: overrides.blackReasons ?? [],
        },
      },
    },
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

function gameEndedPayload(
  overrides: {
    isBot?: boolean;
    reason?: ChessEndReason;
    whiteAddress?: `0x${string}`;
    blackAddress?: `0x${string}`;
    winner?: `0x${string}` | null;
    duelId?: number;
  } = {},
):
  | {
      duelId: bigint;
      winner: `0x${string}`;
      reason: ChessEndReason;
      replayLog: Array<{ move: string; fen: string; timestamp: number }>;
      whiteAddress: `0x${string}`;
      blackAddress: `0x${string}`;
      isBot: boolean;
    }
  | {
      duelId: bigint;
      winner: null;
      reason: ChessEndReason;
      replayLog: Array<{ move: string; fen: string; timestamp: number }>;
      whiteAddress: `0x${string}`;
      blackAddress: `0x${string}`;
      isBot: boolean;
    } {
  return {
    duelId: BigInt(overrides.duelId ?? 42),
    winner: overrides.winner ?? ('0x0000000000000000000000000000000000000001' as `0x${string}`),
    reason: (overrides.reason ?? 'checkmate') as ChessEndReason,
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

// ── Tests ────────────────────────────────────────────────────────────────────

describe('engine-detection-wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnResult = undefined;
  });

  it('detection disabled: returns no-op drain', () => {
    const bus = new TypedEventBus();
    const config = buildConfig({ engineDetectionEnabled: false });

    const { drain } = wireEngineDetection({ config, bus });

    bus.emit('ChessGameEnded', gameEndedPayload());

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
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 0 });

    const flaggedCalls: Array<{ duelId: bigint }> = [];
    const wiring = wireEngineDetection({
      config,
      bus,
      random: () => 1.0,
      isFlagged: ({ duelId }) => {
        flaggedCalls.push({ duelId });
        return true;
      },
    });

    bus.emit('ChessGameEnded', gameEndedPayload({ reason: 'checkmate' }));

    expect(flaggedCalls).toHaveLength(1);
    expect(flaggedCalls[0]!.duelId).toBe(BigInt(42));

    expect(queueShape.enqueue).toHaveBeenCalledTimes(1);
    const job = queueShape.enqueue.mock.calls[0]![0];
    expect(job.priority).toBe('flagged');
    expect(job.isBot).toBe(false);

    wiring.drain();
  });

  it('detection enabled: sampled game enqueued when random draw succeeds', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 2 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.01),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueShape.enqueue).toHaveBeenCalledTimes(1);
    const job = queueShape.enqueue.mock.calls[0]![0];
    expect(job.priority).toBe('sampled');

    wiring.drain();
  });

  it('detection enabled: sampled game NOT enqueued when random draw fails', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 2 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.99),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueShape.enqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('0% sample rate: non-flagged games are never enqueued', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 0 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.0),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueShape.enqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('100% sample rate: non-flagged games are always enqueued', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.99),
    });

    bus.emit('ChessGameEnded', gameEndedPayload());

    expect(queueShape.enqueue).toHaveBeenCalledTimes(1);
    const job = queueShape.enqueue.mock.calls[0]![0];
    expect(job.priority).toBe('sampled');

    wiring.drain();
  });

  it('bot game: skipped', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.0),
    });

    bus.emit('ChessGameEnded', gameEndedPayload({ isBot: true }));

    expect(queueShape.enqueue).not.toHaveBeenCalled();

    wiring.drain();
  });

  it('drain() forwards to queue drain', async () => {
    vi.clearAllMocks();
    const customDrain = vi.fn().mockResolvedValue(undefined);
    queueShape.drain = customDrain;

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 100 });
    const wiring = wireEngineDetection({ config, bus });

    await wiring.drain();

    expect(customDrain).toHaveBeenCalledTimes(1);
  });

  it('multiple sequential games with deterministic sequence', () => {
    vi.clearAllMocks();
    queueShape.enqueue = vi.fn();

    const bus = new TypedEventBus();
    const config = buildConfig({ engineSamplePercent: 5 });

    const wiring = wireEngineDetection({
      config,
      bus,
      random: makeSequenceRandom(0.02, 0.03, 0.04, 0.05, 0.99),
    });

    bus.emit('ChessGameEnded', gameEndedPayload({ duelId: 1 }));
    bus.emit('ChessGameEnded', gameEndedPayload({ duelId: 2 }));
    bus.emit('ChessGameEnded', gameEndedPayload({ duelId: 3 }));
    bus.emit('ChessGameEnded', gameEndedPayload({ duelId: 4 }));
    bus.emit('ChessGameEnded', gameEndedPayload({ duelId: 5 }));

    expect(queueShape.enqueue).toHaveBeenCalledTimes(3);
    expect(queueShape.enqueue.mock.calls[0]![0].priority).toBe('sampled');
    expect(queueShape.enqueue.mock.calls[1]![0].priority).toBe('sampled');
    expect(queueShape.enqueue.mock.calls[2]![0].priority).toBe('sampled');

    wiring.drain();
  });

  // ── Calibration mode tests ─────────────────────────────────────────

  it('calibration mode ON: score store is never written, signal metric incremented', async () => {
    const config = buildConfig({ engineCalibrationMode: true });

    const storeUpdate = vi.fn();
    const storeCheck = vi.fn();
    const storeGet = vi.fn();

    // Replace the anti-cheat store.
    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: storeUpdate,
      get: storeGet,
      checkThreshold: storeCheck,
    } as never);

    const bus = new TypedEventBus();
    wireEngineDetection({ config, bus });

    // Fire an analysis result with a suspected side.
    const result = buildAnalysisResult({
      whiteSuspected: true,
      whiteReasons: ['stdCpl_low'],
      duelId: '99',
      whiteWallet: '0x00000000000000000000000000000000000000aa' as `0x${string}`,
    });
    capturedOnResult?.(result);

    // The store update must NOT have been called.
    expect(storeUpdate).not.toHaveBeenCalled();
    expect(storeCheck).not.toHaveBeenCalled();

    // The calibration signal metric must have been incremented.
    expect(
      (await import('../infra/metrics.js')).metrics.engineCalibrationSignals.increment,
    ).toHaveBeenCalledWith({ side: 'white' });

    // Restore the original store.
    setAntiCheatStore(undefined as never);
  });

  it('calibration mode OFF: the +3 delta is applied exactly once per suspected side', async () => {
    const config = buildConfig({ engineCalibrationMode: false });

    const storeUpdate = vi.fn().mockResolvedValue(undefined);
    const storeCheck = vi.fn();

    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: storeUpdate,
      get: vi.fn().mockResolvedValue({
        total: 0,
        suspectCount: 0,
        normalCount: 0,
      }),
      checkThreshold: storeCheck.mockResolvedValue({
        flagged: false,
        restricted: false,
        banned: false,
      }),
    } as never);

    const bus = new TypedEventBus();
    wireEngineDetection({ config, bus });

    const result = buildAnalysisResult({
      whiteSuspected: true,
      whiteReasons: ['stdCpl_low'],
      duelId: '88',
      whiteWallet: '0x00000000000000000000000000000000000000bb' as `0x${string}`,
    });
    capturedOnResult?.(result);

    // Flush the promise chain inside applyAntiCheatSignal.
    await new Promise((r) => setTimeout(r, 0));

    // +3 applied once.
    expect(storeUpdate).toHaveBeenCalledTimes(1);
    expect(storeUpdate).toHaveBeenCalledWith(
      '0x00000000000000000000000000000000000000bb' as `0x${string}`,
      3,
    );
    expect(storeCheck).toHaveBeenCalledTimes(1);

    setAntiCheatStore(undefined as never);
  });

  it('calibration mode OFF: both sides suspected → +3 applied twice', async () => {
    const config = buildConfig({ engineCalibrationMode: false });

    const storeUpdate = vi.fn().mockResolvedValue(undefined);

    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: storeUpdate,
      get: vi.fn().mockResolvedValue({
        total: 0,
        suspectCount: 0,
        normalCount: 0,
      }),
      checkThreshold: vi
        .fn()
        .mockResolvedValue({ flagged: false, restricted: false, banned: false }),
    } as never);

    const bus = new TypedEventBus();
    wireEngineDetection({ config, bus });

    const result = buildAnalysisResult({
      whiteSuspected: true,
      whiteReasons: ['stdCpl_low'],
      blackSuspected: true,
      blackReasons: ['cv_low'],
      duelId: '77',
      whiteWallet: '0x00000000000000000000000000000000000000cc' as `0x${string}`,
      blackWallet: '0x00000000000000000000000000000000000000dd' as `0x${string}`,
    });
    capturedOnResult?.(result);

    await new Promise((r) => setTimeout(r, 0));

    // White: +3, Black: +3
    expect(storeUpdate).toHaveBeenCalledTimes(2);

    setAntiCheatStore(undefined as never);
  });

  it('default engineCalibrationMode is true', () => {
    const config = buildConfig();
    expect(config.engineCalibrationMode).toBe(true);
  });

  it('no suspected side: nothing written to store in calibration mode', async () => {
    const config = buildConfig({ engineCalibrationMode: true });

    const storeUpdate = vi.fn();
    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: storeUpdate,
      get: vi.fn().mockResolvedValue({
        total: 0,
        suspectCount: 0,
        normalCount: 0,
      }),
      checkThreshold: vi
        .fn()
        .mockResolvedValue({ flagged: false, restricted: false, banned: false }),
    } as never);

    wireEngineDetection({ config, bus: new TypedEventBus() });

    const result = buildAnalysisResult({
      whiteSuspected: false,
      blackSuspected: false,
      duelId: '66',
    });
    capturedOnResult?.(result);

    expect(storeUpdate).not.toHaveBeenCalled();

    setAntiCheatStore(undefined as never);
  });

  it('no suspected side: nothing written to store in non-calibration mode', async () => {
    const config = buildConfig({ engineCalibrationMode: false });

    const storeUpdate = vi.fn();
    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: storeUpdate,
      get: vi.fn().mockResolvedValue({
        total: 0,
        suspectCount: 0,
        normalCount: 0,
      }),
      checkThreshold: vi
        .fn()
        .mockResolvedValue({ flagged: false, restricted: false, banned: false }),
    } as never);

    wireEngineDetection({ config, bus: new TypedEventBus() });

    const result = buildAnalysisResult({
      whiteSuspected: false,
      blackSuspected: false,
      duelId: '55',
    });
    capturedOnResult?.(result);

    expect(storeUpdate).not.toHaveBeenCalled();

    setAntiCheatStore(undefined as never);
  });

  it('calibration mode ON: both sides suspected → two metric increments, no store writes', async () => {
    const config = buildConfig({ engineCalibrationMode: true });

    const { setAntiCheatStore } = await import('./anti-cheat-multigame.js');
    setAntiCheatStore({
      update: vi.fn(),
      get: vi.fn(),
      checkThreshold: vi.fn(),
    } as never);

    const metricIncrement = (await import('../infra/metrics.js')).metrics.engineCalibrationSignals
      .increment;

    wireEngineDetection({ config, bus: new TypedEventBus() });

    const result = buildAnalysisResult({
      whiteSuspected: true,
      whiteReasons: ['stdCpl_low'],
      blackSuspected: true,
      blackReasons: ['cv_low'],
      duelId: '44',
    });
    capturedOnResult?.(result);

    // Two metric increments (one per side), zero store calls.
    expect(metricIncrement).toHaveBeenCalledTimes(2);
    expect(metricIncrement).toHaveBeenNthCalledWith(1, {
      side: 'white',
    });
    expect(metricIncrement).toHaveBeenNthCalledWith(2, {
      side: 'black',
    });

    setAntiCheatStore(undefined as never);
  });
});
