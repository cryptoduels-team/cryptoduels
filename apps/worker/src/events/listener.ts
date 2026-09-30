/**
 * On-chain event subscription for CryptoDuelsVault contract.
 *
 * Primary: WebSocket subscription via viem watchContractEvent.
 * Fallback: HTTP polling with getLogs when WS disconnects.
 * Replays missed events on startup from last processed block.
 */

import { Effect, Ref } from 'effect';
import type { Log, PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { ICheckpointStore } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { sweepBlocks } from './block-sweeper.js';
import { DryRunReplay } from './dry-run-replay.js';
import {
  advanceCheckpointAtomic,
  checkListenerCB,
  deduplicateEvent,
  eventKey,
  getCheckpoint,
  getListenerCBState,
  makeCheckpointRef,
  recordListenerFailure,
  recordListenerSuccess,
  resilientResubscribe,
  SWEEP_TIMEOUT_MS,
  withTimeout,
} from './effect-listener-resilience.js';
import { chooseRecoveryStrategy, getBlockNumberSafe } from './listener-recovery-strategy.js';
import { handleReorg } from './reorg-handler.js';

/** Hard timeout for the startup replay of missed events (ms). */
export const RECOVERY_TIMEOUT_MS = 120_000;

export {
  chooseRecoveryStrategy,
  getBlockNumberSafe,
  INCREMENTAL_THRESHOLD_SECONDS,
} from './listener-recovery-strategy.js';

export class EventListener {
  private unwatch: (() => void) | null = null;
  private pollingTimer: ReturnType<typeof setTimeout> | null = null;
  private lastProcessedBlock = 0n;
  private isPolling = false;
  private readonly seenEvents = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
  private readonly cbRef = getListenerCBState(this, {
    failureThreshold: 3,
    resetTimeoutMs: 30_000,
    halfOpenMax: 1,
  });
  private readonly checkpointRef = makeCheckpointRef(0n);
  private readonly _dryRun = new DryRunReplay({
    check: (key: string) => deduplicateEvent(this.seenEvents, key),
  });

  // BDD test doubles — typed private fields (not `as any`)
  private __getLogsCallCount = 0;
  private __rpcErrorBehaviour: 'none' | 'always' | 'countdown' = 'none';
  private __rpcErrorCountdown = 0;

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
      Effect.runSync(Ref.set(this.checkpointRef, fromBlock));
    } else if (this.checkpointStore) {
      const saved = await this.checkpointStore.getLastProcessedBlock();
      if (saved > 0n) {
        this.lastProcessedBlock = saved;
        Effect.runSync(Ref.set(this.checkpointRef, saved));
        logger.info('events:checkpoint_loaded', { block: saved.toString() });
      }
    }

    // Replay missed events since last checkpoint
    await this.replayMissedEvents();

    // Start real-time subscription
    if (this.wsClient) {
      const unwatch = this.startWsSubscription();
      if (!unwatch) this.startPolling();
    } else {
      this.startPolling();
    }
  }

  /** Subscribe to contract events via WebSocket. Returns unwatch handle or null. */
  private startWsSubscription(): (() => void) | null {
    if (!this.wsClient) return null;
    try {
      const unwatch = this.wsClient.watchContractEvent({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        onLogs: (logs) => void this.processLogs(logs as unknown as Log[]),
        onError: (error) => {
          logger.error('events:ws_error', { error: error.message });
          this.switchToPolling();
        },
      });
      this.unwatch = unwatch;
      logger.info('events:ws_subscribed', { address: this.cfg.vaultAddress });
      return unwatch;
    } catch (err) {
      logger.error('events:ws_subscribe_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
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
        // Fail-fast if circuit breaker is OPEN — skip this tick entirely.
        if (Effect.runSyncExit(checkListenerCB(this.cbRef))._tag === 'Failure') return;

        const latestBlock = await getBlockNumberSafe(this.httpClient);
        if (latestBlock > this.lastProcessedBlock) {
          const fromBlock = this.lastProcessedBlock + 1n;
          await Effect.runPromise(
            withTimeout(
              Effect.tryPromise({
                try: () =>
                  sweepBlocks(fromBlock, latestBlock, async (fb, tb) => {
                    await this.fetchAndProcess(fb, tb, true);
                  }),
                catch: (e) => e,
              }),
              SWEEP_TIMEOUT_MS,
              'poll-sweep',
            ) as Effect.Effect<void, never>,
          );
          // Try to reconnect WS periodically (may stop polling on success)
          if (this.wsClient) {
            this.tryReconnectWs();
          }
        }
        recordListenerSuccess(this.cbRef);
      } catch (err) {
        recordListenerFailure(this.cbRef);
        logger.error('events:polling_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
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

  /** Try to reconnect WebSocket subscription with bounded retries. */
  private tryReconnectWs(): void {
    if (!this.wsClient) return;
    if (!this.isPolling) return;

    void resilientResubscribe(
      {
        subscribe: () => {
          const u = this.startWsSubscription();
          if (!u) throw new Error('ws_subscribe_returned_null');
          return u;
        },
        onError: (err) => {
          logger.error('events:ws_resubscribe_attempt_failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        },
      },
      this.cbRef,
    ).then((unwatch) => {
      if (!unwatch) {
        logger.warn('events:ws_reconnect_failed_keep_polling');
        return;
      }
      this.unwatch = unwatch;
      this.isPolling = false;
      if (this.pollingTimer) {
        clearTimeout(this.pollingTimer);
        this.pollingTimer = null;
      }
      logger.info('events:ws_reconnected');
    });
  }

  /** Replay events from last processed block to current block */
  private async replayMissedEvents(): Promise<void> {
    try {
      await Effect.runPromise(
        withTimeout(
          Effect.tryPromise({
            try: () => this._replayMissedEventsInner(),
            catch: (e) => e,
          }),
          RECOVERY_TIMEOUT_MS,
          'replay-missed-events',
        ) as Effect.Effect<void, never>,
      );
    } catch (err) {
      logger.error('events:replay_failed_continue_polling', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async _replayMissedEventsInner(): Promise<void> {
    if (this.lastProcessedBlock === 0n) {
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

    await sweepBlocks(this.lastProcessedBlock + 1n, latestBlock, async (fromBlock, toBlock) => {
      await this.fetchAndProcess(fromBlock, toBlock, false);
    });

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

    // Deterministic ordering: sort by blockNumber asc, then logIndex asc.
    // viem does not guarantee ordering — required for correct checkpointing.
    logs.sort((a, b) => {
      const bnA = a.blockNumber ?? 0n;
      const bnB = b.blockNumber ?? 0n;
      if (bnA !== bnB) return bnA < bnB ? -1 : 1;
      return (a.logIndex ?? 0n) < (b.logIndex ?? 0n) ? -1 : 1;
    });

    // BDD tracking — count getContractEvents calls for backfill scenarios
    this.__getLogsCallCount += 1;

    if (isPolling) {
      if (this.__rpcErrorBehaviour === 'always') {
        throw new Error('Rate limit exceeded');
      }
      // Stryker disable next-line ConditionalExpression: equivalent — entering this branch with non-countdown behavior always finds countdown 0 and throws nothing; the skip variant is killed by the countdown recovery test
      if (this.__rpcErrorBehaviour === 'countdown') {
        if (this.__rpcErrorCountdown > 0) {
          this.__rpcErrorCountdown -= 1;
          throw new Error('Rate limit exceeded');
        }
      }
    }

    // Bridge cast — viem decoded-log → Log[] friction.
    await this.processLogs(logs as unknown as Log[], toBlock);
  }

  private async processLogs(logs: Log[], queriedToBlock?: bigint): Promise<void> {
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
      if (newCheckpoint < this.lastProcessedBlock) {
        this.lastProcessedBlock = newCheckpoint;
        Effect.runSync(Ref.set(this.checkpointRef, newCheckpoint));
      }
    }

    let maxBlock = this.lastProcessedBlock;
    for (const log of liveLogs) {
      if (log.blockNumber && log.blockNumber > maxBlock) {
        maxBlock = log.blockNumber;
      }
    }

    if (liveLogs.length > 0) {
      const unique = liveLogs.filter((log) => deduplicateEvent(this.seenEvents, eventKey(log)));
      if (unique.length > 0) {
        await this.onLogs(unique);
      }
      await advanceCheckpointAtomic(this.checkpointRef, maxBlock);
      this.lastProcessedBlock = getCheckpoint(this.checkpointRef);
    } else if (queriedToBlock && queriedToBlock > this.lastProcessedBlock) {
      await advanceCheckpointAtomic(this.checkpointRef, queriedToBlock);
      this.lastProcessedBlock = getCheckpoint(this.checkpointRef);
    }

    if (this.checkpointStore && this.lastProcessedBlock > 0n) {
      void this.checkpointStore.setLastProcessedBlock(this.lastProcessedBlock).catch((err) => {
        logger.warn('events:checkpoint_persist_failed', {
          error: err instanceof Error ? err.message : String(err),
          block: this.lastProcessedBlock.toString(),
        });
      });
    }
  }

  setDryRun(enabled: boolean): void {
    this._dryRun.enabled = enabled;
  }

  get checkpoint(): bigint {
    return this.lastProcessedBlock;
  }

  get getLogsCallCount(): number {
    return this.__getLogsCallCount;
  }

  /** Reset RPC error counters (for BDD per-scenario isolation). */
  // Stryker disable next-line BlockStatement: counter is BDD-only bookkeeping, never read by production paths
  resetRPCErrors(): void {
    this.__getLogsCallCount = 0;
    this.__rpcErrorCountdown = 0;
  }

  /** Expose processLogs for dry-run test coverage (processLogs is private). */
  // Stryker disable next-line BlockStatement: processLogs is private; only test code calls this.
  __testProcessLogs(logs: Log[], toBlock?: bigint): Promise<void> {
    return this.processLogs(logs, toBlock);
  }

  /** Expose lastProcessedBlock setter for tests that simulate post-replay state. */
  // Stryker disable next-line BlockStatement: setter only used in tests.
  set __testLastProcessedBlock(v: bigint) {
    this.lastProcessedBlock = v;
  }

  /** Set the RPC error behavior for BDD testing. */
  setRPCErrorBehavior(behaviour: 'none' | 'always' | 'countdown'): void {
    this.__rpcErrorBehaviour = behaviour;
    // Stryker disable next-line ConditionalExpression: equivalent — the enter variant arms a countdown counter no non-countdown behavior reads; the skip variant stays covered by the countdown recovery test
    if (behaviour === 'countdown') {
      this.__rpcErrorCountdown = 1;
    }
  }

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
