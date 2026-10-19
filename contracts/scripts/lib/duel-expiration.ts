/**
 * Pure logic for ADR-0021 — duel expiration with permissionless refunds.
 *
 * No side-effects: no dotenv, no clients, no process.env. Designed to be
 * unit-tested and consumed by the operational CLI (scripts/expire-duel.ts).
 *
 * Contract reference:
 *   expireDuel(uint256 duelId) — permissionless; emits DuelExpired(duelId).
 *   duelExpirationBlocks = 300 (default, 10 min @ 2 s); 0 = disabled → reverts
 *     DuelExpirationNotSeeded. Floor = 900 blocks (~30 min).
 *
 * Status enum: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3, EXPIRED=4.
 * Eligibility: status == ACTIVE && window > 0 && currentBlock >= deadline.
 * Boundary is INCLUSIVE (currentBlock === deadline counts).
 */

import { formatUnits } from 'viem';

/* ------------------------------------------------------------------ */
/*  Duel read result — discriminated union                            */
/* ------------------------------------------------------------------ */

/**
 * Possible outcomes of reading a duel from the contract.
 *
 * Distinguishes RPC failures from a duel slot that was never
 * created. This avoids the false-negative where an unreadable
 * chain state looks like a clean state.
 */
export type DuelRead =
  | { kind: 'ok'; duel: { status: number; amount: bigint; player1: string } }
  | { kind: 'missing' }
  | { kind: 'error'; reason: string };

/* ------------------------------------------------------------------ */
/*  Status                                                            */
/* ------------------------------------------------------------------ */

/** Duplicated from the contract so the lib stays self-contained. */
export const DUEL_STATUS = {
  NONE: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
  EXPIRED: 4,
} as const;

/** Map a numeric status to its human name. */
const STATUS_NAMES: Readonly<string[]> = ['NONE', 'ACTIVE', 'RESOLVED', 'CANCELLED', 'EXPIRED'];

export function duelStatusName(status: number): string {
  return STATUS_NAMES[status] ?? `UNKNOWN(${status})`;
}

/* ------------------------------------------------------------------ */
/*  Deadline math                                                     */
/* ------------------------------------------------------------------ */

/**
 * Compute the block-number at which the duel becomes eligible.
 *
 * `currentBlock >= createdBlock + windowBlocks` → eligible (inclusive).
 */
export function expirationDeadline(createdBlock: bigint, windowBlocks: bigint): bigint {
  return createdBlock + windowBlocks;
}

/* ------------------------------------------------------------------ */
/*  Eligibility check                                                 */
/* ------------------------------------------------------------------ */

/**
 * Determine whether a duel is eligible for expiration.
 *
 * Returns a structured object so the caller can produce the right UX message
 * (and the test suite can assert each reason independently).
 */
export function isExpirationEligible({
  status,
  createdBlock,
  windowBlocks,
  currentBlock,
}: {
  status: number;
  createdBlock: bigint;
  windowBlocks: bigint;
  currentBlock: bigint;
}): { eligible: boolean; reason: string } {
  if (status !== DUEL_STATUS.ACTIVE) {
    return {
      eligible: false,
      reason: `Duel is ${duelStatusName(status)}, not ACTIVE — cannot expire`,
    };
  }

  if (windowBlocks === 0n) {
    return {
      eligible: false,
      reason: 'Expiration window is 0 (DISABLED) — feature not seeded, expireDuel() reverts',
    };
  }

  // Defence in depth: `createdBlock === 0` means the caller never read the
  // struct (block 0 predates the contract, so no real duel was created there).
  // Without this, a placeholder 0n makes the deadline equal to the window and
  // the guard passes on every live chain — the exact CRITICAL false positive
  // the native review found in modeExecute. Never treat unread data as
  // eligible.
  if (createdBlock === 0n) {
    return {
      eligible: false,
      reason:
        'Created block is 0 — the duel struct was not read; refusing to treat unread data as eligible',
    };
  }

  const deadline = expirationDeadline(createdBlock, windowBlocks);

  if (currentBlock < deadline) {
    const remaining = deadline - currentBlock;
    return {
      eligible: false,
      reason: `Deadline not reached — ${remaining} block${remaining === 1n ? '' : 's'} remaining (currentBlock < createdBlock + windowBlocks)`,
    };
  }

  return { eligible: true, reason: 'Eligible for expiration' };
}

/* ------------------------------------------------------------------ */
/*  Output formatting (pure)                                          */
/* ------------------------------------------------------------------ */

/** Truncate an address for display (5…9 chars). */
export function truncAddr(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** Format a single duel line for the `--scan` output. */
export function formatDuelReportLine({
  id,
  status,
  player1,
  player2,
  amount,
  createdBlock,
  windowBlocks,
  currentBlock,
}: {
  id: number;
  status: number;
  player1: string;
  player2: string;
  amount: bigint;
  createdBlock: bigint;
  windowBlocks: bigint;
  currentBlock: bigint;
}): string {
  const deadline = expirationDeadline(createdBlock, windowBlocks);
  const eligibility = isExpirationEligible({ status, createdBlock, windowBlocks, currentBlock });
  const eligibleFlag = eligibility.eligible ? '✓ ELIGIBLE' : '—';

  const p1Short = truncAddr(player1);
  const p2Short = truncAddr(player2);
  const amtStr = `${formatUnits(amount, 6)} USDC`;

  if (status === DUEL_STATUS.NONE) {
    return `  ${String(id).padStart(5)}  NONE (empty)`;
  }

  const statusStr = duelStatusName(status);
  const _blocksSince = currentBlock - createdBlock;
  const blocksRemaining =
    status < DUEL_STATUS.EXPIRED && currentBlock < deadline ? deadline - currentBlock : 0n;
  const remainingStr = blocksRemaining > 0n ? `${blocksRemaining} blocks` : '0 (past deadline)';

  return (
    `  ${String(id).padStart(5)}  ${statusStr.padEnd(8)} | ${p1Short}×${p2Short} | ` +
    `${amtStr.padEnd(12)} | blk ${createdBlock.toString().padStart(8)} → ` +
    `dl ${deadline.toString().padStart(8)} | ${remainingStr.padEnd(15)} | ${eligibleFlag}`
  );
}

/* ------------------------------------------------------------------ */
/*  Slot classification                                                 */
/* ------------------------------------------------------------------ */

/**
 * Classify a raw duel struct returned by `duels(id)`.
 *
 * The EVM zero-initialises a struct for a slot that was never
 * created. A zeroed struct therefore means "duel does not exist",
 * NOT a read error.
 *
 * Zeroed struct: status==0, amount==0, player1==0x000…000.
 * Any non-zero field means the slot is inhabited (even if the
 * status is anomalous — such anomalies must be surfaced, not
 * hidden).
 */
export function isEmptyDuelSlot(duel: {
  status: number;
  amount: bigint;
  player1: string;
}): boolean {
  return (
    duel.status === DUEL_STATUS.NONE &&
    duel.amount === 0n &&
    duel.player1 === '0x0000000000000000000000000000000000000000'
  );
}
