/**
 * Event listener — dry-run replay tests.
 *
 * Covers:
 *   D1: Dry-run mode does not persist checkpoint to Redis
 *   D2: Normal mode does persist checkpoint to Redis
 */

import type { PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { ICheckpointStore } from '../infra/interfaces.js';
import { EventListener } from './listener.js';

/** Minimal config partial — satisfies Config so the constructor accepts it. */
const mockConfig: Config = {
  port: 8080,
  chainId: 202601,
  roninRpcUrl: 'http://localhost:8545',
  roninRpcFallbackUrls: '',
  roninWsUrl: 'ws://localhost:8545',
  roninWsApiKey: '',
  operatorPrivateKey: '0x0000000000000000000000000000000000000000000000000000000000000000',
  vaultAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
  usdcAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
  vrfAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`,
  siweDomains: {
    validateOrigin: () => true,
    fromEnv: () => ({ validateOrigin: () => true }),
  } as unknown as import('../auth/origin-validator.js').OriginValidator,
  siweVerboseAuthLog: false,
  waypointClientId: undefined,
  nodeEnv: 'test',
  allowedOrigins: {
    validateOrigin: () => true,
    fromEnv: () => ({ validateOrigin: () => true }),
  } as unknown as import('../auth/origin-validator.js').OriginValidator,
  drainingSeconds: 30,
  maxQueueWaitMs: 60_000,
  redisUrl: '',
  botEnabled: false,
  botPrivateKey: '' as const,
  botAddress: '' as const,
  botMatchDelayMs: 5_000,
  testnetVrfAddress: '' as const,
  vrfAutoFulfillQa: false,
  vrfUseXstate: false,
  vaultDeployBlock: 0,
  vrfTimeoutMs: 300_000,
  vrfCheckIntervalMs: 60_000,
  eventsPollIntervalMs: 2_000,
  reaperIntervalMs: 30_000,
  reaperInstantTimeoutMs: 90_000,
  reaperSkillTimeoutMs: 150_000,
  reaperEmergencyTimeoutBlocks: 300,
  duelExpirationBlocks: 300,
  fallbackResolveAfterBlocks: 300,
  trustProxy: false,
  trustedProxyCidrs: [],
  maxConnectionsPerIp: 3,
  chessTimeLimitMs: 60_000,
  chessMaxConcurrentGames: 100,
  chessBotDelayMinMs: 300,
  chessBotDelayMaxMs: 800,
  chessDisconnectGraceMs: 60_000,
  vrfEstimatorGasPriceFloorGwei: 21,
  vrfEstimatorBufferBps: 15000,
  vrfCallbackGasLimit: 500_000,
  wsRequestIdReplayWindowMs: 300_000,
  stockfishPath: '',
  engineDetectionEnabled: false,
  engineAnalysisConcurrency: 1,
  engineNodesPerMove: 500,
  engineMaxAnalysisMs: 30_000,
  engineQueueMaxPending: 100,
  engineSamplePercent: 2,
  engineStdCplThreshold: 80,
  engineCvThreshold: 60,
  engineMinMoves: 8,
  engineCalibrationMode: true,
  internalRateLimitSecret: 'test',
} as unknown as Config;

describe('EventListener — dry-run', () => {
  // ── D1: Dry-run does not write Redis ────────────────────────────────

  it('D1.1 — dry-run mode does not persist checkpoint to Redis', async () => {
    const setLastBlockSpy = vi.fn().mockResolvedValue(undefined);
    const checkpointStore = {
      getLastProcessedBlock: vi.fn().mockResolvedValue(50n),
      setLastProcessedBlock: setLastBlockSpy,
    } as unknown as ICheckpointStore;

    const onLogsSpy = vi.fn().mockResolvedValue(undefined);
    const mockClient = {
      getBlockNumber: vi.fn().mockResolvedValue(100n),
      getBlock: vi.fn().mockResolvedValue({ number: 100n }),
      getContractEvents: vi.fn().mockResolvedValue([]),
    } as unknown as PublicClient;

    const listener = new EventListener(mockClient, null, mockConfig, onLogsSpy, checkpointStore);

    // Enable dry-run for testing
    listener.setDryRun(true);

    try {
      // Trigger replay to exercise the dry-run code path
      await listener.start();

      // In dry-run mode, checkpointStore.setLastProcessedBlock must NOT be called
      expect(setLastBlockSpy).not.toHaveBeenCalled();

      // onLogs must also not be called (events are only logged, not processed)
      expect(onLogsSpy).not.toHaveBeenCalled();
    } finally {
      // start() arms a real 2s polling timer (wsClient null → startPolling);
      // stop() clears it so no timer outlives the test.
      listener.stop();
    }
  });

  it('D1.2 — dry-run processes events but skips onLogs', async () => {
    const setLastBlockSpy = vi.fn().mockResolvedValue(undefined);
    const checkpointStore = {
      getLastProcessedBlock: vi.fn().mockResolvedValue(0n),
      setLastProcessedBlock: setLastBlockSpy,
    } as unknown as ICheckpointStore;

    const onLogsSpy = vi.fn().mockResolvedValue(undefined);
    const mockClient = {
      getBlockNumber: vi.fn().mockResolvedValue(100n),
      getBlock: vi.fn().mockResolvedValue({ number: 100n }),
      getContractEvents: vi.fn().mockResolvedValue([]),
    } as unknown as PublicClient;

    const listener = new EventListener(mockClient, null, mockConfig, onLogsSpy, checkpointStore);

    // Enable dry-run
    listener.setDryRun(true);

    // Directly call processLogs with mock logs (public test accessor)
    await listener.__testProcessLogs([], 10n);

    // setLastProcessedBlock NOT called in dry-run
    expect(setLastBlockSpy).not.toHaveBeenCalled();
    // onLogs NOT called in dry-run
    expect(onLogsSpy).not.toHaveBeenCalled();
  });

  // ── D2: Normal mode persists checkpoint ─────────────────────────────

  it('D2.1 — normal mode persists checkpoint to Redis', async () => {
    const setLastBlockSpy = vi.fn().mockResolvedValue(undefined);
    const checkpointStore = {
      getLastProcessedBlock: vi.fn().mockResolvedValue(50n),
      setLastProcessedBlock: setLastBlockSpy,
    } as unknown as ICheckpointStore;

    const onLogsSpy = vi.fn().mockResolvedValue(undefined);
    const mockClient = {
      getBlockNumber: vi.fn().mockResolvedValue(100n),
      getBlock: vi.fn().mockResolvedValue({ number: 100n }),
      getContractEvents: vi.fn().mockResolvedValue([]),
    } as unknown as PublicClient;

    const listener = new EventListener(mockClient, null, mockConfig, onLogsSpy, checkpointStore);

    // Dry-run OFF (default)
    listener.setDryRun(false);

    // processLogs with empty logs — still persists checkpoint
    await listener.__testProcessLogs([], 60n);

    // In normal mode, checkpointStore.setLastProcessedBlock IS called
    expect(setLastBlockSpy).toHaveBeenCalledWith(60n);
  });
});
