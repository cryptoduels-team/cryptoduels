/**
 * Seed courier — pool-based VRF seed delivery from our own mainnet consumer.
 *
 * Instead of watching the VRF coordinator (which doesn't expose seeds in events),
 * we watch RandomSeedFulfilled(uint256) events from OUR MinimalVRFConsumer on
 * mainnet. Seeds are pre-committed (exist before the duel) for impartiality.
 *
 * Pool model:
 *   1. Collect seeds from mainnet consumer events → in-memory pool
 *   2. When a pending duel exists → deliver oldest unused seed via nonce queue
 *   3. When pool < K → request a new seed on mainnet via our consumer
 *
 * Toggle: SEED_COURIER_ENABLED env var. Disabled by default.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

// ─── Constants ───────────────────────────────────────────────────────────

/** Minimum seeds in pool before triggering a refill request. */
const POOL_REFILL_THRESHOLD = 3;

/** Callback gas limit for VRF request on mainnet. */
const CALLBACK_GAS_LIMIT = 500_000n;

/** Buffer on estimated VRF fee (10%). */
const FEE_BUFFER_BPS = 11_000n; // 110% = 1.1x

/** Priority bump over 2x basefee (deploy-ronin convention: 20 gwei). */
const PRIORITY_FEE_BUMP = 20_000_000_000n;

/** Gas price floor: max(basefee*2 + 20 gwei, 21 gwei). */
const GAS_PRICE_FLOOR_GWEI = 21n;

/** Replay depth for initial pool fill. */
const REPLAY_BLOCKS = 500n;

/** Max blocks per getLogs query — Ronin RPC rejects larger ranges (skill: duel-state-recovery). */
const GETLOGS_CHUNK = 200n;

// ─── ABI ─────────────────────────────────────────────────────────────────

/** Event emitted by OUR MinimalVRFConsumer on mainnet when VRF fulfills. */
const CONSUMER_EVENT_ABI = [
  {
    type: 'event',
    name: 'RandomSeedFulfilled',
    inputs: [{ name: 'seed', type: 'uint256', indexed: false }],
  },
] as const;

/** ABI for calling request() on our consumer to refill the pool. */
const CONSUMER_REQUEST_ABI = [
  {
    type: 'function',
    name: 'request',
    stateMutability: 'payable',
    inputs: [
      { name: 'callbackGasLimit', type: 'uint256' },
      { name: 'gasPrice', type: 'uint256' },
      { name: 'refundAddr', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'seed',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** ABI for estimateRequestRandomFee on the coordinator. */
const COORDINATOR_ESTIMATE_ABI = [
  {
    type: 'function',
    name: 'estimateRequestRandomFee',
    stateMutability: 'view',
    inputs: [
      { name: 'callbackGasLimit', type: 'uint256' },
      { name: 'gasPrice', type: 'uint256' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** ABI for fulfillExternalSeed on the vault. */
const VAULT_FULFILL_ABI = [
  {
    type: 'function',
    name: 'fulfillExternalSeed',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'seed', type: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

// ─── Types ───────────────────────────────────────────────────────────────

export interface SeedCourierDeps {
  mainnetClient: PublicClient;
  mainnetWalletClient?: WalletClient;
  saigonWalletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  store: SeedCourierStore;
  /** Mainnet VRF coordinator address (immutable). */
  mainnetVrfCoordinator: `0x${string}`;
}

export interface SeedCourierStore {
  isEventProcessed(txHash: string, logIndex: number): Promise<boolean>;
  markEventProcessed(txHash: string, logIndex: number): Promise<void>;
  getPendingDuels(): Promise<readonly { duelId: bigint; vrfRequestHash: `0x${string}` }[]>;
  removePendingDuel(duelId: bigint): Promise<void>;
}

// ─── Internal state ──────────────────────────────────────────────────────

/** In-memory pool of unused seeds from mainnet consumer events. */
let seedPool: bigint[] = [];

// ─── Public API ──────────────────────────────────────────────────────────

/**
 * Process a single RandomSeedFulfilled event from our mainnet consumer.
 * Adds seed to pool and attempts delivery to pending duels.
 */
export async function processConsumerSeedEvent(
  deps: SeedCourierDeps,
  event: { txHash: string; logIndex: number; seed: bigint },
): Promise<void> {
  if (process.env.SEED_COURIER_ENABLED !== 'true') return;

  const { store } = deps;

  if (await store.isEventProcessed(event.txHash, event.logIndex)) return;

  // Add seed to pool
  seedPool.push(event.seed);
  await store.markEventProcessed(event.txHash, event.logIndex);

  logger.info('seed-courier:seed_added', {
    poolSize: seedPool.length,
    seed: event.seed.toString(),
  });

  // Attempt delivery
  await deliverFromPool(deps);
}

/**
 * Deliver seeds from the pool to pending duels.
 * Takes the oldest unused seed and assigns it to the oldest pending duel.
 */
async function deliverFromPool(deps: SeedCourierDeps): Promise<void> {
  const { store, nonceQueue, cfg } = deps;

  while (seedPool.length > 0) {
    const pendingDuels = await store.getPendingDuels();
    if (pendingDuels.length === 0) break;

    const seed = seedPool.shift();
    if (seed === undefined) {
      // Invariant: the loop condition guarantees a non-empty pool. Fail loudly
      // instead of asserting — a silent skip would leave the duel pending forever.
      throw new Error('seed-courier: seedPool drained while delivering');
    }

    const duel = pendingDuels[0];

    try {
      await nonceQueue.enqueue(`fulfillExternalSeed:${duel.duelId}`, async () =>
        deps.saigonWalletClient.writeContract({
          address: cfg.vaultAddress,
          abi: VAULT_FULFILL_ABI,
          functionName: 'fulfillExternalSeed',
          args: [duel.duelId, seed],
          chain: null,
        } as never),
      );

      await store.removePendingDuel(duel.duelId);

      logger.info('seed-courier:delivered', {
        duelId: duel.duelId.toString(),
        seed: seed.toString(),
        poolRemaining: seedPool.length,
      });
    } catch (err: unknown) {
      seedPool.unshift(seed); // put back at front
      logger.error('seed-courier:deliver_failed', {
        duelId: duel.duelId.toString(),
        error: String(err),
      });
      break;
    }
  }
}

/**
 * Request a new seed on mainnet via our consumer contract.
 * Called when pool < POOL_REFILL_THRESHOLD.
 */
export async function requestMainnetSeed(deps: SeedCourierDeps): Promise<void> {
  if (!deps.mainnetWalletClient) {
    logger.warn('seed-courier:no_mainnet_wallet');
    return;
  }

  const { mainnetClient, mainnetWalletClient, mainnetVrfCoordinator } = deps;

  try {
    const block = await mainnetClient.getBlock();
    const baseFee = block.baseFeePerGas ?? 1n;
    const computedGasPrice = baseFee * 2n + PRIORITY_FEE_BUMP; // deploy-ronin: +20 gwei over 2x basefee
    const gasPrice =
      computedGasPrice > GAS_PRICE_FLOOR_GWEI * 1_000_000_000n
        ? computedGasPrice
        : GAS_PRICE_FLOOR_GWEI * 1_000_000_000n;

    const estimatedFee = await mainnetClient.readContract({
      address: mainnetVrfCoordinator,
      abi: COORDINATOR_ESTIMATE_ABI,
      functionName: 'estimateRequestRandomFee',
      args: [CALLBACK_GAS_LIMIT, gasPrice],
    });

    const requestFee = (estimatedFee * FEE_BUFFER_BPS) / 10_000n;

    const refundAddr = mainnetWalletClient.account?.address;
    if (!refundAddr) {
      logger.error('seed-courier:no_refund_address');
      return;
    }

    await mainnetWalletClient.writeContract({
      address: deps.cfg.mainnetVrfConsumerAddress,
      abi: CONSUMER_REQUEST_ABI,
      functionName: 'request',
      args: [CALLBACK_GAS_LIMIT, gasPrice, refundAddr],
      value: requestFee,
      gasPrice,
      chain: null,
    } as never);

    logger.info('seed-courier:refill_requested', {
      fee: requestFee.toString(),
      poolSize: seedPool.length,
    });
  } catch (err: unknown) {
    logger.error('seed-courier:refill_failed', { error: String(err) });
  }
}

/**
 * Start the seed courier — replays recent mainnet blocks and watches for new events.
 * Also runs periodic refill checks.
 *
 * @returns An object with a `stop()` method to halt the courier.
 */
export async function startSeedCourier(deps: SeedCourierDeps): Promise<{ stop: () => void }> {
  if (!isSeedCourierEnabled()) {
    logger.info('seed-courier:disabled');
    return { stop: () => {} };
  }

  const { mainnetClient, cfg } = deps;
  const consumerAddress = cfg.mainnetVrfConsumerAddress;
  if (!consumerAddress) {
    logger.error('seed-courier:missing_consumer_address');
    return { stop: () => {} };
  }

  // Replay last N blocks to fill pool — chunked at 200 blocks (Ronin RPC getLogs limit)
  try {
    const blockNumber = await mainnetClient.getBlockNumber();
    const replayFrom = blockNumber > REPLAY_BLOCKS ? blockNumber - REPLAY_BLOCKS : 0n;
    let pastEvents: readonly {
      transactionHash: string;
      logIndex: number;
      args: { seed?: bigint };
    }[] = [];
    for (let from = replayFrom; from <= blockNumber; from += GETLOGS_CHUNK) {
      const to = from + GETLOGS_CHUNK - 1n > blockNumber ? blockNumber : from + GETLOGS_CHUNK - 1n;
      const chunk = await mainnetClient.getContractEvents({
        address: consumerAddress,
        abi: CONSUMER_EVENT_ABI,
        eventName: 'RandomSeedFulfilled',
        fromBlock: from,
        toBlock: to,
      });
      pastEvents = pastEvents.concat(chunk);
    }

    for (const event of pastEvents) {
      const args = event.args as { seed?: bigint } | undefined;
      if (args?.seed !== undefined) {
        await processConsumerSeedEvent(deps, {
          txHash: event.transactionHash,
          logIndex: event.logIndex,
          seed: args.seed,
        });
      }
    }

    logger.info('seed-courier:replay_done', {
      blocks: (blockNumber - replayFrom).toString(),
      events: pastEvents.length,
      poolSize: seedPool.length,
    });
  } catch (err: unknown) {
    logger.error('seed-courier:replay_failed', { error: String(err) });
  }

  // Watch for live events
  const unwatch = mainnetClient.watchContractEvent({
    address: consumerAddress,
    abi: CONSUMER_EVENT_ABI,
    eventName: 'RandomSeedFulfilled',
    onLogs: (
      logs: readonly { transactionHash: string; logIndex: number; args: { seed?: bigint } }[],
    ) => {
      for (const log of logs) {
        if (log.args.seed !== undefined) {
          processConsumerSeedEvent(deps, {
            txHash: log.transactionHash,
            logIndex: log.logIndex,
            seed: log.args.seed,
          }).catch((err: unknown) => {
            logger.error('seed-courier:process_error', { error: String(err) });
          });
        }
      }
    },
    onError: (err: Error) => {
      logger.error('seed-courier:watch_error', { error: String(err) });
    },
  });

  // Periodic refill check
  const refillInterval = setInterval(() => {
    if (seedPool.length < POOL_REFILL_THRESHOLD) {
      requestMainnetSeed(deps).catch((err: unknown) => {
        logger.error('seed-courier:refill_interval_error', { error: String(err) });
      });
    }
  }, 30_000);

  logger.info('seed-courier:started', { consumerAddress });

  return {
    stop: () => {
      unwatch();
      clearInterval(refillInterval);
      logger.info('seed-courier:stopped');
    },
  };
}

/**
 * Deliver a seed to a specific pending duel on Saigon vault.
 * Used externally for direct delivery.
 */
export async function deliverSeedToDuel(
  deps: SeedCourierDeps,
  duelId: bigint,
  seed: bigint,
): Promise<`0x${string}`> {
  return deps.nonceQueue.enqueue(`fulfillExternalSeed:${duelId}`, async () =>
    deps.saigonWalletClient.writeContract({
      address: deps.cfg.vaultAddress,
      abi: VAULT_FULFILL_ABI,
      functionName: 'fulfillExternalSeed',
      args: [duelId, seed],
      chain: null,
    } as never),
  );
}

/**
 * Get the current seed pool size (for testing/monitoring).
 */
export function getPoolSize(): number {
  return seedPool.length;
}

/**
 * Reset the seed pool (for testing only).
 */
export function resetPool(): void {
  seedPool = [];
}

/**
 * Check if the seed courier is enabled via environment variable.
 */
export function isSeedCourierEnabled(): boolean {
  return process.env.SEED_COURIER_ENABLED === 'true';
}
