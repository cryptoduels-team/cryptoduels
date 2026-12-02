/**
 * Receipt-anchored block numbers for Saigon E2E windows (KG-5).
 *
 * A balance-window anchor read from `getBlockNumber()` is LAGGED on a
 * load-balanced RPC: the node answering the anchor call can be behind the
 * node that served the deposit receipt, so an anchor taken a block "before"
 * the write may actually point AFTER it (or vice versa). The JD r1 fix of the
 * KG-followups cycle moved the spec-04 anchor to `max(deposit receipts)`
 * precisely because of this (+19M delta accepted a receipt-less anchor).
 * KG-5 makes the pattern a rule: any window that must include a write's
 * effects anchors on THAT WRITE'S RECEIPT block — deterministic, node-local
 * node-local — never on `latest`.
 *
 * The invariant snapshot helpers keep their propagation wait (they read the
 * whole vault state, not a per-write window), and hardhat siblings use a
 * single node, so only the receipt-anchor helper lives here.
 */

import type { Address, TransactionReceipt } from 'viem';
import { parseEventLogs } from 'viem';
import { saigonPublicClient } from './chain-helpers.saigon';
import { vaultDuelAbi } from './chain-abis';

/**
 * Receipt-block anchor for a write: the block that mined it. Passing this as
 * a window start means the read at that block ALREADY includes the write —
 * so "delta before vs after" windows should read `before` at the block
 * BEFORE this one (`anchor - 1n`) and `after` at the write's later event.
 */
export async function receiptAnchor(txHash: `0x${string}`): Promise<bigint> {
  const receipt = await saigonPublicClient.waitForTransactionReceipt({ hash: txHash });
  return receipt.blockNumber;
}

/** `max()` over receipt anchors — the safe start for multi-write windows. */
export async function receiptAnchorMax(txHashes: readonly `0x${string}`[]): Promise<bigint> {
  const blocks = await Promise.all(txHashes.map((h) => receiptAnchor(h)));
  return blocks.reduce((a, b) => (b > a ? b : a));
}

/**
 * DuelCreated read straight off the creator's own receipt — the canonical
 * duel-id + block pair for any fixture that drives the UI commit path.
 */
export function duelIdFromReceipt(
  receipt: TransactionReceipt,
  p1: Address,
  p2: Address,
): { duelId: bigint; createdBlock: bigint } {
  const created = parseEventLogs({ abi: vaultDuelAbi, eventName: 'DuelCreated', logs: receipt.logs }).find(
    (e) =>
      e.address.toLowerCase() === p1.toLowerCase() ||
      e.args.player1?.toLowerCase() === p1.toLowerCase(),
  );
  if (!created?.args.duelId || created.blockNumber === null) {
    throw new Error(`duelIdFromReceipt: no DuelCreated for ${p1}×${p2} in receipt ${receipt.transactionHash}`);
  }
  return { duelId: created.args.duelId, createdBlock: created.blockNumber };
}
