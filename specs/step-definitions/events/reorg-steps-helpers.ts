/**
 * Shared helpers for reorg step definitions — mock client access, duel state
 * access, and mock log construction.
 *
 * Extracted to avoid duplication across reorg-steps.ts and
 * reorg-steps-detection-fallback.ts.
 */

import type { MockLogEntry } from '../../../apps/worker/src/testing/mock-public-client.js';
import { VAULT_ADDRESS } from '../../../apps/worker/tests/bdd-helpers.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Constants ─────────────────────────────────────────────────────────

export const MOCK_TX_HASH: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

export function _getMockClient(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  if (!worker.mockPublicClient) throw new Error('MockPublicClient not available in worker');
  return worker.mockPublicClient;
}

export function _getDuelState(world: BDDWorld) {
  const capa1 = world.state.testCapa1;
  if (!capa1?.duelState) {
    throw new Error('testCapa1.duelState not available');
  }
  return capa1.duelState;
}

/** Create a minimal mock log entry. */
export function _makeLog(blockNumber: bigint, removed = false): MockLogEntry {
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
