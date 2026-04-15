/**
 * Bot recovery duel scanner.
 *
 * Walks backward from `duelCounter` on-chain looking for a bot-participant
 * duel stuck in `ACTIVE`. Each RPC read is bounded by `RPC_CALL_TIMEOUT_MS`,
 * the whole scan by `SCAN_GLOBAL_TIMEOUT_MS`. Tuple-shape guards (no unsafe
 * `as string` casts) catch ABI drift at runtime instead of crashing.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/src/types/duel.js';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import {
  isTimeoutError,
  RPC_CALL_TIMEOUT_MS,
  SCAN_GLOBAL_TIMEOUT_MS,
  withTimeout,
} from './bot-recovery-timeout.js';

/** How many recent duels to inspect per scan pass. */
export const SCAN_WINDOW_SIZE = 20;

/** Result of a successful scan — the stuck duel's id and creation block. */
export interface ScanResult {
  readonly duelId: bigint;
  readonly createdBlock: bigint;
}

export interface ScanDeps {
  readonly publicClient: PublicClient;
  readonly config: Config;
}

/** Signals back to the caller whether the scan made progress or should penalize. */
export interface ScanOutcome {
  readonly result: ScanResult | null;
  readonly scannedSuccessfully: number;
  readonly nonTimeoutErrors: number;
}

/** Scan recent duels to find the bot's stuck ACTIVE duel. Respects the global timeout. */
export async function scanForStuckDuel(
  botAddress: `0x${string}`,
  deps: ScanDeps,
): Promise<ScanOutcome | null> {
  try {
    return await withTimeout(
      scanForStuckDuelInner(botAddress, deps),
      SCAN_GLOBAL_TIMEOUT_MS,
      'scanForStuckDuel global',
    );
  } catch (err) {
    if (isTimeoutError(err)) {
      logger.warn('bot:recovery:scan_global_timeout', { botAddress });
      return null; // Transient network — not a recovery failure
    }
    throw err;
  }
}

async function scanForStuckDuelInner(
  botAddress: `0x${string}`,
  deps: ScanDeps,
): Promise<ScanOutcome> {
  const duelCounter = (await deps.publicClient.readContract({
    address: deps.config.vaultAddress,
    abi: vaultAbi,
    functionName: 'duelCounter',
  })) as bigint;

  if (duelCounter === 0n) {
    logger.warn('bot:recovery:no_duels', { botAddress });
    // A zero counter is a real observed state — treat as non-transient.
    return { result: null, scannedSuccessfully: 0, nonTimeoutErrors: 1 };
  }

  const scanCount = duelCounter < BigInt(SCAN_WINDOW_SIZE) ? Number(duelCounter) : SCAN_WINDOW_SIZE;
  const startId = duelCounter;

  let scannedSuccessfully = 0;
  let nonTimeoutErrors = 0;

  for (let i = 0; i < scanCount; i++) {
    const duelId = startId - BigInt(i);
    if (duelId <= 0n) break;

    try {
      const onChainDuel = await withTimeout(
        deps.publicClient.readContract({
          address: deps.config.vaultAddress,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelId],
        }),
        RPC_CALL_TIMEOUT_MS,
        `readContract duel ${duelId}`,
      );

      scannedSuccessfully++;
      const stuck = matchStuckDuel(onChainDuel, botAddress, duelId);
      if (stuck !== null) return { result: stuck, scannedSuccessfully, nonTimeoutErrors };
    } catch (err) {
      if (isTimeoutError(err)) {
        logger.warn('bot:recovery:rpc_timeout', { duelId: duelId.toString(), error: err.message });
        continue; // Transient — do not penalize
      }
      nonTimeoutErrors++;
      logger.error('bot:recovery:scan_error', {
        duelId: duelId.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  logger.warn('bot:recovery:no_active_duel_found', {
    botAddress,
    scanned: scanCount,
    successfully: scannedSuccessfully,
    nonTimeoutErrors,
  });
  return { result: null, scannedSuccessfully, nonTimeoutErrors };
}

/**
 * Inspect a decoded on-chain duel tuple. Returns `null` when it is not the
 * bot's stuck duel. Throws on ABI drift (unexpected tuple shape) so the
 * scan loop counts the failure as a real, non-transient error.
 */
function matchStuckDuel(
  onChainDuel: unknown,
  botAddress: `0x${string}`,
  duelId: bigint,
): ScanResult | null {
  const tuple = onChainDuel as readonly unknown[];
  const p1 = tuple[DUEL_FIELD.PLAYER1];
  const p2 = tuple[DUEL_FIELD.PLAYER2];
  if (typeof p1 !== 'string' || typeof p2 !== 'string') {
    throw new Error(
      `ABI drift: duel ${duelId} tuple has non-string players (got ${typeof p1}/${typeof p2})`,
    );
  }
  if (p1.toLowerCase() !== botAddress && p2.toLowerCase() !== botAddress) return null;
  if (Number(tuple[DUEL_FIELD.STATUS]) !== ON_CHAIN_STATUS.ACTIVE) return null;

  const createdBlock = tuple[DUEL_FIELD.CREATED_BLOCK];
  if (typeof createdBlock !== 'bigint') {
    throw new Error(
      `ABI drift: duel ${duelId} createdBlock is ${typeof createdBlock}, expected bigint`,
    );
  }

  logger.warn('bot:recovery:stuck_duel_found', {
    botAddress,
    duelId: duelId.toString(),
    createdBlock: createdBlock.toString(),
  });
  return { duelId, createdBlock };
}
