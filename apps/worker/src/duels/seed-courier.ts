/**
 * Seed courier — bridges VRF seeds from mainnet coordinator to Saigon vault.
 *
 * Observes VRF fulfillment events on mainnet (Ronin 2020), deduplicates by
 * (txHash, logIndex), and calls `fulfillExternalSeed(duelId, seed)` on the
 * Saigon vault via the operator wallet + nonce queue.
 *
 * Toggle: SEED_COURIER_ENABLED env var. Disabled by default.
 */

import { logger } from '../logger.js';
import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

// Ronin mainnet VRF coordinator address (source of truth: docs/RONIN.md)
const MAINNET_VRF_COORDINATOR = '0x16a62a921e7fec5bf867ff5c805b662db757b778' as `0x${string}`;

// Minimal ABI for the VRF fulfillment event used by the courier
const VRF_COORDINATOR_ABI = [
  {
    type: 'event',
    name: 'RandomnessFulfilled',
    inputs: [
      { name: 'reqHash', type: 'bytes32', indexed: true },
      { name: 'seed', type: 'uint256', indexed: false },
      { name: 'consumer', type: 'address', indexed: true },
    ],
  },
] as const;

export interface SeedCourierDeps {
  mainnetClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  store: SeedCourierStore;
}

export interface SeedCourierStore {
  isEventProcessed(txHash: string, logIndex: number): Promise<boolean>;
  markEventProcessed(txHash: string, logIndex: number): Promise<void>;
  isSeedUsed(seed: bigint): Promise<boolean>;
  markSeedUsed(seed: bigint, duelId: bigint): Promise<void>;
  getPendingDuels(): Promise<readonly { duelId: bigint; vrfRequestHash: `0x${string}` }[]>;
  removePendingDuel(duelId: bigint): Promise<void>;
}

/**
 * Process a single VRF fulfillment event from mainnet.
 * Deduplicates, checks seed uniqueness, and delivers to pending duel.
 */
export async function processMainnetVrfEvent(
  deps: SeedCourierDeps,
  event: { txHash: string; logIndex: number; seed: bigint },
): Promise<void> {
  if (process.env.SEED_COURIER_ENABLED === 'false') return;

  const { store, nonceQueue, cfg } = deps;

  if (await store.isEventProcessed(event.txHash, event.logIndex)) return;
  if (await store.isSeedUsed(event.seed)) return;

  const pendingDuels = await store.getPendingDuels();
  if (pendingDuels.length === 0) return;

  const duel = pendingDuels[0];
  await nonceQueue.enqueue(
    `fulfillExternalSeed:${duel.duelId}`,
    async () =>
      deps.walletClient.writeContract({
        address: cfg.vaultAddress,
        abi: [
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
        ] as const,
        functionName: 'fulfillExternalSeed',
        args: [duel.duelId, event.seed],
        chain: null,
      } as never),
  );

  await store.markSeedUsed(event.seed, duel.duelId);
  await store.removePendingDuel(duel.duelId);
  await store.markEventProcessed(event.txHash, event.logIndex);

  logger.info('seed-courier:delivered', {
    duelId: duel.duelId.toString(),
    seed: event.seed.toString(),
    txHash: event.txHash,
  });
}

/**
 * Start the seed courier — replays recent mainnet blocks and watches for new VRF events.
 *
 * @returns An object with a `stop()` method to halt the courier.
 */
export async function startSeedCourier(
  deps: SeedCourierDeps,
): Promise<{ stop: () => void }> {
  if (!isSeedCourierEnabled()) {
    logger.info('seed-courier:disabled');
    return { stop: () => {} };
  }

  const { mainnetClient } = deps;

  // Replay last 100 blocks for missed events
  try {
    const blockNumber = await mainnetClient.getBlockNumber();
    const fromBlock = blockNumber > 100n ? blockNumber - 100n : 0n;
    const pastEvents = await mainnetClient.getContractEvents({
      address: MAINNET_VRF_COORDINATOR,
      abi: VRF_COORDINATOR_ABI,
      eventName: 'RandomnessFulfilled',
      fromBlock,
      toBlock: 'latest',
    });

    for (const event of pastEvents) {
      const args = event.args as { reqHash?: `0x${string}`; seed?: bigint } | undefined;
      if (args?.seed !== undefined) {
        await processMainnetVrfEvent(deps, {
          txHash: event.transactionHash,
          logIndex: event.logIndex,
          seed: args.seed,
        });
      }
    }

    logger.info('seed-courier:replay_done', {
      blocks: (blockNumber - fromBlock).toString(),
      events: pastEvents.length,
    });
  } catch (err: unknown) {
    logger.error('seed-courier:replay_failed', { error: String(err) });
  }

  // Watch for live events
  const unwatch = mainnetClient.watchContractEvent({
    address: MAINNET_VRF_COORDINATOR,
    abi: VRF_COORDINATOR_ABI,
    eventName: 'RandomnessFulfilled',
    onLogs: (logs: readonly { transactionHash: string; logIndex: number; args: { seed?: bigint } }[]) => {
      for (const log of logs) {
        if (log.args.seed !== undefined) {
          processMainnetVrfEvent(deps, {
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

  logger.info('seed-courier:started');

  return {
    stop: () => {
      unwatch();
      logger.info('seed-courier:stopped');
    },
  };
}

/**
 * Deliver a seed to a specific pending duel on Saigon vault.
 */
export async function deliverSeedToDuel(
  deps: SeedCourierDeps,
  duelId: bigint,
  seed: bigint,
): Promise<`0x${string}`> {
  return deps.nonceQueue.enqueue(
    `fulfillExternalSeed:${duelId}`,
    async () =>
      deps.walletClient.writeContract({
        address: deps.cfg.vaultAddress,
        abi: [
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
        ] as const,
        functionName: 'fulfillExternalSeed',
        args: [duelId, seed],
        chain: null,
      } as never),
  );
}

/**
 * Check if the seed courier is enabled via environment variable.
 */
export function isSeedCourierEnabled(): boolean {
  return process.env.SEED_COURIER_ENABLED === 'true';
}
