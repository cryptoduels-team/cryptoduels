/**
 * MockCreateDuelSaga — same-process mock of createDuelSaga for BDD tests.
 *
 * Provides the same interface as production createDuelSaga but operates
 * entirely in-memory without calling operator, RPC, or on-chain methods.
 *
 * Used by accept-bot BDD scenarios where the bot match flow needs to
 * simulate escrow → duel creation → notification without blockchain.
 *
 * Extended with mockResolve(), mockVrfCallback(), mockTimeout() for
 * duel-lifecycle BDD scenarios (Visión Obligatoria: código real primero).
 *
 * Capa 2: BDD mock infrastructure
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { DomainEvents, TypedEventBus } from '../src/infra/event-bus.js';
import { logger } from '../src/logger.js';
import type { TestableVault } from '../src/testable-vault.js';
import type { TestableSessionManager } from './bdd-session-manager.js';
import type { DuelRecord, TestableDuelState } from './bdd-testable-duel-state.js';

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
  /** Tracks which duels had their saga started. */
  readonly startedDuels = new Set<string>();
  /** Tracks which duels had their saga compensated. */
  readonly compensatedDuels = new Set<string>();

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
      // Mark saga started for BDD inspection.
      this.startedDuels.add(duelId);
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
      result.vaultEvents.push(
        ...p1Deposit.events.map((e) => ({ ...e, player: e.player.toLowerCase() })),
      );

      const p2Deposit = await this.vault.deposit(entryAmount, player2);
      result.vaultEvents.push(
        ...p2Deposit.events.map((e) => ({ ...e, player: e.player.toLowerCase() })),
      );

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
    const duel = this.duelState.getDuel(duelId);
    if (!duel) {
      return {
        duelId,
        vaultEvents: [],
        notifications: [],
        busEvents: [],
        success: false,
        error: `Duel ${duelId} not found`,
      };
    }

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
      const notifyMsg = {
        type: 'duel:cancelled',
        correlationId: crypto.randomUUID(),
        payload: { duelId, reason: 'Duel cancelled' },
      } as unknown as ServerMessage;
      this.sessionManager.notifyPlayers([duel.player1, duel.player2], notifyMsg);
      this._recordNotifications(result, [duel.player1, duel.player2], notifyMsg);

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

  /**
   * Resolve a duel with a given winner.
   *
   * Emits DuelResolved on bus, notifies players via sessionManager,
   * and records the duel resolution in TestableDuelState.
   */
  async mockResolve(
    duelId: string,
    winner: `0x${string}`,
    loser: `0x${string}`,
    prizeAmount: bigint,
  ): Promise<MockSagaResult> {
    const result: MockSagaResult = {
      duelId,
      vaultEvents: [],
      notifications: [],
      busEvents: [],
      success: true,
    };

    try {
      // Step 1: Resolve duel in TestableDuelState
      this.duelState.resolveDuel(duelId, winner, 42n);

      // Step 2: Seed vault USDC for both players so deposit/withdraw works.
      // TestableVault.withdraw() enforces minWithdrawAmount (1 USDC) and
      // deposit() checks the player's USDC balance — BDD scenarios must seed it.
      const existingWinnerUsdc = this.vault.getUsdcBalance(winner);
      if (existingWinnerUsdc < prizeAmount) {
        this.vault.seedUsdcBalance(winner, prizeAmount * 2n);
      }
      const existingLoserUsdc = this.vault.getUsdcBalance(loser);
      // Default to prizeAmount as a safe fallback when duel is not found
      const escrow = this.duelState.getDuel(duelId)?.entryAmount ?? prizeAmount;
      if (existingLoserUsdc < escrow) {
        this.vault.seedUsdcBalance(loser, escrow * 2n);
      }

      // Distribute prize via vault credit (not deposit — prize comes from escrow,
      // not from the player's wallet. creditPrize skips USDC balance checks.)
      const payResult = await this.vault.creditPrize(prizeAmount, winner);
      result.vaultEvents.push(...payResult.events.map((e) => ({ ...e, player: e.player })));

      // Step 3: Emit bus event with proper DomainEvents payload
      const busPayload: DomainEvents['DuelResolved'] = {
        duelId,
        winner,
        loser,
        prize: prizeAmount.toString(),
        seed: '42',
        gameType: 0 as GameType,
        txHash: '0x' + '00'.repeat(32),
      };
      this.bus.emit('DuelResolved', busPayload);
      result.busEvents.push({ type: 'DuelResolved', payload: busPayload });

      // Step 4: Notify players
      const notifyMsg = {
        type: 'duel:resolved',
        payload: { duelId, winner },
      } as unknown as ServerMessage;
      this.sessionManager.notifyPlayers([winner, loser], notifyMsg);
      this._recordNotifications(result, [winner, loser], notifyMsg);

      logger.info('mock-saga:resolve', { duelId, winner });
    } catch (err) {
      result.success = false;
      result.error = err instanceof Error ? err.message : String(err);
    }

    return result;
  }

  /**
   * Simulate a VRF callback that resolves the duel.
   *
   * Uses the VRF seed to determine winner deterministically:
   * - seed % 2 === 0 → player1 wins
   * - seed % 2 === 1 → player2 wins
   * Resolves through mockResolve for consistent flow.
   */
  async mockVrfCallback(
    duelId: string,
    seed: bigint,
    gameType: GameType,
    winnerOverride?: `0x${string}`,
  ): Promise<MockSagaResult> {
    const duel = this.duelState.getDuel(duelId);
    if (!duel) {
      return {
        duelId,
        vaultEvents: [],
        notifications: [],
        busEvents: [],
        success: false,
        error: `Duel ${duelId} not found`,
      };
    }

    // GameType-aware deterministic winner from seed (mirrors GameResolver.sol).
    let winner: `0x${string}`;
    let loser: `0x${string}`;
    if (winnerOverride !== undefined) {
      winner = winnerOverride;
      loser = winner === duel.player1 ? duel.player2 : duel.player1;
    } else {
      switch (gameType) {
        case 0: // COIN_FLIP
          winner = seed % 2n === 0n ? duel.player1 : duel.player2;
          loser = seed % 2n === 0n ? duel.player2 : duel.player1;
          break;
        case 1: {
          // DICE
          const p1 = Number(seed % 6n) + 1;
          const p2 = Number((seed >> 8n) % 6n) + 1;
          if (p1 > p2) {
            winner = duel.player1;
            loser = duel.player2;
          } else if (p2 > p1) {
            winner = duel.player2;
            loser = duel.player1;
          } else {
            // tiebreaker = (seed >> 16) % 2
            winner = (seed >> 16n) % 2n === 0n ? duel.player1 : duel.player2;
            loser = winner === duel.player1 ? duel.player2 : duel.player1;
          }
          break;
        }
        case 2: {
          // HIGHER_LOWER
          const p1 = Number(seed % 100n) + 1;
          const p2 = Number((seed >> 8n) % 100n) + 1;
          if (p1 > p2) {
            winner = duel.player1;
            loser = duel.player2;
          } else if (p2 > p1) {
            winner = duel.player2;
            loser = duel.player1;
          } else {
            winner = (seed >> 16n) % 2n === 0n ? duel.player1 : duel.player2;
            loser = winner === duel.player1 ? duel.player2 : duel.player1;
          }
          break;
        }
        default:
          winner = seed % 2n === 0n ? duel.player1 : duel.player2;
          loser = seed % 2n === 0n ? duel.player2 : duel.player1;
          break;
      }
    }

    const prizeAmount = (duel.entryAmount * 97n) / 100n;

    return this.mockResolve(duelId, winner, loser, prizeAmount);
  }

  /**
   * Simulate a duel timeout — cancels the duel and refunds both players.
   *
   * Emits DuelCancelled on bus, notifies players via sessionManager.
   */
  async mockTimeout(
    duelId: string,
    reason: 'timeout' | 'forfeit' | 'opponent-disconnected' | 'mutual-cancel' | 'emergency',
  ): Promise<MockSagaResult> {
    const duel = this.duelState.getDuel(duelId);
    if (!duel) {
      return {
        duelId,
        vaultEvents: [],
        notifications: [],
        busEvents: [],
        success: false,
        error: `Duel ${duelId} not found`,
      };
    }

    const result: MockSagaResult = {
      duelId,
      vaultEvents: [],
      notifications: [],
      busEvents: [],
      success: true,
    };

    try {
      // Step 1: Cancel duel in TestableDuelState
      this.duelState.cancelDuel(duelId);

      // Step 2: Refund escrow to both players
      if (duel) {
        const refundAmount = duel.entryAmount;
        // Seed vault USDC so deposit (refund) works — same issue as mockResolve.
        const existingP1 = this.vault.getUsdcBalance(duel.player1);
        if (existingP1 < refundAmount) {
          this.vault.seedUsdcBalance(duel.player1, refundAmount * 2n);
        }
        const existingP2 = this.vault.getUsdcBalance(duel.player2);
        if (existingP2 < refundAmount) {
          this.vault.seedUsdcBalance(duel.player2, refundAmount * 2n);
        }
        if (reason === 'mutual-cancel') {
          // Deposit back full entryAmount to both players (no 50% split)
          const p1Ref = await this.vault.deposit(refundAmount, duel.player1);
          result.vaultEvents.push(...p1Ref.events.map((e) => ({ ...e, player: e.player })));
          const p2Ref = await this.vault.deposit(refundAmount, duel.player2);
          result.vaultEvents.push(...p2Ref.events.map((e) => ({ ...e, player: e.player })));
        } else {
          const p1Ref = await this.vault.deposit(refundAmount, duel.player1);
          result.vaultEvents.push(...p1Ref.events.map((e) => ({ ...e, player: e.player })));
          if (reason !== 'forfeit') {
            const p2Ref = await this.vault.deposit(refundAmount, duel.player2);
            result.vaultEvents.push(...p2Ref.events.map((e) => ({ ...e, player: e.player })));
          }
        }
      }

      // Step 3: Emit bus event with proper DomainEvents payload
      const busPayload: DomainEvents['DuelCancelled'] = {
        duelId,
        player: (duel?.player1 ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
        txHash: '0x' + '00'.repeat(32),
      };
      this.bus.emit('DuelCancelled', busPayload);
      result.busEvents.push({ type: 'DuelCancelled', payload: busPayload });

      // Step 4: Notify players
      if (duel) {
        const notifyMsg = {
          type: 'duel:cancelled',
          payload: { duelId, reason },
        } as unknown as ServerMessage;
        this.sessionManager.notifyPlayers([duel.player1, duel.player2], notifyMsg);
        this._recordNotifications(result, [duel.player1, duel.player2], notifyMsg);
      }

      logger.info('mock-saga:timeout', { duelId, reason });
    } catch (err) {
      result.success = false;
      result.error = err instanceof Error ? err.message : String(err);
    }

    return result;
  }

  /**
   * Simulate a withdraw flow — transfers funds from vault to player.
   */
  async mockWithdraw(player: `0x${string}`, amount: bigint): Promise<MockSagaResult> {
    const result: MockSagaResult = {
      duelId: 'withdraw',
      vaultEvents: [],
      notifications: [],
      busEvents: [],
      success: true,
    };

    try {
      const wdResult = await this.vault.withdraw(amount, player);
      result.vaultEvents.push(...wdResult.events.map((e) => ({ ...e, player: e.player })));
      logger.info('mock-saga:withdraw', { player, amount: amount.toString() });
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
