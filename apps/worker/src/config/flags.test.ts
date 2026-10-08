import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { recordResolvedDuelActivity, resetActivityFeedEnabled } from '../infra/activity-feed.js';
import { applyWorkerFlags, isWorkerFlagEnabled } from './flags.js';

function makeConfig(featureFlags?: Record<string, string>) {
  return {
    port: 8080,
    chainId: 202601,
    roninRpcUrl: 'http://localhost',
    roninRpcFallbackUrls: '',
    roninWsUrl: '',
    roninWsApiKey: '',
    operatorPrivateKey:
      '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
    vaultAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    usdcAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    vrfAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    siweDomains: {
      validateOrigin: () => true,
    } as unknown as import('../auth/origin-validator.js').OriginValidator,
    siweVerboseAuthLog: false,
    waypointClientId: undefined,
    nodeEnv: 'test' as const,
    allowedOrigins: {
      validateOrigin: () => true,
    } as unknown as import('../auth/origin-validator.js').OriginValidator,
    drainingSeconds: 30,
    maxQueueWaitMs: 60_000,
    redisUrl: '',
    botEnabled: false,
    botPrivateKey: '' as const,
    botAddress: '' as const,
    botMatchDelayMs: 5000,
    testnetVrfAddress: '' as const,
    vrfAutoFulfillQa: false,
    vrfUseXstate: false,
    vaultDeployBlock: 0,
    vrfTimeoutMs: 300_000,
    vrfCheckIntervalMs: 60_000,
    roninPollingIntervalMs: 250,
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
    stockfishPath: '',
    engineDetectionEnabled: false,
    engineAnalysisConcurrency: 1,
    engineNodesPerMove: 50_000,
    engineMaxAnalysisMs: 30_000,
    engineQueueMaxPending: 100,
    engineSamplePercent: 2,
    engineStdCplThreshold: 80,
    engineCvThreshold: 60,
    engineMinMoves: 8,
    engineCalibrationMode: true,
    featureFlags: featureFlags ?? {},
  } as const;
}

describe('isWorkerFlagEnabled', () => {
  it('returns true for an "on" flag in the config map', () => {
    const config = makeConfig({ 'activity-feed': 'on' });
    expect(isWorkerFlagEnabled(config, 'activity-feed')).toBe(true);
  });

  it('returns false for an "off" flag', () => {
    const config = makeConfig({ 'activity-feed': 'off' });
    expect(isWorkerFlagEnabled(config, 'activity-feed')).toBe(false);
  });

  it('returns the fallback when the flag is absent from the config map', () => {
    const config = makeConfig({ 'other-flag': 'on' });
    expect(isWorkerFlagEnabled(config, 'missing-flag', undefined, true)).toBe(true);
    expect(isWorkerFlagEnabled(config, 'missing-flag', undefined, false)).toBe(false);
  });

  it('respects the featureFlags map from config (empty map = no flags enabled)', () => {
    const config = makeConfig({});
    expect(isWorkerFlagEnabled(config, 'anything')).toBe(false);
  });

  it('respects the featureFlags map from config (null/undefined = no flags enabled)', () => {
    const config = makeConfig(undefined);
    expect(isWorkerFlagEnabled(config, 'anything')).toBe(false);
  });

  it('resolves a rollout percentage for a known subject', () => {
    const config = makeConfig({ 'rollout-flag': '50%' });
    // bucketOf('rollout-flag', 'alice') = 3531 → 3531 < 5000 → enabled
    const enabled = isWorkerFlagEnabled(config, 'rollout-flag', 'alice');
    expect(enabled).toBe(true);
  });
});

/**
 * `applyWorkerFlags` is the wiring that pushes the flag map into subsystems
 * which cannot read config directly (the activity feed producer). It is tested
 * through its observable effect: whether the producer writes to Redis.
 */
describe('applyWorkerFlags', () => {
  function makeRedis() {
    const exec = vi.fn(async () => []);
    const lpush = vi.fn();
    const ltrim = vi.fn();
    const set = vi.fn();
    return {
      pipeline: vi.fn(() => ({ lpush, ltrim, set, exec })),
    } as unknown as Parameters<typeof recordResolvedDuelActivity>[0];
  }

  it('turns the activity-feed producer OFF when the flag is off', async () => {
    resetActivityFeedEnabled();
    applyWorkerFlags(makeConfig({ 'activity-feed': 'off' }) as unknown as Config);
    const redis = makeRedis();
    await recordResolvedDuelActivity(redis, { duelId: '1' } as never);
    expect(
      (redis as unknown as { pipeline: ReturnType<typeof vi.fn> }).pipeline,
    ).not.toHaveBeenCalled();
  });

  it('leaves the producer ON when the flag is absent (default-on)', async () => {
    resetActivityFeedEnabled();
    applyWorkerFlags(makeConfig({}) as unknown as Config);
    const redis = makeRedis();
    await recordResolvedDuelActivity(redis, { duelId: '1' } as never);
    expect(
      (redis as unknown as { pipeline: ReturnType<typeof vi.fn> }).pipeline,
    ).toHaveBeenCalled();
  });
});
