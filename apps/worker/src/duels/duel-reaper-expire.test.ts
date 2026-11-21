/**
 * Focused tests for attemptExpire — the ADR-0021 reaper attempt.
 *
 * Covers: success (writeContract → read EXPIRED → reap), already handled,
 * still active (revert), no vault address, and nonce-queue routing (S3 gate).
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { logger } from '../logger.js';
import { attemptExpire } from './duel-reaper-attempts.js';
import { type Mocks, makeDuel } from './duel-reaper-test-helpers.js';

/** Extend makeMocks with writeContract for attemptExpire tests. */
function makeExpireMocks(): Mocks & { publicClient: Record<string, ReturnType<typeof vi.fn>> } {
  const mocks = {
    duelState: {
      getActiveDuels: vi.fn().mockReturnValue([]),
      resolveDuel: vi.fn(),
      cancelDuel: vi.fn(),
      getVrfRequestsForDuel: vi.fn().mockReturnValue([]),
      clearVrfRequest: vi.fn(),
      expireDuel: vi.fn(),
    },
    creator: {
      emergencyCancel: vi.fn(),
      resolveFallback: vi.fn(),
    },
    matchmaking: {
      clearDuel: vi.fn().mockResolvedValue(undefined),
    },
    sessions: {
      notifyPlayer: vi.fn().mockReturnValue(true),
    },
    publicClient: {
      readContract: vi.fn(),
      writeContract: vi.fn(),
      getBlockNumber: vi.fn().mockResolvedValue(1000n),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
      getContractEvents: vi.fn().mockResolvedValue([]),
      getLogs: vi.fn().mockResolvedValue([]),
    },
  };
  return mocks;
}

describe('attemptExpire', () => {
  let mocks: ReturnType<typeof makeExpireMocks>;
  const VAULT = '0x1111111111111111111111111111111111111111' as `0x${string}`;
  const mockCreator = { emergencyCancel: vi.fn(), resolveFallback: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeExpireMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('A.1 — on-chain expire succeeds → self-heal in-memory', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockResolvedValue('0xtx' as `0x${string}`);
    // After write, readContract returns EXPIRED status
    mocks.publicClient.readContract.mockResolvedValueOnce(
      // First call: duels() inside attemptExpire (the on-chain status check)
      [
        PLAYER_A,
        PLAYER_B,
        1_000_000n,
        0,
        1,
        BigInt(DuelStatus.EXPIRED),
        100n,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      ],
    );

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    // reapDuel internally calls duelState.cancelDuel()
    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
  });

  it('A.7 — injected nonce queue serializes the refund and its nonce reaches writeContract', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockResolvedValue('0xtx' as `0x${string}`);
    // After write, readContract returns EXPIRED status
    mocks.publicClient.readContract.mockResolvedValueOnce([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.EXPIRED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);
    const enqueue = vi.fn(async (_id: string, send: (nonce: number) => Promise<string>) => send(7));

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
        nonceQueue: { enqueue } as never,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    // The queue owns the nonce; the key must not start with 'createDuel:' so
    // the hourly volume cap never gates a player refund.
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0]).toBe('expireDuel:1');
    expect(mocks.publicClient.writeContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'expireDuel', nonce: 7 }),
    );
  });

  it('A.8 — queue-less expire warns reaper:expire_no_nonce_queue; the queue branch stays silent', async () => {
    const warnSpy = vi.spyOn(logger, 'warn');
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockResolvedValue('0xtx' as `0x${string}`);
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.EXPIRED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);

    // Queue-less legacy send must be visible in production logs.
    await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      'reaper:expire_no_nonce_queue',
      expect.objectContaining({ duelId: '1' }),
    );
    warnSpy.mockClear();

    // With the queue the refund is serialized and the queue-less warn must not fire.
    const enqueue = vi.fn(async (_id: string, send: (nonce: number) => Promise<string>) => send(7));
    await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
        nonceQueue: { enqueue } as never,
      },
      duel,
      '1',
      Date.now(),
    );
    expect(warnSpy).not.toHaveBeenCalledWith('reaper:expire_no_nonce_queue', expect.anything());
    warnSpy.mockRestore();
  });

  it('A.2 — writeContract reverts → still active → return false', async () => {
    const duel = makeDuel();
    // writeContract throws (e.g. DuelExpiredTooEarly)
    mocks.publicClient.writeContract.mockRejectedValue(
      new Error('DuelExpiredTooEarly(1, 1000, 1100)'),
    );
    // After the failed write, readContract returns ACTIVE
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.ACTIVE),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(false);
  });

  it('A.3 — no vault address → return false immediately', async () => {
    const duel = makeDuel();

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: undefined,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(false);
    expect(mocks.publicClient.writeContract).not.toHaveBeenCalled();
  });

  it('A.4 — already handled on-chain (RESOLVED) → self-heal with the REAL winner from logs', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockRejectedValue(new Error('DuelNotActive'));
    // After write, readContract returns RESOLVED
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.RESOLVED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);
    // R3 selfheal-fabricated-winner: the winner/seed must come from the
    // DuelResolved event log, never fabricated (player1/seed 0).
    mocks.publicClient.getLogs.mockResolvedValue([{ args: { winner: PLAYER_B, seed: 424242n } }]);

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', PLAYER_B, 424242n);
  });

  it('A.6 — getLogs RPC error → no fabricated winner, cleanup still happens', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockRejectedValue(new Error('DuelNotActive'));
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.RESOLVED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);
    mocks.publicClient.getLogs.mockRejectedValue(new Error('rate limit exceeded'));

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledTimes(2);
  });

  it('A.5 — RESOLVED on-chain but logs unavailable → no fabricated winner, state untouched', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockRejectedValue(new Error('DuelNotActive'));
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.RESOLVED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);
    mocks.publicClient.getLogs.mockResolvedValue([]); // log not found

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    // Never fabricate a winner — leave reconciliation to the event replay path.
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    // Matchmaking cleanup still happens (funds are on-chain safe).
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledTimes(2);
  });

  it('A.5 — already handled on-chain (CANCELLED) → self-heal as cancelled', async () => {
    const duel = makeDuel();
    mocks.publicClient.writeContract.mockRejectedValue(new Error('DuelNotActive'));
    // After write, readContract returns CANCELLED
    mocks.publicClient.readContract.mockResolvedValue([
      PLAYER_A,
      PLAYER_B,
      1_000_000n,
      0,
      1,
      BigInt(DuelStatus.CANCELLED),
      100n,
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    ]);

    const result = await attemptExpire(
      {
        publicClient: mocks.publicClient as never,
        creator: mockCreator as never,
        duelState: mocks.duelState as never,
        matchmaking: mocks.matchmaking as never,
        sessions: mocks.sessions as never,
        vaultAddress: VAULT,
      },
      duel,
      '1',
      Date.now(),
    );

    expect(result).toBe(true);
    // Should call cancelDuel for CANCELLED status
    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
  });
});
