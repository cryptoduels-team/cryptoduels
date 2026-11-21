/**
 * VRF oracle keeper — observes `RandomSeedRequested` on-chain and submits
 * `fulfillRandomSeed` with an ECVRF proof derived from the oracle key.
 *
 * Lifecycle: `start()` watches the event; `stop()` unsubscribes.
 * Disabled (no-op) when `VRF_ORACLE_KEY` or `VRF_COORDINATOR_ADDRESS` is unset.
 *
 * Never throws out of the event handler; never crashes the worker.
 * Failed fulfillments are logged and dropped (ADR-0033 settle ladder covers them).
 *
 * @module vrf/oracle-service
 */

import type { Address, Log, PublicClient, WalletClient } from 'viem';
import { encodeFunctionData, parseGwei } from 'viem';
import { logger } from '../logger.js';
import {
  FULFILL_RANDOM_SEED_ABI,
  GET_REQUEST_ABI,
  vrfCoordinatorAbi,
} from '../operator/abi/vrf-coordinator.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { proofToContractArgs } from './proof-args.js';
import { prove } from './prover.js';

/** SLA target: end-to-end event → confirmation (ms). */
const E2E_SLA_MS = 60_000;

/** Gas multiplier for fulfillment — estimateGas buffer. */
const GAS_MULTIPLIER = 1.2;

// ── Types ──────────────────────────────────────────────────────────────

export interface VrfOracleDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  wsPublicClient: PublicClient | null;
  coordinatorAddress: Address;
  oracleKey: `0x${string}`;
  /**
   * Operator nonce queue. The keeper shares the operator EOA, so the fulfill
   * submit must ride the queue like every other operator transaction; a
   * queue-less caller (tests, legacy wiring) keeps the direct send.
   */
  nonceQueue?: NonceQueue;
}

/**
 * Internal fulfillment state — shared between the event handler and
 * the externally-testable `__testFulfill` method.
 */
interface FulfillState {
  seen: Set<string>;
  deps: VrfOracleDeps;
}

/**
 * Fulfill a single VRF request (seed derivation + on-chain submission).
 *
 * Exposed for testing via `__testFulfill` on the service handle.
 *
 * @internal Used by both the event handler and tests.
 */
export async function fulfill(
  state: FulfillState,
  reqHash: `0x${string}`,
  eventTimestamp: number,
): Promise<void> {
  // Dedup: seen only on terminal outcomes; transient failures stay retryable.
  if (state.seen.has(reqHash)) {
    logger.info('vrf_request_deduped', {
      reqHash,
      action: 'vrf_request_deduped',
    });
    return;
  }
  logger.info('vrf_request_seen', { reqHash, action: 'vrf_request_seen' });

  // Re-check on-chain: skip if already fulfilled.
  try {
    const status = await state.deps.publicClient.readContract({
      address: state.deps.coordinatorAddress,
      abi: [GET_REQUEST_ABI],
      functionName: 'getRequest',
      args: [reqHash],
    });
    // status is a RequestStatus tuple — viem infers named fields from the ABI output.
    const fulfilled = (status as { fulfilled: boolean }).fulfilled;
    if (fulfilled) {
      // Terminal: chain already answered — mark to stop re-polling and bound `seen`.
      state.seen.add(reqHash);
      logger.info('vrf_request_already_fulfilled', {
        reqHash,
        action: 'vrf_request_already_fulfilled',
      });
      return;
    }
  } catch {
    logger.error('vrf_getRequest_failed', {
      reqHash,
      error: (err: unknown) => (err instanceof Error ? err.message : String(err)),
      action: 'vrf_getRequest_failed',
    });
    return;
  }

  // Produce the proof: seedInput = uint256(reqHash).
  const seedInput = BigInt(`0x${reqHash.slice(2)}`);
  let proof: ReturnType<typeof prove>;
  try {
    proof = prove(seedInput, state.deps.oracleKey);
  } catch (err) {
    logger.error('vrf_prove_failed', {
      reqHash,
      error: err instanceof Error ? err.message : String(err),
      action: 'vrf_prove_failed',
    });
    return;
  }

  // Estimate gas for fulfillRandomSeed via viem (ABI-encoded).
  // Fallback when estimateGas fails: forge measured ~2.7M gas for a real
  // fulfill (ECVRF verification dominates); 500k would revert on-chain.
  let gasLimit: bigint = 3_500_000n;
  let encodedData: `0x${string}` | undefined;
  try {
    encodedData = encodeFunctionData({
      abi: [FULFILL_RANDOM_SEED_ABI],
      functionName: 'fulfillRandomSeed',
      args: [proofToContractArgs(proof), reqHash],
    });
  } catch {
    // Encoding failed; keep fallback gas limit.
  }

  if (encodedData) {
    try {
      gasLimit = (await state.deps.publicClient.estimateGas({
        account: state.deps.walletClient.account?.address,
        to: state.deps.coordinatorAddress,
        data: encodedData,
      })) as bigint;
      gasLimit = (gasLimit * BigInt(Math.ceil(GAS_MULTIPLIER * 1000))) / 1000n;
    } catch {
      logger.warn('vrf_estimateGas_failed', {
        reqHash,
        error: (err: unknown) => (err instanceof Error ? err.message : String(err)),
        action: 'vrf_estimateGas_failed',
        hint: 'Using safe fallback gas limit.',
      });
      gasLimit = 3_500_000n;
    }
  }

  // Estimate fees from the RPC.
  let maxFeePerGas: bigint;
  let maxPriorityFeePerGas: bigint;
  try {
    const fees = await state.deps.publicClient.estimateFeesPerGas();
    maxFeePerGas = fees.maxFeePerGas;
    maxPriorityFeePerGas = fees.maxPriorityFeePerGas;
  } catch {
    logger.warn('vrf_estimateFeesPerGas_failed', {
      reqHash,
      error: (err: unknown) => (err instanceof Error ? err.message : String(err)),
      action: 'vrf_estimateFeesPerGas_failed',
      hint: 'Using chain default fees.',
    });
    maxPriorityFeePerGas = parseGwei('20');
    maxFeePerGas = maxPriorityFeePerGas;
  }

  // Submit the transaction.
  try {
    if (!state.deps.walletClient.account) {
      logger.error('vrf_no_wallet_account', {
        action: 'vrf_no_wallet_account',
      });
      return;
    }
    const writeArgs = {
      account: state.deps.walletClient.account,
      address: state.deps.coordinatorAddress,
      abi: [FULFILL_RANDOM_SEED_ABI],
      // `as const`: viem resolves the overload from this literal; extracted
      // into the const it would widen to string and fail the parameter type.
      functionName: 'fulfillRandomSeed' as const,
      // `as const` (both here and on functionName): viem resolves the
      // overload from the literal tuple; extracted into a plain const the
      // elements widen to a union array and fail the parameter type.
      args: [proofToContractArgs(proof), reqHash] as const,
      gas: gasLimit,
      maxFeePerGas,
      maxPriorityFeePerGas,
      chain: null,
    };
    // The keeper shares the operator EOA: when the queue is injected the nonce
    // comes from it instead of viem's nonceManager. The key deliberately does
    // not start with 'createDuel:', so the hourly volume cap never gates a
    // fulfill (ADR-0033 settle ladder bounds dropped fulfillments).
    const queue = state.deps.nonceQueue;
    const hash = queue
      ? await queue.enqueue(`vrfFulfill:${reqHash}`, (nonce: number) =>
          state.deps.walletClient.writeContract({ ...writeArgs, nonce }),
        )
      : await state.deps.walletClient.writeContract(writeArgs);
    logger.info('vrf_fulfill_submitted', {
      reqHash,
      txHash: hash,
      gasLimit: gasLimit.toString(),
      action: 'vrf_fulfill_submitted',
    });

    const receipt = await state.deps.publicClient.waitForTransactionReceipt({
      hash,
      timeout: 120_000,
    });
    const elapsed = Date.now() - eventTimestamp;
    if (receipt.status === 'success') {
      // Only a confirmed submit retires the request; reverts stay retryable
      // (AlreadyFulfilled makes a retry safe).
      state.seen.add(reqHash);
      logger.info('vrf_fulfill_confirmed', {
        reqHash,
        txHash: hash,
        elapsedMs: elapsed,
        action: 'vrf_fulfill_confirmed',
      });
      if (elapsed > E2E_SLA_MS) {
        logger.warn('vrf_sla_missed', {
          reqHash,
          elapsedMs: elapsed,
          slaMs: E2E_SLA_MS,
          action: 'vrf_sla_missed',
        });
      }
    } else {
      logger.error('vrf_fulfill_reverted', {
        reqHash,
        txHash: hash,
        elapsedMs: elapsed,
        action: 'vrf_fulfill_reverted',
      });
    }
  } catch (err) {
    logger.error('vrf_fulfill_failed', {
      reqHash,
      error: err instanceof Error ? err.message : String(err),
      action: 'vrf_fulfill_failed',
    });
  }
}

/**
 * Start the VRF oracle keeper.
 *
 * Inert when deps.oracleKey is empty or coordinatorAddress is zero — logs
 * one line at startup and returns a no-op stop function (same pattern as
 * `vrf-auto-fulfill.ts`).
 *
 * @returns start/stop plus a __testFulfill seam for tests.
 */
export function createVrfOracleService(deps: VrfOracleDeps): {
  start: () => Promise<void>;
  stop: () => void;
  /** Exposed for testing — bypasses the event watcher and triggers fulfill directly. */
  __testFulfill: (reqHash: `0x${string}`, ts: number) => Promise<void>;
} {
  const state: FulfillState = { seen: new Set(), deps };

  if (
    !deps.oracleKey ||
    deps.oracleKey.length < 2 ||
    !deps.coordinatorAddress ||
    deps.coordinatorAddress === '0x0000000000000000000000000000000000000000'
  ) {
    logger.info('vrf_oracle_disabled', {
      action: 'vrf_oracle_disabled',
      reason: 'VRF_ORACLE_KEY or VRF_COORDINATOR_ADDRESS not set — service inert',
    });
    return {
      start: () => Promise.resolve(),
      stop: () => {},
      __testFulfill: () => Promise.resolve(),
    };
  }

  let unwatch: (() => void) | null = null;
  let isPolling = false;
  let pollingTimer: ReturnType<typeof setTimeout> | null = null;

  const onLogs = async (logs: Log[]): Promise<void> => {
    for (const log of logs) {
      // Declared before the try so the exception log can correlate the failure
      // to the on-chain request it was handling.
      let reqHash: `0x${string}` | undefined;
      try {
        const eventData = log as {
          eventName?: string;
          args?: Record<string, unknown>;
          blockTimestamp?: number;
        };
        if (eventData.eventName !== 'RandomSeedRequested') continue;
        const args = eventData.args as Record<string, unknown> | undefined;
        reqHash = args?.reqHash as `0x${string}` | undefined;
        if (!reqHash) continue;

        const blockTs = (log as { blockTimestamp?: number }).blockTimestamp;
        const ts = blockTs ? Number(blockTs) * 1000 : Date.now();
        await fulfill(state, reqHash, ts);
      } catch (err) {
        // Never propagate — a handler exception must not crash the worker.
        logger.error('vrf_handler_exception', {
          reqHash,
          error: err instanceof Error ? err.message : String(err),
          action: 'vrf_handler_exception',
        });
      }
    }
  };

  // ── Start / Stop ───────────────────────────────────────────────────

  async function start(): Promise<void> {
    logger.info('vrf_oracle_starting', {
      action: 'vrf_oracle_starting',
      coordinator: deps.coordinatorAddress,
    });

    if (deps.wsPublicClient) {
      try {
        unwatch = deps.wsPublicClient.watchContractEvent({
          address: deps.coordinatorAddress,
          abi: vrfCoordinatorAbi,
          eventName: 'RandomSeedRequested',
          onLogs,
          onError: (err) => {
            logger.error('vrf_oracle_watch_error', {
              error: err instanceof Error ? err.message : String(err),
              action: 'vrf_oracle_watch_error',
            });
            if (!isPolling) switchToPolling();
          },
        });
        if (unwatch != null) {
          logger.info('vrf_oracle_ws_subscribed', {
            action: 'vrf_oracle_ws_subscribed',
          });
          return;
        }
      } catch (err) {
        logger.warn('vrf_oracle_ws_subscribe_failed', {
          error: err instanceof Error ? err.message : String(err),
          action: 'vrf_oracle_ws_subscribe_failed',
          hint: 'Falling back to HTTP polling.',
        });
      }
    }

    // Fallback to HTTP polling.
    switchToPolling();
  }

  function stop(): void {
    if (unwatch) {
      unwatch();
      unwatch = null;
    }
    isPolling = false;
    if (pollingTimer) {
      clearTimeout(pollingTimer);
      pollingTimer = null;
    }
    logger.info('vrf_oracle_stopped', { action: 'vrf_oracle_stopped' });
  }

  // ── HTTP polling fallback ──────────────────────────────────────────

  function switchToPolling(): void {
    if (pollingTimer || isPolling) return;
    isPolling = true;
    logger.info('vrf_oracle_polling_started', {
      action: 'vrf_oracle_polling_started',
    });

    const tick = async (): Promise<void> => {
      try {
        const latestBlock = await deps.publicClient.getBlockNumber();
        // Poll last 100 blocks to avoid gaps on reorgs.
        const fromBlock = latestBlock > 100n ? latestBlock - 100n : 0n;
        const logs = await deps.publicClient.getContractEvents({
          address: deps.coordinatorAddress,
          abi: vrfCoordinatorAbi,
          eventName: 'RandomSeedRequested',
          fromBlock,
          toBlock: latestBlock,
        });
        await onLogs(logs);
      } catch (err) {
        logger.error('vrf_oracle_polling_error', {
          error: err instanceof Error ? err.message : String(err),
          action: 'vrf_oracle_polling_error',
        });
      } finally {
        if (isPolling) {
          pollingTimer = setTimeout(() => void tick(), 3_000);
          pollingTimer.unref?.();
        }
      }
    };

    pollingTimer = setTimeout(() => void tick(), 3_000);
    pollingTimer.unref?.();
  }

  return {
    start,
    stop,
    __testFulfill: (reqHash: `0x${string}`, ts: number): Promise<void> =>
      fulfill(state, reqHash, ts),
  };
}
