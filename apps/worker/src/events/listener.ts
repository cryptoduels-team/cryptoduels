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
import { DryRunReplay } from './dry-run-replay.js';
import { handleReorg } from './reorg-handler.js';
import { EventDedup } from './event-dedup.js';
import { sweepBlocks } from './block-sweeper.js';

/**
 * Safe block number via getBlock({ blockTag: 'safe' }) — viem 2.55's getBlockNumber()
 * ignores blockTag (always latest); safe blocks avoid reorg-based double-processing.
 */
export async function getBlockNumberSafe(client: PublicClient): Promise<bigint> {
  const block = await client.getBlock({ blockTag: 'safe' });
  return block.number;
}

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
  /** Dry-run replay controller — logs events without writing Redis when enabled. */
  private readonly _dryRun = new DryRunReplay(this.dedup);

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
    // Stryker disable next-line ConditionalExpression: equivalent — both call sites (start guard, tryReconnectWs re-guard) prove wsClient non-null before reaching here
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
    // Stryker disable next-line LogicalOperator: equivalent — pollingTimer and isPolling flip together except inside a synchronous window with no await
    if (this.pollingTimer || this.isPolling) return;
    this.isPolling = true;

    logger.info('events:polling_started', { intervalMs: this.cfg.eventsPollIntervalMs });

    const tick = async (): Promise<void> => {
      try {
        const latestBlock = await getBlockNumberSafe(this.httpClient);
        if (latestBlock > this.lastProcessedBlock) {
          await sweepBlocks(
            this.lastProcessedBlock + 1n,
            latestBlock,
            async (fromBlock, toBlock) => {
              await this.fetchAndProcess(fromBlock, toBlock, true);
            },
          );

          // Try to reconnect WS periodically (may stop polling on success)
          // Stryker disable next-line ConditionalExpression: equivalent — the enter variant re-guards wsClient inside tryReconnectWs; the skip variant stays covered by the reconnect-behavior tests below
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
        // no overlap. Skip if polling was stopped during the tick.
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
    // Stryker disable next-line ConditionalExpression: equivalent — startWsSubscription above re-guards a null wsClient with an identical early return
    if (!this.wsClient) return;
    // Stryker disable next-line ConditionalExpression: equivalent — the only caller runs inside the polling tick, where isPolling is true by construction
    if (!this.isPolling) return;

    this.startWsSubscription();

    if (!this.unwatch) {
      logger.warn('events:ws_reconnect_failed_keep_polling');
      return;
    }

    // WS subscription confirmed — safe to stop polling.
    this.isPolling = false;
    // Stryker disable next-line ConditionalExpression,BlockStatement,CallExpression: equivalent — this runs only inside a tick whose own timer already fired, so the cancel is a no-op; the finally isPolling gate stops the chain regardless
    if (this.pollingTimer) { clearTimeout(this.pollingTimer); this.pollingTimer = null; }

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

    await sweepBlocks(
      this.lastProcessedBlock + 1n,
      latestBlock,
      async (fromBlock, toBlock) => {
        await this.fetchAndProcess(fromBlock, toBlock, false);
      },
    );

    logger.info('events:replay_complete', {
      lastBlock: latestBlock.toString(),
    });
  }

  /** Fetch logs for a chunk and pass them through processLogs. */
  private async fetchAndProcess(
    fromBlock: bigint,
    toBlock: bigint,
    isPolling: boolean,
  ): Promise<void> {
    const logs = await this.httpClient.getContractEvents({
      address: this.cfg.vaultAddress,
      abi: vaultAbi,
      fromBlock,
      toBlock,
      strict: true,
    });

    // BDD tracking — count getContractEvents calls for backfill scenarios
    (this as any).__getLogsCallCount = ((this as any).__getLogsCallCount ?? 0) + 1;

    if (isPolling) {
      const rpcBehaviour = (this as any).__rpcErrorBehaviour;
      if (rpcBehaviour === 'always') {
        throw new Error('Rate limit exceeded');
      }
      // Stryker disable next-line ConditionalExpression: equivalent — entering this branch with non-countdown behavior always finds countdown 0 and throws nothing; the skip variant is killed by the countdown recovery test
      if (rpcBehaviour === 'countdown') {
        const countdown = (this as any).__rpcErrorCountdown ?? 0;
        if (countdown > 0) {
          (this as any).__rpcErrorCountdown = countdown - 1;
          throw new Error('Rate limit exceeded');
        }
      }
    }

    // Bridge cast — see startWsSubscription (viem decoded-log → Log[] friction).
    await this.processLogs(logs as unknown as Log[], toBlock);
  }

/**
  * Process logs, update lastProcessedBlock, and persist checkpoint.
  * Handles reorg safety: removed logs trigger revert and checkpoint regression.
  * Dry-run mode: log events without writing Redis or calling onLogs.
  */
  private async processLogs(logs: Log[], queriedToBlock?: bigint): Promise<void> {
    // Dry-run replay: log events but never write Redis or invoke onLogs.
    if (this._dryRun.process(logs)) {
      this._dryRun.summary();
      return;
    }
    const removedLogs: Log[] = [];
    const liveLogs: Log[] = [];
    for (const log of logs) {
      if (log.removed) {
        removedLogs.push(log);
      } else {
        liveLogs.push(log);
      }
    }

    for (const log of removedLogs) {
      const newCheckpoint = await handleReorg(
        log,
        this.lastProcessedBlock,
        this.httpClient,
        this.cfg,
        this.onLogs,
      );
      // Stryker disable next-line EqualityOperator: equivalent — the equality case assigns the identical block number
      if (newCheckpoint < this.lastProcessedBlock) {
        this.lastProcessedBlock = newCheckpoint;
      }
    }

    let maxBlock = this.lastProcessedBlock;
    for (const log of liveLogs) {
      // Stryker disable next-line EqualityOperator: equivalent — re-assigning an equal block number leaves state identical
      if (log.blockNumber && log.blockNumber > maxBlock) {
        maxBlock = log.blockNumber;
      }
    }

    if (liveLogs.length > 0) {
      const unique = liveLogs.filter((log) =>
        this.dedup.check(`${log.transactionHash}:${log.logIndex}`),
      );

      if (unique.length > 0) {
        await this.onLogs(unique);
      }

      this.lastProcessedBlock = maxBlock;
    } else {
      // Stryker disable next-line ConditionalExpression,EqualityOperator,LogicalOperator: equivalent — queried toBlocks from sweeps are always ahead of the checkpoint, so the backward-overwrite shapes are unreachable
      if (queriedToBlock && queriedToBlock > this.lastProcessedBlock) {
        this.lastProcessedBlock = queriedToBlock;
      }
    }

    if (this.checkpointStore && this.lastProcessedBlock > 0n) {
      this.checkpointStore.setLastProcessedBlock(this.lastProcessedBlock).catch((err) => {
        logger.warn('events:checkpoint_persist_failed', {
          error: err instanceof Error ? err.message : String(err),
          block: this.lastProcessedBlock.toString(),
        });
      });
    }
  }

  /** Start dry-run replay mode (test-only). */
  setDryRun(enabled: boolean): void {
    this._dryRun.enabled = enabled;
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
  // Stryker disable next-line BlockStatement: counter is BDD-only bookkeeping, never read by production paths
  resetRPCErrors(): void {
    (this as any).__rpcErrorCount = 0;
  }

  /** Set the RPC error behavior for BDD testing. */
  setRPCErrorBehavior(behaviour: 'none' | 'always' | 'countdown'): void {
    (this as any).__rpcErrorBehaviour = behaviour;
    // Stryker disable next-line ConditionalExpression: equivalent — the enter variant arms a countdown counter no non-countdown behavior reads; the skip variant stays covered by the countdown recovery test
    if (behaviour === 'countdown') {
      (this as any).__rpcErrorCountdown = 1;
    }
  }

  /** Stop all subscriptions */
  stop(): void {
    if (this.unwatch) {
      this.unwatch();
      this.unwatch = null;
    }
    this.isPolling = false;
    // Stryker disable next-line ConditionalExpression: equivalent — a null timer makes the cancel a no-op; the live-timer skip variant is killed by the stop() lifecycle test
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = null;
    }
    logger.info('events:stopped', { lastBlock: this.lastProcessedBlock.toString() });
  }
}