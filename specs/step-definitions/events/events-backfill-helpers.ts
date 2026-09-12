/**
 * Shared helpers for backfill step definitions — mock client access,
 * event listener access, and mock log construction.
 *
 * Extracted to avoid duplication across events-backfill.ts and
 * events-backfill-rpc-errors.ts.
 */

import type { MockLogEntry } from '../../../apps/worker/src/testing/mock-public-client.js';
import { VAULT_ADDRESS } from '../../../apps/worker/tests/bdd-helpers.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ───────────────────────────────────────────────────────────

export function _getMockClient(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  if (!worker.mockPublicClient) throw new Error('MockPublicClient not available');
  return worker.mockPublicClient;
}

export function _getEventListener(world: BDDWorld) {
  const worker = world.state.worker;
  if (!worker) throw new Error('BDD worker not booted');
  if (!worker.eventListener) throw new Error('EventListener not available');
  return worker.eventListener;
}

export function _makeLog(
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
