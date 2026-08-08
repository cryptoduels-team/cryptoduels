/**
 * MockCreateDuelSaga — same-process mock of createDuelSaga for BDD tests.
 *
 * Provides the same interface as production createDuelSaga but operates
 * entirely in-memory without calling operator, RPC, or on-chain methods.
 *
 * Used by accept-bot BDD scenarios where the bot match flow needs to
 * simulate escrow → duel creation → notification without blockchain.
 *
 * Capa 2: BDD mock infrastructure
 */

import { randomUUID } from 'node:crypto';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { TestableVault } from '../src/testable-vault.js';
import type { TestableDuelState, DuelRecord } from './bdd-testable-duel-state.js';
import type { TypedEventBus } from '../src/infra/event-bus.js';
import type { TestableSessionManager } from './bdd-session-manager.js';
import { logger } from '../src/logger.js';

// ── Mock saga result ────────────────────────────────────────────────────

export interface MockSagaResult {
  /** The generated duel ID. */
  duelId: string;
  /** Events emitted by the vault (deposits). */
  vaultEvents: Array<{ type: string; player: string; amount: bigint }>;
  /** Notifications sent to players. */
  notifications: Array<{ address: string; message: ServerMessage }>;
  /** Events emitted by the bus. */
  busEvents: Array<{ type: string; payload: Record<string, unknown> }>;
  /** Whether the saga completed successfully. */
  success: boolean;
  /** Error message if it failed. */
  error?: string;
}

// ── MockCreateDuelSaga ────────────────────────────────────────────────────

/**
 * In-memory mock of createDuelSaga for BDD test scenarios.
 *
 * Implements the same saga flow:
 * 1. Notify players: match:pending
 * 2. Deposit escrow via TestableVault
 * 3. Register duel in TestableDuelState
 * 4. Emit bus event
 * 5. Notify players: duel:created
 *
 * Does NOT call operator, RPC, or on-chain methods.
 */
export class MockCreateDuelSaga {
  private _duelIdCounter = 0;

  constructor(
    private readonly vault: TestableVault,
    private readonly duelState: TestableDuelState,
    private readonly bus: TypedEventBus,
    private readonly sessionManager: TestableSessionManager,
  ) {}

  /**
   * Execute a mock createDuel saga.
   *
   * @param duelId - The duel ID (e.g. "DUEL-00001")
   * @param player1 - Player 1 address
   * @param player2 - Player 2 address
   * @param gameType - Game type (0 = CoinFlip, 1 = Dice, 2 = HigherLower)
   * @param tierId - Tier ID
   * @param entryAmount - Entry amount in USDC (6 decimals, as BigInt)
   * @returns MockSagaResult with all emitted events and notifications
   */
  async mockCreate(
    duelId: string,
    player1: `0x${string}`,
    player2: `0x${string}`,
    gameType: GameType,
    tierId: number,
    entryAmount: bigint,
  ): Promise<MockSagaResult> {
    const result: MockSagaResult = {
      duelId,
      vaultEvents: [],
      notifications: [],
      busEvents: [],
      success: true,
    };

    try {
      // Step 1: Notify both players — match:pending
      this.sessionManager.notifyPlayers([player1, player2], {
        type: 'match:pending',
        payload: { gameType, tier: tierId },
      });
      this._recordNotifications(result, [player1, player2], {
        type: 'match:pending',
        payload: { gameType, tier: tierId },
      });

      // Step 2: Deposit escrow for both players
      const p1Deposit = await this.vault.deposit(entryAmount, player1);
      result.vaultEvents.push(...p1Deposit.events.map((e) => ({ ...e, player: e.player.toLowerCase() })));

      const p2Deposit = await this.vault.deposit(entryAmount, player2);
      result.vaultEvents.push(...p2Deposit.events.map((e) => ({ ...e, player: e.player.toLowerCase() })));

      // Step 3: Register duel in TestableDuelState
      this.duelState.addDuel(duelId, player1, player2, gameType, tierId, entryAmount);

      // Step 4: Emit bus event
      const busPayload = {
        duelId,
        player1,
        player2,
        gameType,
        entryAmount: entryAmount.toString(),
        txHash: '0x' + '00'.repeat(32),
      };
      this.bus.emit('DuelCreated', busPayload);
      result.busEvents.push({ type: 'DuelCreated', payload: busPayload });

      // Step 5: Notify both players — duel:created via WS
      const notifyMsg = {
        type: 'duel:created',
        payload: { duelId, gameType, tier: tierId, entryAmount: entryAmount.toString() },
      } as unknown as ServerMessage;
      this.sessionManager.notifyPlayers([player1, player2], notifyMsg);
      this._recordNotifications(result, [player1, player2], notifyMsg);

      logger.info('mock-saga:create', {
        duelId,
        player1: player1.toLowerCase(),
        player2: player2.toLowerCase(),
        gameType,
        tierId,
      });
    } catch (err) {
      result.success = false;
      result.error = err instanceof Error ? err.message : String(err);
      logger.error('mock-saga:create-failed', {
        duelId,
        error: result.error,
      });
    }

    return result;
  }

  /**
   * Cancel a duel — mock version.
   *
   * @param duelId - The duel ID to cancel
   * @param player - The player cancelling (for logging)
   * @returns MockSagaResult with cancellation events
   */
  async mockCancelDuel(duelId: string, player: `0x${string}`): Promise<MockSagaResult> {
    const result: MockSagaResult = {
      duelId,
      vaultEvents: [],
      notifications: [],
      busEvents: [],
      success: true,
    };

    try {
      // Cancel the duel in TestableDuelState
      this.duelState.cancelDuel(duelId);

      // Emit bus event
      const busPayload = {
        duelId,
        player,
        txHash: '0x' + '00'.repeat(32),
      };
      this.bus.emit('DuelCancelled', busPayload);
      result.busEvents.push({ type: 'DuelCancelled', payload: busPayload });

      // Notify players
      const duel = this.duelState.getDuel(duelId);
      if (duel) {
        const notifyMsg = {
          type: 'duel:cancelled',
          correlationId: crypto.randomUUID(),
          payload: { duelId, reason: 'Duel cancelled' },
        } as unknown as ServerMessage;
        this.sessionManager.notifyPlayers([duel.player1, duel.player2], notifyMsg);
        this._recordNotifications(result, [duel.player1, duel.player2], notifyMsg);
      }

      logger.info('mock-saga:cancel', {
        duelId,
        player: player.toLowerCase(),
      });
    } catch (err) {
      result.success = false;
      result.error = err instanceof Error ? err.message : String(err);
    }

    return result;
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private _recordNotifications(
    result: MockSagaResult,
    addresses: `0x${string}`[],
    message: ServerMessage,
  ): void {
    for (const addr of addresses) {
      result.notifications.push({ address: addr.toLowerCase(), message });
    }
  }
}