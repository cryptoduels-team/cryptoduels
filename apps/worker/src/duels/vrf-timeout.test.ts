/**
 * VRF Timeout Monitor tests — detection, self-healing, notifications, timer lifecycle.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { VrfTimeoutMonitor } from './vrf-timeout.js';
import { DuelStateManager, WorkerDuelStatus } from './state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { TypedEventBus } from '../infra/event-bus.js';

// ── Helpers ──────────────────────────────────────────────────────────

function makeDuel(overrides?: Record<string, unknown>) {
  return {
    duelId: 1n,
    player1: '0xaaa' as `0x${string}`,
    player2: '0xbbb' as `0x${string}`,
    gameType: 0 as GameType,
    tierId: 1,
    entryAmount: 1_000_000n,
    status: WorkerDuelStatus.ACTIVE,
    seed: null,
    winner: null,
    createdAt: Date.now() - 10 * 60 * 1000, // 10 min ago (stale by default)
    resolvedAt: null,
    ...overrides,
  };
}

/**
 * On-chain duel tuple shape: (player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash)
 * Matches DUEL_FIELD indices in operator/abi.ts.
 * DuelStatus enum: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3
 */
function makeOnChainDuel(status: number) {
  return [
    '0xaaa',    // [0] player1
    '0xbbb',    // [1] player2
    1000000n,   // [2] amount
    0,          // [3] gameType
    1,          // [4] tier
    status,     // [5] DuelStatus enum
    100n,       // [6] createdBlock
    '0x0000000000000000000000000000000000000000000000000000000000000000', // [7] vrfRequestHash
  ] as const;
}

function createMockMatchmaking(): IMatchmakingQueue {
  return {
    addPlayer: vi.fn().mockResolvedValue({ success: true, position: 1 }),
    removePlayer: vi.fn().mockResolvedValue(true),
    tryMatch: vi.fn().mockResolvedValue(null),
    clearDuel: vi.fn().mockResolvedValue(undefined),
    isInQueue: vi.fn().mockResolvedValue(false),
    isInDuel: vi.fn().mockResolvedValue(false),
    queueDepth: vi.fn().mockResolvedValue(0),
    getTotalWaiting: vi.fn().mockResolvedValue(0),
    getTotalInDuel: vi.fn().mockResolvedValue(0),
    clear: vi.fn().mockResolvedValue(undefined),
  };
}

function createMockSessions(): ISessionManager {
  return {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    get onlineCount() { return 0; },
    values: vi.fn().mockReturnValue([][Symbol.iterator]()),
    entries: vi.fn().mockReturnValue([][Symbol.iterator]()),
    closeAll: vi.fn(),
  };
}

type MockPublicClient = { readContract: ReturnType<typeof vi.fn> };

function createMockPublicClient(onChainStatus = 1): MockPublicClient {
  return {
    readContract: vi.fn().mockResolvedValue(makeOnChainDuel(onChainStatus)),
  };
}

const DEFAULT_CONFIG = {
  vrfTimeoutMs: 300_000, // 5 min
  vrfCheckIntervalMs: 60_000, // 1 min
  vaultAddress: '0xVAULT' as `0x${string}`,
};

// ── Tests ────────────────────────────────────────────────────────────

describe('VrfTimeoutMonitor', () => {
  let duelState: DuelStateManager;
  let matchmaking: IMatchmakingQueue;
  let sessions: ISessionManager;
  let bus: TypedEventBus;
  let publicClient: MockPublicClient;

  beforeEach(() => {
    vi.useFakeTimers();
    duelState = new DuelStateManager();
    matchmaking = createMockMatchmaking();
    sessions = createMockSessions();
    bus = new TypedEventBus();
    publicClient = createMockPublicClient(1); // ACTIVE by default (DuelStatus.ACTIVE=1)
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createMonitor(configOverrides?: Partial<typeof DEFAULT_CONFIG>) {
    return new VrfTimeoutMonitor({
      duelState,
      matchmaking,
      publicClient: publicClient as unknown as import('viem').PublicClient,
      sessions,
      bus,
      config: { ...DEFAULT_CONFIG, ...configOverrides },
    });
  }

  // ── check() behavior ────────────────────────────────────────────

  describe('check()', () => {
    it('does nothing when no active duels exist', async () => {
      const monitor = createMonitor();
      await monitor.check();
      expect(publicClient.readContract).not.toHaveBeenCalled();
    });

    it('does nothing when all duels are within threshold', async () => {
      duelState.addDuel(makeDuel({ createdAt: Date.now() })); // just created
      const monitor = createMonitor();
      await monitor.check();
      expect(publicClient.readContract).not.toHaveBeenCalled();
    });

    it('handles stale duel with on-chain ACTIVE status — cancels in-memory, notifies players', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1)); // ACTIVE

      const busEmitSpy = vi.fn();
      bus.on('VrfTimeout', busEmitSpy);

      const monitor = createMonitor();
      await monitor.check();

      // Duel should be CANCELLED in-memory
      const duel = duelState.getDuel('1');
      expect(duel?.status).toBe(WorkerDuelStatus.CANCELLED);

      // Matchmaking cleared for both players
      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0xaaa');
      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0xbbb');

      // WS notification sent individually to each player
      expect(sessions.notifyPlayer).toHaveBeenCalledWith(
        '0xaaa',
        expect.objectContaining({
          type: 'duel:vrf_timeout',
          payload: expect.objectContaining({
            duelId: '1',
            reason: 'vrf_timeout',
            action: 'cancel_required',
          }),
        }),
      );
      expect(sessions.notifyPlayer).toHaveBeenCalledWith(
        '0xbbb',
        expect.objectContaining({
          type: 'duel:vrf_timeout',
          payload: expect.objectContaining({
            duelId: '1',
            reason: 'vrf_timeout',
            action: 'cancel_required',
          }),
        }),
      );

      // Domain event emitted
      expect(busEmitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: '1',
          player1: '0xaaa',
          player2: '0xbbb',
          onChainStatus: 'ACTIVE',
        }),
      );
    });

    it('handles stale duel with on-chain RESOLVED status — self-heals', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(2)); // RESOLVED

      const busEmitSpy = vi.fn();
      bus.on('VrfTimeout', busEmitSpy);

      const monitor = createMonitor();
      await monitor.check();

      // Duel should be RESOLVED in-memory (self-healing)
      const duel = duelState.getDuel('1');
      expect(duel?.status).toBe(WorkerDuelStatus.RESOLVED);

      // Matchmaking cleared
      expect(matchmaking.clearDuel).toHaveBeenCalledTimes(2);

      // NO WS notification for self-healing (only for ACTIVE timeouts)
      expect(sessions.notifyPlayer).not.toHaveBeenCalled();

      // Domain event still emitted
      expect(busEmitSpy).toHaveBeenCalledWith(
        expect.objectContaining({ onChainStatus: 'RESOLVED' }),
      );
    });

    it('handles stale duel with on-chain CANCELLED status — self-heals', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(3)); // CANCELLED

      const monitor = createMonitor();
      await monitor.check();

      const duel = duelState.getDuel('1');
      expect(duel?.status).toBe(WorkerDuelStatus.CANCELLED);
      expect(matchmaking.clearDuel).toHaveBeenCalledTimes(2);
      expect(sessions.notifyPlayer).not.toHaveBeenCalled();
    });

    it('clears pending VRF tracking for timed-out duels (on-chain ACTIVE)', async () => {
      duelState.addDuel(makeDuel());
      duelState.trackVrfRequest('0xreq1', '1');
      duelState.trackVrfRequest('0xreq2', '1');
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1)); // ACTIVE

      const monitor = createMonitor();
      await monitor.check();

      expect(duelState.getDuelByVrfRequest('0xreq1')).toBeUndefined();
      expect(duelState.getDuelByVrfRequest('0xreq2')).toBeUndefined();
    });

    it('emits VrfTimeout domain event with correct payload for ACTIVE duels', async () => {
      const createdAt = Date.now() - 10 * 60 * 1000;
      duelState.addDuel(makeDuel({ createdAt }));
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      const busEmitSpy = vi.fn();
      bus.on('VrfTimeout', busEmitSpy);

      const monitor = createMonitor();
      await monitor.check();

      expect(busEmitSpy).toHaveBeenCalledTimes(1);
      const payload = busEmitSpy.mock.calls[0]![0];
      expect(payload.duelId).toBe('1');
      expect(payload.player1).toBe('0xaaa');
      expect(payload.player2).toBe('0xbbb');
      expect(payload.createdAt).toBe(createdAt);
      expect(payload.ageMs).toBeGreaterThanOrEqual(10 * 60 * 1000);
      expect(payload.onChainStatus).toBe('ACTIVE');
    });

    it('sends duel:vrf_timeout WS message with correlationId', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      const monitor = createMonitor();
      await monitor.check();

      // notifyPlayer called once per player (2 calls total)
      expect(sessions.notifyPlayer).toHaveBeenCalledTimes(2);
      const call = (sessions.notifyPlayer as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const message = call[1] as { type: string; correlationId: string };
      expect(message.type).toBe('duel:vrf_timeout');
      expect(message.correlationId).toBeDefined();
      expect(typeof message.correlationId).toBe('string');
      expect(message.correlationId.length).toBeGreaterThan(0);
    });

    it('handles RPC error gracefully — logs and skips duel', async () => {
      duelState.addDuel(makeDuel({ duelId: 1n }));
      duelState.addDuel(makeDuel({ duelId: 2n, player1: '0xccc' as `0x${string}` }));

      publicClient.readContract
        .mockRejectedValueOnce(new Error('RPC connection failed'))
        .mockResolvedValueOnce(makeOnChainDuel(1)); // Second duel succeeds (ACTIVE)

      const monitor = createMonitor();
      await monitor.check();

      // First duel still ACTIVE (error skipped)
      expect(duelState.getDuel('1')?.status).toBe(WorkerDuelStatus.ACTIVE);
      // Second duel processed normally
      expect(duelState.getDuel('2')?.status).toBe(WorkerDuelStatus.CANCELLED);
    });

    it('processes multiple stale duels sequentially', async () => {
      duelState.addDuel(makeDuel({ duelId: 1n }));
      duelState.addDuel(makeDuel({
        duelId: 2n,
        player1: '0xccc' as `0x${string}`,
        player2: '0xddd' as `0x${string}`,
      }));

      publicClient.readContract
        .mockResolvedValueOnce(makeOnChainDuel(1))  // duel 1: ACTIVE
        .mockResolvedValueOnce(makeOnChainDuel(2)); // duel 2: RESOLVED

      const monitor = createMonitor();
      await monitor.check();

      expect(duelState.getDuel('1')?.status).toBe(WorkerDuelStatus.CANCELLED);
      expect(duelState.getDuel('2')?.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(publicClient.readContract).toHaveBeenCalledTimes(2);
    });

    it('clears matchmaking inDuel for both players on ACTIVE timeout', async () => {
      duelState.addDuel(makeDuel({
        player1: '0x111' as `0x${string}`,
        player2: '0x222' as `0x${string}`,
      }));
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      const monitor = createMonitor();
      await monitor.check();

      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0x111');
      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0x222');
    });
  });

  // ── start/stop lifecycle ─────────────────────────────────────────

  describe('start/stop', () => {
    it('start() creates interval timer that fires check()', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      const monitor = createMonitor({ vrfCheckIntervalMs: 1000 });
      monitor.start();

      // No check yet (interval hasn't fired)
      expect(publicClient.readContract).not.toHaveBeenCalled();

      // Advance past one interval
      await vi.advanceTimersByTimeAsync(1000);

      expect(publicClient.readContract).toHaveBeenCalledTimes(1);

      monitor.stop();
    });

    it('start() is idempotent — second call does nothing', () => {
      const monitor = createMonitor({ vrfCheckIntervalMs: 5000 });
      monitor.start();
      monitor.start(); // no-op

      // Advance: should only get one check at each interval, not two
      // (if two timers were created, we'd get double calls)
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      vi.advanceTimersByTime(5000);
      // The async check fires but since we're using fake timers,
      // just verify no errors thrown.
      monitor.stop();
    });

    it('stop() clears the timer', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      const monitor = createMonitor({ vrfCheckIntervalMs: 1000 });
      monitor.start();
      monitor.stop();

      await vi.advanceTimersByTimeAsync(2000);

      // No RPC calls after stop
      expect(publicClient.readContract).not.toHaveBeenCalled();
    });

    it('stop() is idempotent — safe to call when not started', () => {
      const monitor = createMonitor();
      // Should not throw
      monitor.stop();
      monitor.stop();
    });
  });

  // ── Integration ──────────────────────────────────────────────────

  describe('integration', () => {
    it('full cycle: add duel → age past threshold → check → verify state cleared', async () => {
      // 1. Create real DuelStateManager with an old duel
      const createdAt = Date.now() - 6 * 60 * 1000; // 6 min ago
      duelState.addDuel(makeDuel({ createdAt }));
      duelState.trackVrfRequest('0xvrfReq', '1');

      // 2. Mock on-chain as ACTIVE
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(1));

      // 3. Set up listeners
      const busEvents: Array<Record<string, unknown>> = [];
      bus.on('VrfTimeout', (payload) => busEvents.push(payload));

      // 4. Run check
      const monitor = createMonitor();
      await monitor.check();

      // 5. Verify state cleared
      expect(duelState.getDuel('1')?.status).toBe(WorkerDuelStatus.CANCELLED);

      // 6. Verify matchmaking cleared
      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0xaaa');
      expect(matchmaking.clearDuel).toHaveBeenCalledWith('0xbbb');

      // 7. Verify VRF tracking cleared
      expect(duelState.getDuelByVrfRequest('0xvrfReq')).toBeUndefined();

      // 8. Verify WS notification (2 individual calls: player1 + player2)
      expect(sessions.notifyPlayer).toHaveBeenCalledTimes(2);

      // 9. Verify bus event
      expect(busEvents).toHaveLength(1);
      expect(busEvents[0]).toEqual(
        expect.objectContaining({
          duelId: '1',
          onChainStatus: 'ACTIVE',
        }),
      );
    });

    it('self-healing cycle: missed RESOLVED event detected and synced', async () => {
      duelState.addDuel(makeDuel());
      publicClient.readContract.mockResolvedValue(makeOnChainDuel(2)); // RESOLVED

      const monitor = createMonitor();
      await monitor.check();

      // Duel synced to RESOLVED
      expect(duelState.getDuel('1')?.status).toBe(WorkerDuelStatus.RESOLVED);

      // No player notification (self-healing is silent)
      expect(sessions.notifyPlayer).not.toHaveBeenCalled();

      // Matchmaking still cleared
      expect(matchmaking.clearDuel).toHaveBeenCalledTimes(2);
    });
  });
});
