/**
 * Wallet state types — discriminated union for the wallet lifecycle.
 *
 * Every possible state of the wallet is represented as a variant with
 * its associated data. Components narrow via `status` field — no boolean
 * flags, no `any`, no `as` casting.
 *
 * @see .opencode/skills/error-handling-patterns/SKILL.md §Frontend
 */

import type { Hex } from 'viem';

// ── Error codes ──────────────────────────────────────────────────────

export type WalletErrorCode =
  | 'USER_REJECTED'
  | 'INSUFFICIENT_FUNDS'
  | 'NETWORK_ERROR'
  | 'APPROVAL_MISMATCH'
  | 'DEPOSIT_MISMATCH'
  | 'NO_CONNECTOR'
  | 'UNKNOWN';

// ── Discriminated union ──────────────────────────────────────────────

export type WalletState =
  | { status: 'idle' }
  | { status: 'connecting' }
  | { status: 'connected'; address: `0x${string}`; balance: bigint }
  | { status: 'approving'; amount: bigint }
  | { status: 'approve_confirmed'; amount: bigint; txHash: Hex }
  | { status: 'depositing'; amount: bigint; txHash?: Hex }
  | { status: 'deposited'; txHash: Hex }
  | { status: 'error'; code: WalletErrorCode; message: string }
  | { status: 'success'; txHash: Hex };

// ── Helpers ──────────────────────────────────────────────────────────

export type WalletStatus = WalletState['status'];

/**
 * Exhaustive switch helper — forces handling of every status.
 *
 * @example
 * switch (state.status) {
 *   case 'idle': return <IdleView />;
 *   case 'connected': return <ConnectedView address={state.address} />;
 *   default: return exhaustive(state);
 * }
 */
export function exhaustive(state: never): never {
  throw new Error(`Unhandled wallet status: ${JSON.stringify(state)}`);
}
