/**
 * On-chain event subscription for CryptoDuelsVault contract.
 *
 * Primary: WebSocket subscription via viem watchContractEvent.
 * Fallback: HTTP polling with getLogs when WS disconnects.
 * Replays missed events on startup from last processed block.
 */

import type { PublicClient, Log } from 'viem';
import { vaultAbi } from '../operator/abi.js';
import { logger } from '../logger.js';
import type { Config } from '../config.js';
import type { ICheckpointStore } from '../infra/interfaces.js';

const POLL_INTERVAL_MS = 3_000; // 3 seconds
const RONIN_MAX_BLOCK_RANGE = 200n; // Ronin RPC limit for eth_getLogs

export class EventListener {
  private unwatch: (() => void) | null = null;
  private pollingTimer: ReturnType<typeof setInterval> | null = null;
  private lastProcessedBlock = 0n;
  private isPolling = false;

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
    if (this.pollingTimer) return;
    this.isPolling = true;

    logger.info('events:polling_started', { intervalMs: POLL_INTERVAL_MS });

    this.pollingTimer = setInterval(async () => {
      try {
        const latestBlock = await this.httpClient.getBlockNumber();
        if (latestBlock <= this.lastProcessedBlock) return;

        // Chunk into RONIN_MAX_BLOCK_RANGE segments (Ronin RPC limit)
        let fromBlock = this.lastProcessedBlock + 1n;
        while (fromBlock <= latestBlock) {
          const toBlock = fromBlock + RONIN_MAX_BLOCK_RANGE - 1n < latestBlock
            ? fromBlock + RONIN_MAX_BLOCK_RANGE - 1n
            : latestBlock;

          const logs = await this.httpClient.getContractEvents({
            address: this.cfg.vaultAddress,
            abi: vaultAbi,
            fromBlock,
            toBlock,
          });

          await this.processLogs(logs as unknown as Log[]);
          fromBlock = toBlock + 1n;
        }

        // Try to reconnect WS periodically
        if (this.wsClient) {
          this.tryReconnectWs();
        }
      } catch (err) {
        logger.error('events:polling_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, POLL_INTERVAL_MS);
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

    try {
      // Start WS subscription BEFORE stopping polling — if WS fails,
      // polling continues uninterrupted. Event dedup prevents double-processing.
      this.startWsSubscription();

      // WS subscription started — now safe to stop polling
      if (this.pollingTimer) {
        clearInterval(this.pollingTimer);
        this.pollingTimer = null;
        this.isPolling = false;
      }

      logger.info('events:ws_reconnected');
    } catch {
      // WS still down — polling continues (never stopped)
    }
  }

  /** Replay events from last processed block to current block */
  private async replayMissedEvents(): Promise<void> {
    if (this.lastProcessedBlock === 0n) {
      // First run — get current block and start from there
      this.lastProcessedBlock = await this.httpClient.getBlockNumber();
      logger.info('events:first_run', { startBlock: this.lastProcessedBlock.toString() });
      return;
    }

    const latestBlock = await this.httpClient.getBlockNumber();
    if (latestBlock <= this.lastProcessedBlock) return;

    logger.info('events:replaying', {
      fromBlock: this.lastProcessedBlock.toString(),
      toBlock: latestBlock.toString(),
    });

    let from = this.lastProcessedBlock + 1n;

    while (from <= latestBlock) {
      const to = from + RONIN_MAX_BLOCK_RANGE - 1n > latestBlock ? latestBlock : from + RONIN_MAX_BLOCK_RANGE - 1n;

      const logs = await this.httpClient.getContractEvents({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        fromBlock: from,
        toBlock: to,
      });

      if (logs.length > 0) {
        await this.processLogs(logs as unknown as Log[]);
      }

      from = to + 1n;
    }

    logger.info('events:replay_complete', {
      lastBlock: latestBlock.toString(),
    });
  }

  /** Process logs, update lastProcessedBlock, and persist checkpoint */
  private async processLogs(logs: Log[]): Promise<void> {
    // Compute the max block BEFORE processing — only advance checkpoint on success
    let maxBlock = this.lastProcessedBlock;
    for (const log of logs) {
      if (log.blockNumber && log.blockNumber > maxBlock) {
        maxBlock = log.blockNumber;
      }
    }

    if (logs.length > 0) {
      // Await processing — if it throws, checkpoint is NOT advanced
      await this.onLogs(logs);

      // Only advance checkpoint after successful processing
      this.lastProcessedBlock = maxBlock;

      // Persist checkpoint asynchronously — fire-and-forget, errors are non-fatal
      if (this.checkpointStore) {
        this.checkpointStore.setLastProcessedBlock(this.lastProcessedBlock).catch((err) => {
          logger.warn('events:checkpoint_persist_failed', {
            error: err instanceof Error ? err.message : String(err),
            block: this.lastProcessedBlock.toString(),
          });
        });
      }
    }
  }

  /** Get the last processed block number */
  get checkpoint(): bigint {
    return this.lastProcessedBlock;
  }

  /** Stop all subscriptions */
  stop(): void {
    if (this.unwatch) {
      this.unwatch();
      this.unwatch = null;
    }
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
    this.isPolling = false;
    logger.info('events:stopped', { lastBlock: this.lastProcessedBlock.toString() });
  }
}
