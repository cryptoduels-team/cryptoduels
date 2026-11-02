/**
 * Viem vault adapter — the only place in the duels module that imports viem.
 *
 * Implements `VaultPort` by delegating `createDuel` to the exact NonceQueue
 * pattern used by the old `creator.ts`, and the remaining operations to the
 * pure helper functions in `duel-operator.ts`, `duel-operator-cancel.ts`, and
 * `duel-operator-fallback.ts`.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../../config.js';
import { FundAction } from '../../events/fund-action.js';
import { logger } from '../../logger.js';
import { vaultAbi } from '../../operator/abi.js';
import type { NonceQueue } from '../../operator/nonce-queue.js';
import {
  announceFallback,
  cancelDuel,
  emergencyCancel,
  executeFallback,
  requestDrawSeed,
  resolveDrawSeed,
  resolveSkillDuel,
} from '../duel-operator.js';
import type {
  AnnounceFallbackResult,
  CreateDuelCommand,
  EmergencyCancelResult,
  ExecuteFallbackResult,
  VaultPort,
} from '../ports/vault-port.js';

/**
 * Dependencies that the vault adapter needs at construction.
 * Mirrors the shape the old `creator.ts` extracted into `operatorDeps`.
 */
export interface VaultAdapterDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  /** Operator account — the wallet client MUST have one configured. */
  account: WalletClient['account'] & {};
}

/**
 * Shape expected by the pure operator helpers (duel-operator*.ts).
 * Defined here structurally — the helpers use structural typing so
 * we don't need to import their private `OperatorDeps` type.
 */
interface AdapterOperatorDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  account: WalletClient['account'] & {};
}

/**
 * Viem-backed implementation of `VaultPort`.
 *
 * `createDuel` follows the exact pattern the old `creator.ts` used:
 *  1. nonceQueue.enqueue(key, nonce => simulateContract(...))
 *  2. walletClient.writeContract(request)
 *
 * The remaining operations delegate to the pure helper functions,
 * which are tested independently and therefore not re-tested here.
 */
export class ViemVaultAdapter implements VaultPort {
  private readonly deps: AdapterOperatorDeps;

  constructor(deps: VaultAdapterDeps) {
    this.deps = {
      publicClient: deps.publicClient,
      walletClient: deps.walletClient,
      nonceQueue: deps.nonceQueue,
      cfg: deps.cfg,
      account: deps.account,
    };
  }

  async createDuel(cmd: CreateDuelCommand): Promise<`0x${string}`> {
    // The simulate MUST live inside the enqueue callback: the whole point of the
    // nonce queue is that simulate and write see the same nonce atomically
    // (DUELS-CONSTITUTION §3, layer 2 of INV-NonceQueueSerialization).
    return this.deps.nonceQueue.enqueue(cmd.txKey, async (nonce: number) => {
      const { request } = await this.deps.publicClient.simulateContract({
        address: this.deps.cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'createDuel',
        args: [cmd.player1, cmd.player2, cmd.gameType, cmd.tierId],
        value: cmd.value,
        account: this.deps.account,
        nonce,
      });

      const hash = await this.deps.walletClient.writeContract(request);

      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('duel:tx_sent', {
        action: FundAction.duel_creation,
        txHash: hash,
        player1: cmd.player1,
        player2: cmd.player2,
        gameType: cmd.gameType,
        tierId: cmd.tierId,
        nonce,
      });

      return hash;
    });
  }

  async resolveSkillDuel(
    duelId: bigint,
    winner: 1 | 2,
    replayHash: `0x${string}`,
  ): Promise<`0x${string}`> {
    return resolveSkillDuel(this.deps, duelId, winner, replayHash);
  }

  async cancelDuel(duelId: bigint): Promise<`0x${string}`> {
    return cancelDuel(this.deps, duelId);
  }

  async emergencyCancel(duelId: bigint): Promise<EmergencyCancelResult> {
    return emergencyCancel(this.deps, duelId);
  }

  async announceFallback(duelId: bigint): Promise<AnnounceFallbackResult> {
    return announceFallback(this.deps, duelId);
  }

  async executeFallback(duelId: bigint): Promise<ExecuteFallbackResult> {
    return executeFallback(this.deps, duelId);
  }

  async requestDrawSeed(duelId: bigint, vrfFee: bigint): Promise<`0x${string}`> {
    return requestDrawSeed(this.deps, duelId, vrfFee);
  }

  async resolveDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<`0x${string}`> {
    return resolveDrawSeed(this.deps, duelId, replayHash);
  }
}
