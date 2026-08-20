/**
 * BDDScenario — domain-level facade for BDD step definitions.
 *
 * Wraps testCapa1 + worker fields with semantic getter methods,
 * so step definitions speak the domain language instead of accessing
 * internal maps, balances, and managers directly.
 *
 * Migration strategy: wrapper progresivo.
 * - Existing step defs using `this.state.testCapa1.duelState` continue working.
 * - New step defs use `this.state.scenario.getDuelStatus(id)`.
 * - Migration per domain following ADR-007 (Auth → Deposit → Withdraw → etc.).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { TypedEventBus } from '../src/infra/event-bus.js';
import type { FakeSocket } from './bdd-fake-ws.js';
import type { BDDWorker, TestableDuelState, TestableSessionManager } from './bdd-helpers.js';

// ── Type helpers ────────────────────────────────────────────────────────────

type DuelStatus = 'WAITING' | 'MATCHED' | 'ACTIVE' | 'RESOLVED' | 'CANCELLED';

interface WSMessage {
  type: string;
  payload: Record<string, unknown>;
}

// ── Interface ────────────────────────────────────────────────────────────────

export interface BDDScenarioInterface {
  // ── Duel state (reads) ────────────────────────────────────
  getDuelStatus(id: string): DuelStatus | undefined;
  getDuelPlayer(id: string, index: 0 | 1): string | undefined;
  getDuelEntryAmount(id: string): bigint | undefined;
  hasDuel(id: string): boolean;

  // ── Duel state (mutators) ─────────────────────────────────
  setDuelStatus(id: string, status: DuelStatus): void;
  addDuel(
    id: string,
    player1: `0x${string}`,
    player2: `0x${string}`,
    gameType: GameType,
    tierId: number,
    entryAmount: bigint,
  ): void;

  // ── Messages / WS (reads) ─────────────────────────────────
  getLastMessage(playerAddress: string, type?: string): WSMessage | undefined;
  getAllMessages(playerAddress: string): WSMessage[];

  // ── Session management ────────────────────────────────────
  registerPlayer(address: `0x${string}`, socket: FakeSocket): void;
  removePlayer(address: `0x${string}`): void;

  // ── USDC / Vault ──────────────────────────────────────────
  getBalance(playerAddress: string): bigint;

  // ── Matchmaking queue ─────────────────────────────────────
  isPlayerInQueue(playerAddress: string): Promise<boolean>;
  getQueueDepth(gameType: GameType, tierId: number): Promise<number>;

  // ── Saga state ────────────────────────────────────────────
  isSagaStarted(duelId: string): boolean;
  isSagaCompensated(duelId: string): boolean;

  // ── Events ────────────────────────────────────────────────
  getLastEvent(eventName: string): unknown;
  hasEvent(eventName: string): boolean;
}

type Capa1 = {
  duelState: TestableDuelState | null;
  bus: TypedEventBus | null;
  sessionManager: TestableSessionManager | null;
};

// ── Implementation ──────────────────────────────────────────────────────────

export class BDDScenario implements BDDScenarioInterface {
  private testCapa1: Capa1 | null;
  private worker: BDDWorker | null;
  /** Captures the most recent payload per event name from the bus. */
  private lastEvents = new Map<string, unknown>();

  constructor(worker: BDDWorker | null, testCapa1: Capa1 | null) {
    this.worker = worker;
    this.testCapa1 = testCapa1;

    // Subscribe to bus events so we can answer getLastEvent/hasEvent
    if (testCapa1?.bus) {
      const bus = testCapa1.bus;
      // Capture all known domain events by subscribing with a no-op handler
      // that stores the payload. Node requires at least one listener for emit.
      const storeEvent = (event: string, payload: unknown) => {
        this.lastEvents.set(event, payload);
      };
      bus.on('DuelCreated', (p) => storeEvent('DuelCreated', p));
      bus.on('DuelResolved', (p) => storeEvent('DuelResolved', p));
      bus.on('DuelCancelled', (p) => storeEvent('DuelCancelled', p));
      bus.on('PlayerMatched', (p) => storeEvent('PlayerMatched', p));
      bus.on('MatchmakingUpdated', (p) => storeEvent('MatchmakingUpdated', p));
      bus.on('BalanceChanged', (p) => storeEvent('BalanceChanged', p));
      bus.on('ChessGameEnded', (p) => storeEvent('ChessGameEnded', p));
      bus.on('PongGameEnded', (p) => storeEvent('PongGameEnded', p));
    }
  }

  /** Clear the event capture map (call between scenarios). */
  reset(): void {
    this.lastEvents.clear();
  }

  // ── Duel state ────────────────────────────────────────────────────

  getDuelStatus(id: string): DuelStatus | undefined {
    const record = this.testCapa1?.duelState?.getDuel(id);
    return record?.status as DuelStatus | undefined;
  }

  getDuelPlayer(id: string, index: 0 | 1): string | undefined {
    const record = this.testCapa1?.duelState?.getDuel(id);
    if (!record) return undefined;
    return index === 0 ? record.player1 : record.player2;
  }

  getDuelEntryAmount(id: string): bigint | undefined {
    return this.testCapa1?.duelState?.getDuel(id)?.entryAmount;
  }

  hasDuel(id: string): boolean {
    return this.testCapa1?.duelState?.getDuel(id) !== undefined;
  }

  setDuelStatus(id: string, status: DuelStatus): void {
    this.testCapa1?.duelState?.setDuelStatus(id, status);
  }

  addDuel(
    id: string,
    player1: `0x${string}`,
    player2: `0x${string}`,
    gameType: GameType,
    tierId: number,
    entryAmount: bigint,
  ): void {
    this.testCapa1?.duelState?.addDuel(id, player1, player2, gameType, tierId, entryAmount);
  }

  // ── Messages / WS ──────────────────────────────────────────────

  getLastMessage(playerAddress: string, type?: string): WSMessage | undefined {
    const all = this.getAllMessages(playerAddress);
    if (type) {
      for (let i = all.length - 1; i >= 0; i--) {
        if (all[i].type === type) return all[i];
      }
      return undefined;
    }
    return all[all.length - 1];
  }

  getAllMessages(playerAddress: string): WSMessage[] {
    const mgr = this.testCapa1?.sessionManager;
    if (!mgr) return [];
    const sent = (mgr as unknown as Record<string, unknown>).messagesSent;
    if (Array.isArray(sent)) return sent as WSMessage[];
    const map = sent as Map<string, WSMessage[]> | undefined;
    return map?.get(playerAddress) ?? [];
  }

  registerPlayer(address: `0x${string}`, socket: FakeSocket): void {
    this.testCapa1?.sessionManager?.register(address, socket);
  }

  removePlayer(address: `0x${string}`): void {
    this.testCapa1?.sessionManager?.remove(address);
  }

  // ── USDC / Vault ──────────────────────────────────────────────────

  getBalance(playerAddress: string): bigint {
    return this.worker?.vault?.getUsdcBalance(playerAddress as `0x${string}`) ?? 0n;
  }

  // ── Matchmaking queue ──────────────────────────────────────────

  async isPlayerInQueue(playerAddress: string): Promise<boolean> {
    const q = this.worker?.matchmaking;
    if (!q) return false;
    return q.isInQueue(playerAddress as `0x${string}`);
  }

  async getQueueDepth(gameType: GameType, tierId: number): Promise<number> {
    const q = this.worker?.matchmaking;
    if (!q) return 0;
    return q.queueDepth(tierId, gameType);
  }

  // ── Saga state ──────────────────────────────────────────────────

  isSagaStarted(duelId: string): boolean {
    const saga = this.worker?.mockSaga;
    const started = (saga as unknown as Record<string, unknown>)?.started;
    if (typeof started === 'boolean') return started;
    const startedDuels = (saga as unknown as Record<string, unknown>)?.startedDuels as
      | string[]
      | undefined;
    return startedDuels?.includes(duelId) ?? false;
  }

  isSagaCompensated(duelId: string): boolean {
    const saga = this.worker?.mockSaga;
    const compensated = (saga as unknown as Record<string, unknown>)?.compensated;
    if (typeof compensated === 'boolean') return compensated;
    const compensatedDuels = (saga as unknown as Record<string, unknown>)?.compensatedDuels as
      | string[]
      | undefined;
    return compensatedDuels?.includes(duelId) ?? false;
  }

  // ── Events ────────────────────────────────────────────────────

  getLastEvent(eventName: string): unknown {
    return this.lastEvents.get(eventName);
  }

  hasEvent(eventName: string): boolean {
    return this.lastEvents.has(eventName);
  }
}
