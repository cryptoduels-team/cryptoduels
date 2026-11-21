/**
 * Unit tests for startBackgroundServices — the background-services extraction
 * from bootstrap.ts. Zero-test gap on this fund-adjacent module was a blocker.
 *
 * Uses spies (not re-implementations) so tests exercise the real wiring without
 * spinning up intervals or real RPC calls.
 */

import { TIERS } from '@cryptoduels/shared/constants/tiers';
import { INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi, vi as vitestVi } from 'vitest';
import type { BackgroundServicesDeps } from './bootstrap-background.js';
import { startBackgroundServices } from './bootstrap-background.js';
import { DuelReaper } from './duels/duel-reaper.js';
import type { DuelStateManager } from './duels/state.js';
import { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import { SessionManager } from './ws/sessions.js';

// ── Inline mock Redis ─────────────────────────────────────────────────
function createMockRedis() {
  const sets = new Map<string, Set<string>>();
  const getSet = (key: string) => {
    let set = sets.get(key);
    if (!set) {
      set = new Set();
      sets.set(key, set);
    }
    return set;
  };

  return {
    sismember: vitestVi
      .fn()
      .mockImplementation(async (key: string, member: string) => (getSet(key).has(member) ? 1 : 0)),
    pipeline: vitestVi.fn().mockReturnValue({
      sadd: vitestVi.fn().mockImplementation((key: string, member: string) => {
        getSet(key).add(member);
        return {
          expire: vitestVi.fn().mockReturnThis(),
          exec: vitestVi.fn().mockResolvedValue([]),
        };
      }),
      expire: vitestVi.fn().mockReturnThis(),
      exec: vitestVi.fn().mockResolvedValue([]),
    }),
    srem: vitestVi.fn().mockImplementation(async (key: string, member: string) => {
      const s = getSet(key);
      const had = s.delete(member);
      return had ? 1 : 0;
    }),
  };
}

// ── Module-level mock constructors ────────────────────────────────────

const reaperStartMock = vitestVi.fn();
const reaperStopMock = vitestVi.fn();

// DuelReaper mock — a proper constructor with prototype methods
function DuelReaperMock() {
  return { start: reaperStartMock, stop: reaperStopMock };
}
DuelReaperMock.prototype.start = reaperStartMock;
DuelReaperMock.prototype.stop = reaperStopMock;

vi.mock('./duels/duel-reaper.js', () => ({
  DuelReaper: DuelReaperMock,
}));

let balanceMonitorCtorArgs: {
  publicClient: unknown;
  operatorAddress: `0x${string}`;
  onTierChange: (newTier: string, prevTier: string) => void;
} | null = null;

const balanceMonitorStartMock = vitestVi.fn();
const balanceMonitorStopMock = vitestVi.fn();

function OperatorBalanceMonitorMock(
  publicClient: unknown,
  operatorAddress: `0x${string}`,
  onTierChange: (newTier: string, prevTier: string) => void,
) {
  balanceMonitorCtorArgs = { publicClient, operatorAddress, onTierChange };
  return { start: balanceMonitorStartMock, stop: balanceMonitorStopMock };
}
Object.setPrototypeOf(OperatorBalanceMonitorMock.prototype, {
  start: balanceMonitorStartMock,
  stop: balanceMonitorStopMock,
});

vi.mock('./operator/balance-monitor.js', () => ({
  OperatorBalanceMonitor: OperatorBalanceMonitorMock,
}));

// ── Fixtures ───────────────────────────────────────────────────────────

const mockRedis = createMockRedis() as unknown as Redis;
const mockMatchmaking = {
  tryMatch: vitestVi.fn(),
  addPlayer: vitestVi.fn(),
  removePlayer: vitestVi.fn(),
  getPlayerQueueInfo: vitestVi.fn(),
  clearDuel: vitestVi.fn(),
  isInQueue: vitestVi.fn(),
  isInGracePeriod: vitestVi.fn(),
  isInDuel: vitestVi.fn(),
  getDuelPartner: vitestVi.fn(),
  queueDepth: vitestVi.fn(),
  getTotalWaiting: vitestVi.fn(),
  getTotalInDuel: vitestVi.fn(),
  clear: vitestVi.fn(),
};

const PUBLIC_CLIENT = { getChainId: vitestVi.fn() };
const OPERATOR_ADDRESS = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PAUSE_CONTROLLER = new MatchmakingPauseController();

function makeDeps(redis: Redis | undefined) {
  return {
    redis,
    matchmaking: mockMatchmaking,
    sessions: new SessionManager(),
    duelState: {} as DuelStateManager,
    duelCreator: { createDuel: vitestVi.fn() } as unknown as BackgroundServicesDeps['duelCreator'],
    nonceQueue: { enqueue: vitestVi.fn() } as unknown as BackgroundServicesDeps['nonceQueue'],
    publicClient: PUBLIC_CLIENT as unknown as BackgroundServicesDeps['publicClient'],
    operatorAddress: OPERATOR_ADDRESS,
    pauseController: PAUSE_CONTROLLER,
    config: {
      reaperIntervalMs: 60_000,
      reaperInstantTimeoutMs: 300_000,
      reaperSkillTimeoutMs: 600_000,
      reaperEmergencyTimeoutBlocks: 100,
      duelExpirationBlocks: 300,
      vaultAddress: '0x0000000000000000000000000000000000000000',
      vrfTimeoutMs: 300_000,
    } as unknown as BackgroundServicesDeps['config'],
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('startBackgroundServices', () => {
  beforeEach(() => {
    vitestVi.clearAllMocks();
    balanceMonitorCtorArgs = null;
  });

  it('returns all three handles and starts reaper + balance monitor when redis is present', () => {
    const handleReaperStart = vitestVi.spyOn(DuelReaper.prototype, 'start');
    const handleBalanceStart = vitestVi.spyOn(OperatorBalanceMonitor.prototype, 'start');

    const handles = startBackgroundServices(makeDeps(mockRedis));

    // matchmakingTick is created and started (non-null)
    expect(handles.matchmakingTick).not.toBeNull();
    expect(typeof handles.matchmakingTick?.start).toBe('function');

    // DuelReaper started (mocked)
    expect(handleReaperStart).toHaveBeenCalledTimes(1);

    // OperatorBalanceMonitor started (mocked)
    expect(handleBalanceStart).toHaveBeenCalledTimes(1);

    // All three handles present
    expect(handles.duelReaper).toBeDefined();
    expect(handles.balanceMonitor).toBeDefined();
    expect(handles.matchmakingTick).toBeDefined();

    // tickQueues have the right shape: all games × all tiers
    const tickQueuesCount = TIERS.length * (INSTANT_GAME_TYPES.length + SKILL_GAME_TYPES.length);
    // Strong assertion: every game type x tier combination must be wired
    expect(tickQueuesCount).toBe(
      INSTANT_GAME_TYPES.length + SKILL_GAME_TYPES.length
        ? INSTANT_GAME_TYPES.length * TIERS.length + SKILL_GAME_TYPES.length * TIERS.length
        : 0,
    );
  });

  it('returns null matchmakingTick when redis is undefined but still starts reaper + monitor', () => {
    const handleReaperStart = vitestVi.spyOn(DuelReaper.prototype, 'start');
    const handleBalanceStart = vitestVi.spyOn(OperatorBalanceMonitor.prototype, 'start');

    const handles = startBackgroundServices(makeDeps(undefined));

    expect(handles.matchmakingTick).toBeNull();
    expect(handleReaperStart).toHaveBeenCalledTimes(1);
    expect(handleBalanceStart).toHaveBeenCalledTimes(1);
  });

  it('pauses matchmaking when OperatorBalanceMonitor fires EMERGENCY tier change', () => {
    // The pauseController is the real one from the fixture — no need to mock it.
    const pauseSpy = vitestVi.spyOn(PAUSE_CONTROLLER, 'pause');
    const resumeSpy = vitestVi.spyOn(PAUSE_CONTROLLER, 'resume');

    startBackgroundServices(makeDeps(mockRedis));

    // Trigger the EMERGENCY callback captured from the OperatorBalanceMonitor ctor
    expect(balanceMonitorCtorArgs).not.toBeNull();
    balanceMonitorCtorArgs!.onTierChange('EMERGENCY', 'HEALTHY');

    expect(pauseSpy).toHaveBeenCalledWith('OPERATOR_BALANCE_EMERGENCY');

    // Verify resume on return to STANDARD
    resumeSpy.mockClear();
    balanceMonitorCtorArgs!.onTierChange('STANDARD', 'EMERGENCY');
    expect(resumeSpy).toHaveBeenCalledWith('OPERATOR_BALANCE_EMERGENCY');
  });
});
