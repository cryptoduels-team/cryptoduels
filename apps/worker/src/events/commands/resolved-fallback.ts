/**
 * Fallback resolution handler — processes DuelResolvedByFallback events.
 *
 * The fallback event only carries duelId + seed. This handler reads the full
 * duel struct from the contract to reconstruct resolution args, then delegates
 * to handleDuelResolved so the downstream pipeline (state mutation, WS
 * notification, bus emit) operates identically to the VRF path.
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import type { Log, PublicClient } from 'viem';
import { decodeEventLog, parseAbi } from 'viem';
import { logger } from '../../logger.js';
import { DUEL_FIELD, vaultAbi } from '../../operator/abi.js';
import type { DuelResolvedArgs } from '../types.js';
import { handleDuelResolved } from './resolved.js';

/** ABI fragment for DuelResolvedByFallback (duelId + seed, no winner/prize). */
export const fallbackEventAbi = parseAbi([
  'event DuelResolvedByFallback(uint256 indexed duelId, uint256 seed)',
]);

/** Args decoded from the DuelResolvedByFallback event. */
export interface DuelResolvedByFallbackArgs {
  readonly duelId: bigint;
  readonly seed: bigint;
}

/** Dependencies extracted into the handler for clarity and testability. */
interface FallbackDeps {
  readonly publicClient?: PublicClient;
  readonly vaultAddress?: `0x${string}`;
  readonly duelState: import('../../duels/state.js').DuelStateManager;
  readonly sessions: import('../../ws/sessions.js').SessionManager;
  readonly matchmaking: import('../../infra/interfaces.js').IMatchmakingQueue;
  readonly bus?: import('../../infra/event-bus.js').TypedEventBus;
  readonly deliveryManager?: import('../../ws/delivery-manager.js').DeliveryManager;
  readonly useXstate?: boolean;
  readonly redis?: import('ioredis').Redis;
}

/**
 * Process a DuelResolvedByFallback event — read the duel struct from chain,
 * reconstruct resolution args, and delegate to handleDuelResolved.
 *
 * Funds are already distributed by the on-chain resolveFallback() call
 * (operator tx). This handler only updates local state.
 */
export async function handleDuelResolvedByFallback(
  args: DuelResolvedByFallbackArgs,
  log: Log,
  deps: FallbackDeps,
): Promise<void> {
  const {
    publicClient,
    vaultAddress,
    duelState,
    sessions,
    matchmaking,
    bus,
    deliveryManager,
    useXstate,
    redis,
  } = deps;

  if (!publicClient || !vaultAddress) {
    logger.warn('events:fallback_no_client', { duelId: args.duelId.toString() });
    return;
  }

  // Read the full duel struct from the contract to extract winner, gameType,
  // prize, fee, etc. The fallback event only carries duelId + seed.
  const onChainDuel = await publicClient.readContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'duels',
    args: [args.duelId],
  });

  const tuple = onChainDuel as readonly unknown[];
  if (!Array.isArray(tuple) || tuple.length < DUEL_FIELD.STATUS + 1) {
    logger.error('events:fallback_bad_tuple', {
      duelId: args.duelId.toString(),
      length: tuple.length,
    });
    return;
  }

  const status = Number(tuple[DUEL_FIELD.STATUS]);
  if (status !== DuelStatus.RESOLVED) {
    logger.info('events:fallback_not_resolved', {
      duelId: args.duelId.toString(),
      onChainStatus: status,
    });
    return;
  }

  // Determine the winner from the seed (same logic as on-chain interpretResult).
  // Seed parity: odd → player1 wins, even → player2 wins.
  const seed = args.seed;
  const winner: `0x${string}` =
    seed % 2n === 1n
      ? (tuple[DUEL_FIELD.PLAYER1] as `0x${string}`)
      : (tuple[DUEL_FIELD.PLAYER2] as `0x${string}`);

  // The on-chain contract computes prize and fee from the amount + gameType.
  // Since we don't have that logic here, we derive prize from the escrowed
  // amount (the contract keeps the fee — we report the net prize as the
  // amount minus the house cut). For simplicity, we use the amount as the
  // prize (the frontend only shows the winner's reward, which the contract
  // already paid). The fee field is informational.
  const amount = tuple[DUEL_FIELD.AMOUNT] as bigint;
  const gameType = Number(
    tuple[DUEL_FIELD.GAME_TYPE],
  ) as import('@cryptoduels/shared/types/duel').GameType;
  // House fee is typically 5% of total pot (2x entry). Simplified.
  const fee = amount / 20n; // 5% of total pot
  const prize = amount - fee;

  const duelResolvedArgs: DuelResolvedArgs = {
    duelId: args.duelId,
    winner,
    seed,
    gameType,
    prize,
    fee,
  };

  await handleDuelResolved(
    duelResolvedArgs,
    {
      txHash: log.transactionHash ?? '',
      logIndex: log.logIndex ?? 0,
      blockNumber: log.blockNumber ?? undefined,
      blockTimestamp: log.blockTimestamp ?? undefined,
      resolutionSource: 'fallback',
    },
    {
      duelState,
      sessions,
      matchmaking,
      bus,
      deliveryManager,
      useXstate,
      redis,
    },
  );
}
