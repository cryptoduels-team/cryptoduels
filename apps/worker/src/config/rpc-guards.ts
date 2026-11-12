/**
 * RPC guard wiring — extracted from bootstrap.ts to keep the bootstrap
 * file under the 400 LoC gate (F3-G7).
 *
 * Exports `startRpcGuards` that performs the same fail-fast chain
 * verification, VRF alignment watch, chain-id drift watch, block-number
 * fetch, and logging that the bootstrap used to do inline.
 *
 * Uses a bare `pause(reason)` function rather than a `PauseController`
 * instance so the caller doesn't need pauseController declared before
 * the RPC block (in the original, pauseController was captured by closure
 * and only accessed at drift time, long after it was initialized).
 */

import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import { verifyAndWatchVrfCoordinatorAlignment } from '../duels/vrf-coordinator-guard.js';
import { logger } from '../logger.js';
import { startChainIdWatch, verifyChainId } from '../operator/clients.js';
import { assertSettleLadderReachable } from './vault-timeout-alignment.js';

export interface RpcGuardsDeps {
  config: Pick<Config, 'chainId' | 'vaultAddress' | 'testnetVrfAddress' | 'vrfAddress'>;
  clients: {
    /** viem PublicClient — only getChainId, getBlockNumber, and getBlock are used. */
    publicClient: {
      getChainId(): Promise<number>;
      getBlockNumber(): Promise<bigint>;
      getBlock(): Promise<unknown>;
      readContract(...args: unknown[]): Promise<unknown>;
    };
  };
  /** Pause the operator / matchmaking for a given reason. */
  pause: (reason: string) => void;
}

/**
 * Start all RPC guards: fail-fast chain verification, VRF alignment watch,
 * chain-id drift watch, and block-number fetch.
 *
 * Returns `{ blockNumber, stopAll }` — `stopAll` shuts down both the VRF
 * alignment watch and the chain-id drift watch in one call.
 *
 * Throws on connection failure — bootstrap catches and calls process.exit(1).
 */
export interface RpcGuardResult {
  /** Latest block number seen at the end of wiring. */
  blockNumber: bigint;
  /** Idempotent stop function for all guards started by this call. */
  stopAll: () => void;
}

/**
 * Stop all RPC guards. Idempotent — safe to call when nothing was started.
 */
function stopRpcGuards(
  chainWatch: { stop(): void } | undefined,
  stopVrfAlignmentWatch: (() => void) | undefined,
): void {
  chainWatch?.stop();
  stopVrfAlignmentWatch?.();
}

/**
 * Start all RPC guards: fail-fast chain verification, VRF alignment watch,
 * chain-id drift watch, and block-number fetch.
 *
 * Returns `{ blockNumber, stopAll }` — `stopAll` shuts down both the VRF
 * alignment watch and the chain-id drift watch in one call.
 *
 * Throws on connection failure — bootstrap catches and calls process.exit(1).
 */
export async function startRpcGuards(deps: RpcGuardsDeps): Promise<RpcGuardResult> {
  const CHAIN_WATCH_INTERVAL_MS = 60_000;
  let chainWatch: { stop(): void } | undefined;
  let stopVrfAlignmentWatch: (() => void) | undefined;

  try {
    // Fail-fast: the RPC must serve the configured chain before the operator
    // signs anything (misconfig otherwise surfaces at the first transaction).
    const pc = deps.clients.publicClient as {
      getChainId(): Promise<number>;
      readContract(...args: unknown[]): Promise<unknown>;
    };
    await verifyChainId(pc, deps.config.chainId);

    // Fail-fast (ADR-0033): the permissionless fallback must be able to settle a
    // chance duel before expiration opens. Booting into the inverted timings looks
    // healthy while every instant game silently refunds.
    await assertSettleLadderReachable({
      publicClient: pc as PublicClient,
      vaultAddress: deps.config.vaultAddress as `0x${string}`,
    });

    // Fail-fast + hot drift watch: coordinator must match the vault's
    // (mismatch hung every instant duel — live Saigon incident 2026-10-10).
    // The effective coordinator: the QA override when set, the official one on mainnet.
    const effectiveCoordinator = deps.config.testnetVrfAddress || deps.config.vrfAddress;

    stopVrfAlignmentWatch = await verifyAndWatchVrfCoordinatorAlignment({
      publicClient: pc as PublicClient,
      vaultAddress: deps.config.vaultAddress,
      expectedCoordinator: effectiveCoordinator,
      onDrift: (_onChain) => deps.pause('VRF_COORDINATOR_MISMATCH'),
    });

    // Drift watch: on mismatch the operator pauses (manual resume only).
    chainWatch = startChainIdWatch(
      deps.clients.publicClient as { getChainId(): Promise<number> },
      deps.config.chainId,
      {
        intervalMs: CHAIN_WATCH_INTERVAL_MS,
        onDrift: (actual) => {
          logger.error('rpc:chain_drift', { expected: deps.config.chainId, actual });
          deps.pause('RPC_CHAIN_MISMATCH');
        },
      },
    );

    const blockNumber = (await deps.clients.publicClient.getBlockNumber()) as bigint;
    logger.info('rpc:connected', { blockNumber: blockNumber.toString() });

    return { blockNumber, stopAll: () => stopRpcGuards(chainWatch, stopVrfAlignmentWatch) };
  } catch (err) {
    // Stop whatever exists before the process goes down: a live interval would
    // keep firing against a process about to exit(1), leaking one more pair per
    // supervised restart. stopRpcGuards is a no-op when nothing was started, so
    // this covers every failure point in the try block, not only getBlockNumber.
    stopRpcGuards(chainWatch, stopVrfAlignmentWatch);
    throw err;
  }
}
