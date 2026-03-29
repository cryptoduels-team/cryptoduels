/**
 * Duel creation — operator sends createDuel() transaction on-chain.
 *
 * Uses the NonceQueue to serialize transactions and prevent nonce collisions.
 * VRF payment is sent via msg.value (Ronin VRF has no subscription model).
 */

import type { PublicClient, WalletClient } from 'viem';
import { parseEther } from 'viem';
import { vaultAbi } from '../operator/abi.js';
import { NonceQueue } from '../operator/nonce-queue.js';
import { logger } from '../logger.js';
import type { Config } from '../config.js';

/** VRF request fee — 0.01 RON (covers gas + VRF fee on Ronin) */
const VRF_FEE = parseEther('0.01');

export class DuelCreator {
  constructor(
    private readonly walletClient: WalletClient,
    private readonly publicClient: PublicClient,
    private readonly nonceQueue: NonceQueue,
    private readonly cfg: Config,
  ) {}

  /**
   * Create a duel on-chain via operator wallet.
   *
   * @param player1 - First player address (lowercase)
   * @param player2 - Second player address (lowercase)
   * @param gameType - Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower)
   * @param tierId - Tier ID (1-6)
   * @returns Transaction hash
   */
  async createDuel(
    player1: string,
    player2: string,
    gameType: number,
    tierId: number,
  ): Promise<`0x${string}`> {
    const duelKey = `createDuel:${player1}:${player2}:${Date.now()}`;

    logger.info('duel:creating', {
      action: 'duel_creation',
      player1,
      player2,
      gameType,
      tierId,
    });

    const txHash = await this.nonceQueue.enqueue(duelKey, async (nonce) => {
      // Simulate first to catch reverts without wasting gas
      const { request } = await this.publicClient.simulateContract({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'createDuel',
        args: [
          player1 as `0x${string}`,
          player2 as `0x${string}`,
          gameType,
          tierId,
        ],
        value: VRF_FEE,
        account: this.walletClient.account!,
        nonce,
      });

      const hash = await this.walletClient.writeContract(request);

      logger.info('duel:tx_sent', {
        action: 'duel_creation',
        txHash: hash,
        player1,
        player2,
        gameType,
        tierId,
        nonce,
      });

      return hash;
    });

    return txHash;
  }

  /**
   * Cancel a duel on-chain. Used when VRF times out or error occurs.
   */
  async cancelDuel(duelId: bigint): Promise<`0x${string}`> {
    const cancelKey = `cancelDuel:${duelId.toString()}`;

    const txHash = await this.nonceQueue.enqueue(cancelKey, async (nonce) => {
      const { request } = await this.publicClient.simulateContract({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'cancelDuel',
        args: [duelId],
        account: this.walletClient.account!,
        nonce,
      });

      const hash = await this.walletClient.writeContract(request);

      logger.info('duel:cancel_tx_sent', {
        action: 'duel_cancellation',
        txHash: hash,
        duelId: duelId.toString(),
        nonce,
      });

      return hash;
    });

    return txHash;
  }
}
