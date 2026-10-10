/**
 * VRF fulfill observability + typed failure — extracted from creator.ts to
 * keep the fulfill flow under the 400-line cap and give the failure/observability
 * contract its own address (review finding: fail-path deserves its own file).
 */

import type { TransactionReceipt } from 'viem';
import { parseAbi, parseEventLogs } from 'viem';
import { logger } from '../logger.js';

/**
 * Thrown when fulfillPending reverted on EVERY bounded attempt — a known,
 * reproducible failure (e.g. OnlyOwner after a coordinator cutover). Surfaces
 * through the saga receipt-success path so the duel is compensated instead of
 * hanging silently until the reaper. Unknown outcomes (lost receipt) stay
 * fail-open and never throw.
 */
export class VrfFulfillRevertedError extends Error {
  constructor(
    readonly createDuelTxHash: string,
    readonly attempts: number,
  ) {
    super(
      `VRF fulfillPending reverted after ${attempts} attempts (createDuel tx ${createDuelTxHash})`,
    );
    this.name = 'VrfFulfillRevertedError';
  }
}

/** Coordinator event ABI fragment — must match TestnetVRFCoordinator.RefundStuck. */
const REFUND_STUCK_ABI = parseAbi([
  'event RefundStuck(bytes32 indexed reqHash, address indexed refundAddr, uint256 fee)',
]);

/** Coordinator event ABI fragment — RandomnessFailed from VRFCoordinatorV2.x / TestnetVRFCoordinator. */
const RANDOMNESS_FAILED_ABI = parseAbi([
  'event RandomnessFailed(bytes32 indexed reqHash, address indexed consumer)',
]);

/**
 * Scan the fulfill receipt for RandomnessFailed events. When present, the
 * coordinator could not fulfill this request — downstream duels may be stuck.
 * Logs at error level so ops can alert.
 */
export function warnOnRandomnessFailed(
  fulfillHash: `0x${string}`,
  receipt: TransactionReceipt,
): void {
  try {
    const failed = parseEventLogs({ abi: RANDOMNESS_FAILED_ABI, logs: receipt.logs });
    for (const event of failed) {
      logger.error('vrf:fulfill_randomness_failed', {
        action: 'vrf_fulfill',
        txHash: fulfillHash,
        reqHash: event.args.reqHash,
        consumer: event.args.consumer,
      });
    }
  } catch (decodeErr) {
    // Best-effort observability — decode failures never affect the fulfill flow.
    logger.warn('vrf:fulfill_randomness_decode_failed', {
      action: 'vrf_fulfill',
      txHash: fulfillHash,
      error: decodeErr instanceof Error ? decodeErr.message : String(decodeErr),
    });
  }
}

/**
 * Surface held fee dust decoded from the fulfill receipt (finding
 * R3-stuck-refund-accumulation). Decode failures are log-only and never
 * affect the fulfillment flow.
 */
export function warnOnStuckRefunds(fulfillHash: `0x${string}`, receipt: TransactionReceipt): void {
  try {
    const stuck = parseEventLogs({ abi: REFUND_STUCK_ABI, logs: receipt.logs });
    for (const event of stuck) {
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.warn('vrf:fulfill_refund_stuck', {
        action: 'vrf_fulfill',
        txHash: fulfillHash,
        reqHash: event.args.reqHash,
        refundAddr: event.args.refundAddr,
        fee: event.args.fee.toString(),
        hint: 'Fee held by the coordinator — recover via sweepStuckRefunds (owner).',
      });
    }
  } catch (decodeErr) {
    // Best-effort observability — but a decode failure must leave a signal:
    // if RefundStuck events are present and undecodable, nobody sees the dust.
    logger.warn('vrf:fulfill_refund_decode_failed', {
      action: 'vrf_fulfill',
      txHash: fulfillHash,
      error: decodeErr instanceof Error ? decodeErr.message : String(decodeErr),
    });
  }
}
