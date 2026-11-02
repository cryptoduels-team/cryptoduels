/**
 * Shared helpers for BDD step definitions in events/ directory.
 *
 * Consolidates duplicated helpers from events-backfill-helpers.ts,
 * reorg-steps-helpers.ts, and local definitions in events-then.ts,
 * events-when.ts, and reorg-steps-detection-fallback.ts.
 */

import type { MockLogEntry } from '../../../apps/worker/test-support/mock-public-client.js';
import { VAULT_ADDRESS } from '../../../apps/worker/tests/bdd-helpers.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Constants ───────────────────────────────────────────────────────────

export const MOCK_TX_HASH: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`;

// ── Helpers ─────────────────────────────────────────────────────────────

/** Get the MockPublicClient or throw. */
export function _getMockClient(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  if (!worker.mockPublicClient) throw new Error('MockPublicClient not available in worker');
  return worker.mockPublicClient;
}

/**
 * Get the EventListener or throw — STRICT variant.
 * Throws if the worker is missing or the eventListener is undefined.
 */
export function _getEventListener(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  if (!worker.eventListener) throw new Error('EventListener not available');
  return worker.eventListener;
}

/**
 * Get the EventListener or return undefined — PERMISSIVE variant.
 * Throws if the worker is missing; returns `undefined` when no listener
 * is attached. Only the WS→HTTP fallback path uses this.
 */
export function _tryGetEventListener(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  return worker.eventListener;
}

/**
 * Get the TestableDuelState or throw — most descriptive error.
 */
export function _getDuelState(world: BDDWorld) {
  const duelState = world.state.testCapa1?.duelState;
  if (!duelState) {
    throw new Error('testCapa1.duelState not available — BDD worker not booted with Capa 1');
  }
  return duelState;
}

/** Create a minimal mock log entry for backfill scenarios. */
export function _makeBackfillLog(
  entryBlock: bigint,
  txHash: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`,
): MockLogEntry {
  return {
    address: VAULT_ADDRESS as `0x${string}`,
    blockNumber: entryBlock,
    transactionHash: txHash,
    logIndex: 0,
    data: '0x' as `0x${string}`,
    topics: [] as unknown as `0x${string}`[],
  };
}

/** Create a minimal mock log entry for reorg scenarios (with removed flag). */
export function _makeReorgLog(blockNumber: bigint, removed = false): MockLogEntry {
  return {
    address: VAULT_ADDRESS as `0x${string}`,
    blockNumber,
    transactionHash: MOCK_TX_HASH,
    logIndex: 0,
    data: '0x' as `0x${string}`,
    topics: [] as unknown as `0x${string}`[],
    removed,
  };
}
