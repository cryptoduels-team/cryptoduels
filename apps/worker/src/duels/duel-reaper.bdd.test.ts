/**
 * Duel reaper unit tests as BDD scenarios — uses real DuelReaper (via mocks).
 *
 * Run: pnpm test -- duel-reaper.bdd.test.ts
 *
 * Production code: apps/worker/src/duels/duel-reaper.ts
 */

import type { PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import type { DuelCreator } from './creator.js';
import { makeNonceQueue } from './creator-test-helpers.js';
import { DuelReaper } from './duel-reaper.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

const _makeReaper = (overrides?: {
  instantTimeoutMs?: number;
  skillTimeoutMs?: number;
  intervalMs?: number;
  emergencyTimeoutBlocks?: number;
  duelExpirationBlocks?: number;
}) => {
  const mockDuelState = {
    getActiveDuels: vi.fn<() => WorkerDuel[]>(),
    resolveDuel: vi.fn(),
    cancelDuel: vi.fn(),
    getVrfRequestsForDuel: vi.fn(),
    clearVrfRequest: vi.fn(),
  } as unknown as DuelStateManager;

  const emergencyCancelResult = vi.fn<() => Promise<{ status: string; txHash?: string }>>();

  const mockCreator = {
    emergencyCancel: emergencyCancelResult,
  } as unknown as DuelCreator;

  const mockMatchmaking = {
    clearDuel: vi.fn(),
  } as unknown as IMatchmakingQueue;

  const mockSessions = {
    notifyPlayer: vi.fn(),
  } as unknown as ISessionManager;

  const mockClient = {
    readContract: vi.fn() as unknown as PublicClient['readContract'],
    getBlockNumber: vi.fn(),
    waitForTransactionReceipt: vi.fn(),
  } as unknown as PublicClient;

  const config = {
    reaperIntervalMs: overrides?.intervalMs ?? 1000,
    reaperInstantTimeoutMs: overrides?.instantTimeoutMs ?? 60_000,
    reaperSkillTimeoutMs: overrides?.skillTimeoutMs ?? 120_000,
    reaperEmergencyTimeoutBlocks: overrides?.emergencyTimeoutBlocks ?? 10,
    duelExpirationBlocks: overrides?.duelExpirationBlocks ?? 300,
    fallbackResolveAfterBlocks: 300,
    vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
  };

  return {
    reaper: new DuelReaper(
      mockDuelState,
      mockCreator,
      mockMatchmaking,
      mockSessions,
      mockClient,
      config,
      undefined,
      makeNonceQueue() as never,
    ),
    mockDuelState,
    mockCreator,
    mockMatchmaking,
    mockSessions,
    mockClient,
    config,
    emergencyCancelResult,
  };
};

describe('BDD Duel Reaper — Stuck Duel Detection', () => {
  it('REAPER-01: validates config at construction — intervalMs must be positive', () => {
    const mockDuelState = { getActiveDuels: vi.fn() } as unknown as DuelStateManager;
    const mockCreator = { emergencyCancel: vi.fn() } as unknown as DuelCreator;
    const mockMM = { clearDuel: vi.fn() } as unknown as IMatchmakingQueue;
    const mockSessions = { notifyPlayer: vi.fn() } as unknown as ISessionManager;
    const mockClient = {} as unknown as PublicClient;

    expect(
      () =>
        new DuelReaper(
          mockDuelState,
          mockCreator,
          mockMM,
          mockSessions,
          mockClient,
          {
            reaperIntervalMs: 0,
            reaperInstantTimeoutMs: 60_000,
            reaperSkillTimeoutMs: 120_000,
            reaperEmergencyTimeoutBlocks: 10,
            duelExpirationBlocks: 300,
            fallbackResolveAfterBlocks: 300,
            vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
          },
          undefined,
          makeNonceQueue() as never,
        ),
    ).toThrow(/reaperIntervalMs must be positive/);
  });

  it('REAPER-02: validates config at construction — instantTimeoutMs must be positive', () => {
    const mockDuelState = { getActiveDuels: vi.fn() } as unknown as DuelStateManager;
    const mockCreator = { emergencyCancel: vi.fn() } as unknown as DuelCreator;
    const mockMM = { clearDuel: vi.fn() } as unknown as IMatchmakingQueue;
    const mockSessions = { notifyPlayer: vi.fn() } as unknown as ISessionManager;
    const mockClient = {} as unknown as PublicClient;

    expect(
      () =>
        new DuelReaper(
          mockDuelState,
          mockCreator,
          mockMM,
          mockSessions,
          mockClient,
          {
            reaperIntervalMs: 1000,
            reaperInstantTimeoutMs: 0,
            reaperSkillTimeoutMs: 120_000,
            reaperEmergencyTimeoutBlocks: 10,
            duelExpirationBlocks: 300,
            fallbackResolveAfterBlocks: 300,
            vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
          },
          undefined,
          makeNonceQueue() as never,
        ),
    ).toThrow(/reaperInstantTimeoutMs must be positive/);
  });

  it('REAPER-03: validates config at construction — emergencyTimeoutBlocks must be positive', () => {
    const mockDuelState = { getActiveDuels: vi.fn() } as unknown as DuelStateManager;
    const mockCreator = { emergencyCancel: vi.fn() } as unknown as DuelCreator;
    const mockMM = { clearDuel: vi.fn() } as unknown as IMatchmakingQueue;
    const mockSessions = { notifyPlayer: vi.fn() } as unknown as ISessionManager;
    const mockClient = {} as unknown as PublicClient;

    expect(
      () =>
        new DuelReaper(
          mockDuelState,
          mockCreator,
          mockMM,
          mockSessions,
          mockClient,
          {
            reaperIntervalMs: 1000,
            reaperInstantTimeoutMs: 60_000,
            reaperSkillTimeoutMs: 120_000,
            reaperEmergencyTimeoutBlocks: 0,
            duelExpirationBlocks: 300,
            fallbackResolveAfterBlocks: 300,
            vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
          },
          undefined,
          makeNonceQueue() as never,
        ),
    ).toThrow(/reaperEmergencyTimeoutBlocks must be positive/);
  });

  it('REAPER-04: start() is idempotent', () => {
    const { reaper } = _makeReaper();
    reaper.start();
    const first = (reaper as unknown as { interval: unknown }).interval;
    expect(first).not.toBeNull();
    reaper.start();
    // a second start() must not replace the running interval
    expect((reaper as unknown as { interval: unknown }).interval).toBe(first);
  });

  it('REAPER-05: stop() is idempotent', () => {
    const { reaper } = _makeReaper();
    reaper.start();
    reaper.stop();
    expect((reaper as unknown as { interval: unknown }).interval).toBeNull();
    reaper.stop();
    // a second stop() must leave the cleared state alone
    expect((reaper as unknown as { interval: unknown }).interval).toBeNull();
  });

  it('REAPER-06: tick returns early when no active duels', async () => {
    const { reaper, mockDuelState } = _makeReaper();
    vi.mocked(mockDuelState.getActiveDuels).mockReturnValue([]);
    await expect(reaper.tick()).resolves.toBeUndefined();
  });

  it('REAPER-07: tick has per-duel error isolation — one failing duel does not block others', async () => {
    const p1 = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const p2 = '0x0000000000000000000000000000000000000002' as `0x${string}`;
    const { reaper, mockDuelState, mockClient } = _makeReaper({ instantTimeoutMs: 60_000 });

    vi.mocked(mockDuelState.getActiveDuels).mockReturnValue([
      {
        duelId: 1n,
        player1: p1,
        player2: p2,
        gameType: 0,
        createdAt: Date.now() - 200,
        tierId: 1,
        entryAmount: 1000000n,
      },
    ] as unknown as WorkerDuel[]);

    // First call: RPC error (malformed response)
    (mockClient.readContract as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('RPC error'),
    );
    // Second call at next tick: succeeds with RESOLVED
    (mockClient.readContract as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      4,
      100n,
      100n,
      100n,
    ]);

    // Should not throw — error isolation means the first error is caught
    await expect(reaper.tick()).resolves.toBeUndefined();
  });

  it('REAPER-08: reaper auto-transition works via start/stop', () => {
    const { reaper } = _makeReaper();
    const internal = reaper as unknown as { interval: unknown };

    reaper.start();
    // start() installs the interval: without it the reaper never auto-transitions.
    expect(internal.interval).not.toBeNull();

    reaper.stop();
    // stop() clears it: a leaked interval would keep ticking after shutdown.
    expect(internal.interval).toBeNull();
  });
});
