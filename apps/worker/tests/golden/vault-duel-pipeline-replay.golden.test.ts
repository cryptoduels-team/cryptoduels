/**
 * Golden duel pipeline replay — real captured vault duel events are pushed
 * through EventProcessor.processLogs (the production entry point) and the
 * complete duel effect fan-out is pinned to committed golden files:
 *
 *   - duel state mutations (DuelStateManager end state)
 *   - domain events (TypedEventBus emissions)
 *   - player notifications (WS SessionManager fan-out)
 *   - critical delivery tracking (DeliveryManager)
 *   - matchmaking clears (inDuel invariant restoration)
 *
 * Two passes pin two behaviors with real chain data:
 *  1. First pass: the full effect set of fresh duel processing.
 *  2. Replay pass (same processor, same batch): zero new effects — real-world
 *     proof of txHash:logIndex duel idempotency.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Log, PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { DuelStateManager } from '../../src/duels/state.js';
import { EventProcessor } from '../../src/events/processor.js';
import type { TypedEventBus } from '../../src/infra/event-bus.js';
import type { IMatchmakingQueue } from '../../src/infra/interfaces.js';
import type { DeliveryManager } from '../../src/ws/delivery-manager.js';
import type { SessionManager } from '../../src/ws/sessions.js';
import { canonicalize, canonicalJson, maskTimestamp, maskVolatileFields } from './golden-json.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAPTURED_DUEL_EVENTS_DIR = path.join(__dirname, 'captured-duel-events', 'saigon');
const PINNED_PIPELINE_EFFECTS_DIR = path.join(__dirname, 'pinned-pipeline-effects', 'saigon');

interface CapturedDuelEventFixture {
  meta: { eventName: string; count: number };
  logs: Array<Record<string, unknown>>;
}

const capturedEventFiles = existsSync(CAPTURED_DUEL_EVENTS_DIR)
  ? readdirSync(CAPTURED_DUEL_EVENTS_DIR)
      .filter((f) => f.endsWith('.json'))
      .map(
        (f) =>
          JSON.parse(
            readFileSync(path.join(CAPTURED_DUEL_EVENTS_DIR, f), 'utf8'),
          ) as CapturedDuelEventFixture,
      )
  : [];

/** Chronological deduplicated batch — mirrors EventListener.sortLogs ordering. */
const duelEventBatch: Log[] = capturedEventFiles
  .flatMap((f) => f.logs)
  .map(
    (l) =>
      ({
        address: l.address,
        blockHash: l.blockHash,
        blockNumber: BigInt(l.blockNumber as string),
        data: l.data,
        logIndex: l.logIndex,
        topics: l.topics,
        transactionHash: l.transactionHash,
        transactionIndex: l.transactionIndex,
        removed: l.removed,
      }) as Log,
  )
  .sort(
    (a, b) =>
      Number((a.blockNumber ?? 0n) - (b.blockNumber ?? 0n)) ||
      (a.logIndex ?? 0) - (b.logIndex ?? 0),
  );

/** Recording dependencies: capture every duel effect the processor fans out. */
function makeRecordingDuelDependencies() {
  const duelState = new DuelStateManager();

  const playerNotifications: Array<{ players: string[]; message: unknown }> = [];
  const sessions = {
    // Full surface used by event handlers (R1 finding: missing clearGameType
    // made 16 skill-duel events throw in pass 1 and retry in pass 2, faking
    // non-idempotency in the replay golden).
    clearGameType: vi.fn(),
    markGameType: vi.fn(),
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn((players: string[], message: unknown) => {
      playerNotifications.push({ players: players as string[], message });
    }),
    get: vi.fn().mockReturnValue(undefined),
    register: vi.fn(),
    remove: vi.fn(),
    closeAll: vi.fn(),
    get onlineCount() {
      return 0;
    },
    values: vi.fn(),
    entries: vi.fn(),
  } as unknown as SessionManager;

  const matchmakingClears: string[] = [];
  const matchmaking = {
    clearDuel: vi.fn(async (address: `0x${string}`) => {
      matchmakingClears.push(address);
    }),
  } as unknown as IMatchmakingQueue;

  const duelDomainEvents: Array<{ event: string; payload: unknown }> = [];
  const bus = {
    emit: vi.fn((event: string, payload: unknown) => {
      duelDomainEvents.push({ event, payload });
    }),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as TypedEventBus;

  const criticalDeliveries: unknown[] = [];
  const deliveryManager = {
    trackCritical: vi.fn((_socketId: string, message: unknown) => {
      criticalDeliveries.push(message);
    }),
    acknowledge: vi.fn(),
    clear: vi.fn(),
    get pendingCount() {
      return 0;
    },
  } as unknown as DeliveryManager;

  // Receipt gate: all captured logs came from successful duels' transactions,
  // so the replay exercises the success path end to end.
  const publicClient = {
    getTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    readContract: vi.fn().mockResolvedValue([
      '0x0000000000000000000000000000000000000001', // player1 (VRF tracking read)
      '0x0000000000000000000000000000000000000002', // player2
      1_000000n, // amount
      0, // gameType
      1, // tier
      1, // status ACTIVE
      100n, // createdBlock
      '0x0000000000000000000000000000000000000000000000000000000000000000', // vrfRequestHash
    ]),
  } as unknown as PublicClient;

  const processor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    publicClient,
    '0x3333333333333333333333333333333333333333',
    deliveryManager,
  );

  return {
    duelState,
    processor,
    playerNotifications,
    matchmakingClears,
    duelDomainEvents,
    criticalDeliveries,
  };
}

interface DuelStateSnapshot {
  duelId: string;
  player1: string;
  player2: string;
  gameType: number;
  tierId: number;
  entryAmount: string;
  status: string;
  seed: string | null;
  winner: string | null;
  createdAt: string;
  resolvedAt: string;
}

/** Observable end state of every tracked duel, wall-clock fields masked. */
function dumpDuelState(duelState: DuelStateManager): DuelStateSnapshot[] {
  const duelsMap = (duelState as unknown as { duels: Map<string, unknown> }).duels;
  // Fail loudly if DuelStateManager internals change (R3 finding: a silent
  // `?? []` would make the golden diff vacuous instead of failing).
  if (!(duelsMap instanceof Map)) {
    throw new Error('DuelStateManager internal shape changed — update dumpDuelState');
  }
  const duelIds = duelsMap.keys();
  const snapshots: DuelStateSnapshot[] = [];
  for (const id of duelIds) {
    const duel = duelState.getDuel(id);
    if (!duel) continue;
    snapshots.push({
      duelId: duel.duelId.toString(),
      player1: duel.player1,
      player2: duel.player2,
      gameType: Number(duel.gameType),
      tierId: duel.tierId,
      entryAmount: duel.entryAmount.toString(),
      status: duel.status,
      seed: duel.seed === null ? null : duel.seed.toString(),
      winner: duel.winner,
      createdAt: maskTimestamp(duel.createdAt),
      resolvedAt: maskTimestamp(duel.resolvedAt),
    });
  }
  return snapshots.sort((a, b) => Number(BigInt(a.duelId) - BigInt(b.duelId)));
}

describe('vault duel pipeline — real duel event batch through EventProcessor', () => {
  it('captured duel event corpus provides a non-empty chronological batch', () => {
    expect(capturedEventFiles.length).toBeGreaterThanOrEqual(9);
    expect(duelEventBatch.length).toBeGreaterThan(0);
  });

  it('first pass — full duel effect fan-out matches pinned effects', async () => {
    const deps = makeRecordingDuelDependencies();
    await deps.processor.processLogs(duelEventBatch);

    const duelEffects = {
      processedDuelEvents: duelEventBatch.length,
      domainEvents: deps.duelDomainEvents,
      playerNotifications: deps.playerNotifications,
      criticalDeliveries: deps.criticalDeliveries,
      matchmakingClears: deps.matchmakingClears,
      finalDuelState: dumpDuelState(deps.duelState),
    };

    await expect(canonicalJson(maskVolatileFields(duelEffects))).toMatchFileSnapshot(
      path.join(PINNED_PIPELINE_EFFECTS_DIR, 'duel-pipeline.saigon.golden.json'),
    );
  });

  it('replay pass — duel idempotency: zero new effects on duplicate delivery', async () => {
    const deps = makeRecordingDuelDependencies();
    await deps.processor.processLogs(duelEventBatch);
    const afterFirstPass = {
      domainEvents: deps.duelDomainEvents.length,
      playerNotifications: deps.playerNotifications.length,
      criticalDeliveries: deps.criticalDeliveries.length,
      matchmakingClears: deps.matchmakingClears.length,
      duelState: dumpDuelState(deps.duelState),
    };

    await deps.processor.processLogs(duelEventBatch);

    const replayDelta = {
      newDomainEvents: deps.duelDomainEvents.length - afterFirstPass.domainEvents,
      newPlayerNotifications: deps.playerNotifications.length - afterFirstPass.playerNotifications,
      newCriticalDeliveries: deps.criticalDeliveries.length - afterFirstPass.criticalDeliveries,
      newMatchmakingClears: deps.matchmakingClears.length - afterFirstPass.matchmakingClears,
      duelStateUnchanged:
        JSON.stringify(canonicalize(dumpDuelState(deps.duelState))) ===
        JSON.stringify(canonicalize(afterFirstPass.duelState)),
    };

    // Explicit zero assertions: a violation reads as a clear expectation
    // failure instead of a golden JSON diff (review finding R3-golden-zero).
    expect(replayDelta.newDomainEvents).toBe(0);
    expect(replayDelta.newPlayerNotifications).toBe(0);
    expect(replayDelta.newCriticalDeliveries).toBe(0);
    expect(replayDelta.newMatchmakingClears).toBe(0);
    expect(replayDelta.duelStateUnchanged).toBe(true);

    await expect(canonicalJson(replayDelta)).toMatchFileSnapshot(
      path.join(PINNED_PIPELINE_EFFECTS_DIR, 'duel-pipeline.saigon.replay.golden.json'),
    );
  });
});
