/**
 * Shared test helpers for processor.test.ts and siblings.
 * NOT a test file — no .test. suffix so vitest does not collect it.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { vi } from 'vitest';
import {
  CHESS,
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
} from '../__tests__/factories/constants.js';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor } from './processor.js';

export { CHESS, COIN_FLIP, PLAYER1, PLAYER2 };

export const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
export const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build a mock Log with properly encoded topics + data from vault ABI.
 * Uses encodeEventTopics for indexed params and encodeAbiParameters for non-indexed.
 */
export function makeLog(
  eventName: string,
  args: Record<string, unknown>,
  overrides?: Partial<Log>,
): Log {
  // Cast to AbiEvent at the boundary: vaultAbi entries narrow as a discriminated
  // union but the const-tuple inferred shape (anonymous: false literal) doesn't
  // structurally match the wider AbiEvent type from viem.
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  // Encode topics (event selector + indexed params).
  // `eventName` is widened to `string` for our generic helper; cast at the
  // viem call boundary because encodeEventTopics' const-narrowed eventName
  // type cannot accept an arbitrary string.
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: eventName as
      | 'DuelCreated'
      | 'DuelResolved'
      | 'DuelCancelled'
      | 'Deposited'
      | 'Withdrawn'
      | 'SkillDuelResolved'
      | 'SkillDuelDrawDecided',
    args: args as Record<string, unknown>,
  }) as [`0x${string}`, ...`0x${string}`[]];

  // Encode non-indexed params as data
  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexedInputs = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map((i: AbiParameter) => args[i.name ?? '']);
  const data =
    nonIndexedInputs.length > 0
      ? encodeAbiParameters(nonIndexedInputs as readonly AbiParameter[], nonIndexedValues)
      : '0x';

  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber: 100n,
    data,
    logIndex: overrides?.logIndex ?? 0,
    topics,
    transactionHash: overrides?.transactionHash ?? TX_HASH,
    transactionIndex: 0,
    removed: false,
    ...overrides,
  } as Log;
}

export function makeSessions(): SessionManager {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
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
}

export function makeDeliveryManager(): DeliveryManager {
  return {
    trackCritical: vi.fn(),
    acknowledge: vi.fn(),
    clear: vi.fn(),
    get pendingCount() {
      return 0;
    },
  } as unknown as DeliveryManager;
}

export function makeBus(): TypedEventBus {
  return {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as TypedEventBus;
}

// Explicit return type: vitest 5's inferred vi.fn() types reference the
// non-portable internal `Procedure` type (TS2883 under declaration emit).
export function makePublicClient(
  vrfHash = '0x0000000000000000000000000000000000000000000000000000000000000000',
): { readContract: ReturnType<typeof vi.fn> } {
  return {
    readContract: vi.fn().mockResolvedValue([
      PLAYER1, // player1
      PLAYER2, // player2
      1_000000n, // amount
      0, // gameType
      1, // tier
      1, // status (ACTIVE)
      100n, // createdBlock
      vrfHash, // vrfRequestHash
    ]),
  };
}

// ── Setup ─────────────────────────────────────────────────────────────

export interface TestContext {
  duelState: DuelStateManager;
  sessions: SessionManager;
  matchmaking: MatchmakingQueue;
  bus: TypedEventBus;
  deliveryManager: DeliveryManager;
  publicClient: ReturnType<typeof makePublicClient>;
  processor: EventProcessor;
}

export function createTestContext(opts?: {
  noDeliveryManager?: boolean;
  vrfHash?: string;
}): TestContext {
  const duelState = new DuelStateManager();
  const sessions = makeSessions();
  const matchmaking = new MatchmakingQueue();
  const bus = makeBus();
  const deliveryManager = opts?.noDeliveryManager ? undefined : makeDeliveryManager();
  const publicClient = makePublicClient(opts?.vrfHash);

  const processor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    publicClient as unknown as import('viem').PublicClient,
    VAULT,
    deliveryManager as unknown as DeliveryManager,
  );

  return {
    duelState,
    sessions,
    matchmaking,
    bus,
    deliveryManager: deliveryManager as DeliveryManager,
    publicClient,
    processor,
  };
}

export function seedActiveDuel(
  ctx: TestContext,
  duelId = 1n,
  gameType: GameType = COIN_FLIP,
): void {
  ctx.duelState.addDuel({
    duelId,
    player1: PLAYER1.toLowerCase() as `0x${string}`,
    player2: PLAYER2.toLowerCase() as `0x${string}`,
    gameType,
    tierId: 1,
    entryAmount: 1_000000n,
    status: WorkerDuelStatus.ACTIVE,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
  });
}
