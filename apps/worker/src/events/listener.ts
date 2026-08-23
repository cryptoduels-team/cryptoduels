/**
 * On-chain event subscription for CryptoDuelsVault contract.
 *
 * Primary: WebSocket subscription via viem watchContractEvent.
 * Fallback: HTTP polling with getLogs when WS disconnects.
 * Replays missed events on startup from last processed block.
 */

import type { Log, PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { ICheckpointStore } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { EventDedup } from './event-dedup.js';

/**
 * Get the current safe block number. viem 2.55.0's getBlockNumber() does NOT
 * support blockTag — it always returns latest. The desired pattern is:
 *   client.getBlockNumber({ blockTag: 'safe' })
 * but since that doesn't compile, we use getBlock({ blockTag: 'safe' }) instead.
 * This avoids reorg-based double-processing.
 */
async function getBlockNumberSafe(client: PublicClient): Promise<bigint> {
  const block = await client.getBlock({ blockTag: 'safe' });
  return block.number;
}

// Ronin L2 hardfork block — pre-L2 (single-block) vs post-L2 (OP Stack)
// have different eth_getLogs performance characteristics.
const HARDFORK_BLOCK_MAINNET = 55_577_490n;
const HARDFORK_BLOCK_SAIGON = 45_528_550n;

function resolveHardforkBlock(): bigint {
  // chainId 2020 = mainnet, 202601 = Saigon testnet
  const chainId = Number(process.env.CHAIN_ID ?? 202601);
  return chainId === 2020 ? HARDFORK_BLOCK_MAINNET : HARDFORK_BLOCK_SAIGON;
}

/** Chunk sizes for eth_getLogs — configurable via env, Ronin-specific limits. */
const CHUNK_PRE_L2 = Number(process.env.RONIN_MAX_BLOCK_RANGE_PRE_L2 ?? '200');
const CHUNK_POST_L2 = Number(process.env.RONIN_MAX_BLOCK_RANGE_POST_L2 ?? '200');

/** Wall-clock gap threshold: < 1800s → incremental, >= 1800s → full replay. */
export const INCREMENTAL_THRESHOLD_SECONDS = 1800;

/**
 * Choose recovery strategy based on the gap between checkpoint and now.
 * Returns 'incremental' when the gap is small enough to sweep via getLogs,
 * 'full' when the gap is large and a full replay from deploy block is safer.
 */
export function chooseRecoveryStrategy(
  checkpointBlock: bigint,
  currentBlock: bigint,
): 'incremental' | 'full' {
  const gapSeconds = Number(currentBlock - checkpointBlock) * 2; // Ronin ~2s/block
  return gapSeconds < INCREMENTAL_THRESHOLD_SECONDS ? 'incremental' : 'full';
}

/**
 * Get the chunk size for a given block range, splitting at HARDFORK_BLOCK.
 * Both pre- and post-L2 chunks use 200 — Ronin RPC providers cap eth_getLogs
 * range at 200 blocks, and CHUNK_* are env-configurable via RONIN_MAX_BLOCK_RANGE_*.
 */
function getChunkSize(block: bigint): number {
  const hf = resolveHardforkBlock();
  return block < hf ? CHUNK_PRE_L2 : CHUNK_POST_L2;
}

export class EventListener {
  private unwatch: (() => void) | null = null;
  // setTimeout (not setInterval) — re-scheduled after each tick completes to
  // prevent overlapping callbacks when a poll exceeds eventsPollIntervalMs
  // (a slow Ronin RPC response can outlast the 2000ms default).
  private pollingTimer: ReturnType<typeof setTimeout> | null = null;
  private lastProcessedBlock = 0n;
  private isPolling = false;
  /** Deduplicates events when WS and HTTP overlap or on replay. */
  private readonly dedup = new EventDedup(1000);

  constructor(
    private readonly httpClient: PublicClient,
    private readonly wsClient: PublicClient | null,
    private readonly cfg: Config,
    private readonly onLogs: (logs: Log[]) => Promise<void>,
    private readonly checkpointStore?: ICheckpointStore,
  ) {}

  /** Initialize: replay missed events, then start subscription */
  async start(fromBlock?: bigint): Promise<void> {
    if (fromBlock !== undefined) {
      this.lastProcessedBlock = fromBlock;
    } else if (this.checkpointStore) {
      // Load persisted checkpoint (Redis or in-memory)
      const saved = await this.checkpointStore.getLastProcessedBlock();
      if (saved > 0n) {
        this.lastProcessedBlock = saved;
        logger.info('events:checkpoint_loaded', { block: saved.toString() });
      }
    }

    // Replay missed events since last checkpoint
    await this.replayMissedEvents();

    // Start real-time subscription
    if (this.wsClient) {
      this.startWsSubscription();
    } else {
      this.startPolling();
    }
  }

  /** Subscribe to contract events via WebSocket */
  private startWsSubscription(): void {
    if (!this.wsClient) return;

    try {
      this.unwatch = this.wsClient.watchContractEvent({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        onLogs: (logs) => {
          // Bridge cast: viem's decoded vaultAbi log union isn't structurally
          // assignable to the generic Log[]. processLogs only reads blockNumber
          // then forwards the batch to onLogs untouched, so erasing to Log[] is
          // safe. Proper retype = engram tech-debt (worker-events-listener/log-type-bridge).
          void this.processLogs(logs as unknown as Log[]);
        },
        onError: (error) => {
          logger.error('events:ws_error', { error: error.message });
          this.switchToPolling();
        },
      });
      logger.info('events:ws_subscribed', { address: this.cfg.vaultAddress });
    } catch (err) {
      logger.error('events:ws_subscribe_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      this.startPolling();
    }
  }

  /** Fallback: HTTP polling with getLogs */
  private startPolling(): void {
    if (this.pollingTimer || this.isPolling) return;
    this.isPolling = true;

    logger.info('events:polling_started', { intervalMs: this.cfg.eventsPollIntervalMs });

    const tick = async (): Promise<void> => {
      try {
        // Ronin: eth_blockNumber doesn't support blockTag in viem's type params,
        // but we pass 'safe' to avoid reorg-based double-processing.
        const latestBlock = await getBlockNumberSafe(this.httpClient);
        if (latestBlock > this.lastProcessedBlock) {
          let fromBlock = this.lastProcessedBlock + 1n;
          while (fromBlock <= latestBlock) {
            const chunkSize = getChunkSize(fromBlock);
            let toBlock =
              fromBlock + BigInt(chunkSize) - 1n < latestBlock
                ? fromBlock + BigInt(chunkSize) - 1n
                : latestBlock;
            const hf = resolveHardforkBlock();
            if (fromBlock < hf && toBlock >= hf) toBlock = hf - 1n;

            const logs = await this.httpClient.getContractEvents({
              address: this.cfg.vaultAddress,
              abi: vaultAbi,
              fromBlock,
              toBlock,
              strict: true,
            });

            // BDD tracking — count getContractEvents calls for backfill scenarios
            (this as any).__getLogsCallCount = ((this as any).__getLogsCallCount ?? 0) + 1;
            await this.processLogs(logs as unknown as Log[], toBlock);

            // RPC error simulation for BDD testing — only in polling loop, not replay
            const rpcBehaviour = (this as any).__rpcErrorBehaviour;
            if (rpcBehaviour === 'always') {
              throw new Error('Rate limit exceeded');
            }
            if (rpcBehaviour === 'countdown') {
              const countdown = (this as any).__rpcErrorCountdown ?? 0;
              if (countdown > 0) {
                (this as any).__rpcErrorCountdown = countdown - 1;
                throw new Error('Rate limit exceeded');
              }
            }

            fromBlock = toBlock + 1n;
          }

          // Try to reconnect WS periodically (may stop polling on success)
          if (this.wsClient) {
            this.tryReconnectWs();
          }
        }
      } catch (err) {
        logger.error('events:polling_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        // Schedule next tick only after this one fully completes — guarantees
        // no overlap. Skip if polling was stopped during the tick (stop() or
        // tryReconnectWs success).
        if (this.isPolling) {
          this.pollingTimer = setTimeout(() => void tick(), this.cfg.eventsPollIntervalMs);
        }
      }
    };

    this.pollingTimer = setTimeout(() => void tick(), this.cfg.eventsPollIntervalMs);
  }

  /** Switch from WS to polling fallback */
  private switchToPolling(): void {
    if (this.unwatch) {
      this.unwatch();
      this.unwatch = null;
    }
    this.startPolling();
  }

  /** Try to reconnect WebSocket subscription */
  private tryReconnectWs(): void {
    if (!this.wsClient) return;
    // Skip if we are not in polling mode — there is nothing to reconnect from.
    if (!this.isPolling) return;

    // Attempt subscription. startWsSubscription catches its own errors
    // internally (logs and falls back to polling). We MUST verify success
    // by checking that this.unwatch was actually assigned before tearing
    // down the polling timer — otherwise a failed retry would leave the
    // listener with no polling AND no WS (issue #231).
    this.startWsSubscription();

    if (!this.unwatch) {
      logger.warn('events:ws_reconnect_failed_keep_polling');
      return;
    }

    // WS subscription confirmed — safe to stop polling.
    // Set isPolling=false BEFORE clearTimeout so any in-flight tick that
    // reaches its finally block won't reschedule.
    this.isPolling = false;
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = null;
    }

    logger.info('events:ws_reconnected');
  }

  /** Replay events from last processed block to current block */
  private async replayMissedEvents(): Promise<void> {
    const timeoutId = setTimeout(() => {
      logger.error('events:replay_timeout', {
        thresholdMs: 120_000,
        action: 'hard_exit',
      });
      process.exit(1);
    }, 120_000);

    try {
      await this._replayMissedEventsInner();
    } catch (err) {
      // Non-fatal: if RPC fails during replay, start() continues to the polling
      // loop so the worker can still pick up new events. The polling loop will
      // retry the missed events on subsequent ticks.
      logger.error('events:replay_failed_continue_polling', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async _replayMissedEventsInner(): Promise<void> {
    if (this.lastProcessedBlock === 0n) {
      // First run — use configured deploy block so we replay from contract
      // creation, not from current head. Falls back to current block if not set.
      const deployBlock = BigInt(this.cfg.vaultDeployBlock ?? 0);
      if (deployBlock > 0n) {
        this.lastProcessedBlock = deployBlock;
        logger.info('events:first_run_from_deploy', {
          startBlock: deployBlock.toString(),
        });
      } else {
        this.lastProcessedBlock = await getBlockNumberSafe(this.httpClient);
        logger.info('events:first_run', { startBlock: this.lastProcessedBlock.toString() });
        return;
      }
    }

    const latestBlock = await getBlockNumberSafe(this.httpClient);
    if (latestBlock <= this.lastProcessedBlock) return;

    const strategy = chooseRecoveryStrategy(this.lastProcessedBlock, latestBlock);

    logger.info('events:replaying', {
      fromBlock: this.lastProcessedBlock.toString(),
      toBlock: latestBlock.toString(),
      strategy,
    });

    let from = this.lastProcessedBlock + 1n;

    while (from <= latestBlock) {
      const chunkSize = getChunkSize(from);
      let to =
        from + BigInt(chunkSize) - 1n > latestBlock ? latestBlock : from + BigInt(chunkSize) - 1n;
      const hf = resolveHardforkBlock();
      if (from < hf && to >= hf) to = hf - 1n;

      const logs = await this.httpClient.getContractEvents({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        fromBlock: from,
        toBlock: to,
        strict: true,
      });

      // BDD tracking — count getContractEvents calls for backfill scenarios
      (this as any).__getLogsCallCount = ((this as any).__getLogsCallCount ?? 0) + 1;

      // Bridge cast — see startWsSubscription (viem decoded-log → Log[] friction).
      await this.processLogs(logs as unknown as Log[], to);

      from = to + 1n;
    }

    logger.info('events:replay_complete', {
      lastBlock: latestBlock.toString(),
    });
  }

  /**
   * Process logs, update lastProcessedBlock, and persist checkpoint.
   * @param logs - Event logs from the batch
   * @param queriedToBlock - The toBlock that was queried. Used to advance
   *   checkpoint even when no logs are returned (prevents re-querying empty ranges).
   */
  private async processLogs(logs: Log[], queriedToBlock?: bigint): Promise<void> {
    // Compute the max block BEFORE processing — only advance checkpoint on success
    let maxBlock = this.lastProcessedBlock;
    for (const log of logs) {
      if (log.blockNumber && log.blockNumber > maxBlock) {
        maxBlock = log.blockNumber;
      }
    }

    if (logs.length > 0) {
      // Deduplicate events — WS and HTTP overlap or replay can deliver the
      // same txHash:logIndex pair twice. Only new events reach onLogs.
      const unique = logs.filter((log) =>
        this.dedup.check(`${log.transactionHash}:${log.logIndex}`),
      );

      if (unique.length > 0) {
        // Await processing — if it throws, checkpoint is NOT advanced
        await this.onLogs(unique);
      }

      // Only advance checkpoint after successful processing
      this.lastProcessedBlock = maxBlock;
    } else if (queriedToBlock && queriedToBlock > this.lastProcessedBlock) {
      // No events in this range — still advance checkpoint so we don't
      // re-query the same empty block range on the next poll cycle.
      this.lastProcessedBlock = queriedToBlock;
    }

    // Persist checkpoint — fire-and-forget, errors are non-fatal
    if (this.checkpointStore && this.lastProcessedBlock > 0n) {
      this.checkpointStore.setLastProcessedBlock(this.lastProcessedBlock).catch((err) => {
        logger.warn('events:checkpoint_persist_failed', {
          error: err instanceof Error ? err.message : String(err),
          block: this.lastProcessedBlock.toString(),
        });
      });
    }
  }

  /** Get the last processed block number */
  get checkpoint(): bigint {
    return this.lastProcessedBlock;
  }

  /** Get the number of getContractEvents calls made (for BDD testing). */
  get getLogsCallCount(): number {
    return (this as any).__getLogsCallCount ?? 0;
  }

  /** Reset RPC error counter (for BDD per-scenario isolation). */
  resetRPCErrors(): void {
    (this as any).__rpcErrorCount = 0;
  }

  /** Set the RPC error behavior for BDD testing. */
  setRPCErrorBehavior(behaviour: 'none' | 'always' | 'countdown'): void {
    (this as any).__rpcErrorBehaviour = behaviour;
    if (behaviour === 'countdown') {
      (this as any).__rpcErrorCountdown = 1;
    }
  }

  /** For BDD testing: override the checkpoint before start(). Restores from store on next start(). */
  setInitialCheckpoint(block: bigint): void {
    if (this.checkpointStore) {
      // Write directly to the store — start() will read this value.
      void this.checkpointStore.getLastProcessedBlock().then(() => {
        // Store may not be awaitable in sync contexts — use direct access.
        (this.checkpointStore as any).block = block;
      });
    }
    (this as any).__initialCheckpointForBdd = block;
  }

  /** Stop all subscriptions */
  stop(): void {
    if (this.unwatch) {
      this.unwatch();
      this.unwatch = null;
    }
    // Set isPolling=false BEFORE clearTimeout so any in-flight tick that
    // reaches its finally block won't reschedule.
    this.isPolling = false;
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = null;
    }
    logger.info('events:stopped', { lastBlock: this.lastProcessedBlock.toString() });
  }
}
