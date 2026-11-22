/**
 * Settlement consensus message schemas — permissionless skill-duel settlement
 * (odd/tasks/permissionless-settlement.md, T2).
 *
 * This is the protocol contract for the settle messages; the worker's inbound
 * gate composes the full message variants (type + correlationId + payload) in
 * `apps/worker/src/ws/schemas.ts` from the payload schemas here — the same
 * pattern as `SiweAuthPayloadSchema`. Outbound, the worker sends
 * `SettleConsensusSchema`-shaped messages (fire-and-forget broadcast to both
 * players; the terminal on-chain truth still arrives via the existing
 * `duel:resolved` / `duel:force_cancelled` messages).
 *
 * Wire conventions (message-protocol-design skill):
 * - BigInt as DECIMAL STRING at the boundary (`duelId` is uint256) — never a
 *   JS number, never hex.
 * - The winner is a SERVER-resolved slot ('p1' | 'p2') — clients report a
 *   RELATIVE outcome (`won` / `lost` / `dispute`); the server maps it to a
 *   slot from the authenticated session. Clients never send a winner identity.
 */

import { z } from 'zod';
import { BigIntDecimal } from './ws-messages.js';

/**
 * Relative outcome of a skill duel, as reported by one player.
 * `won`/`lost` are relative to the reporter; `dispute` is a void request
 * (ChainEsport dispute machine: immediate void + full refund, no fee).
 */
export const SETTLE_OUTCOME = z.enum(['won', 'lost', 'dispute']);
export type SettleOutcome = z.infer<typeof SETTLE_OUTCOME>;

/**
 * 32-byte replay hash — the commit-reveal evidence the on-chain
 * `settleSkillDuel` / `resolveSkillDuel` requires (non-zero, `bytes32`).
 * Optional on the wire: the proposer may omit it and the confirmer supplies
 * it at agreement. If neither carries one, the worker drops the on-chain
 * submission (the contract would revert with `InvalidReplayHash`).
 */
export const REPLAY_HASH = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'replayHash must be a 32-byte 0x-prefixed hex string')
  // The contract reverts with InvalidReplayHash on the zero hash — rejecting
  // it at the boundary stops a first report from locking a value that
  // guarantees the on-chain submission (and the nonce/simulate work it
  // consumes) can never succeed.
  .refine((v) => v !== `0x${'0'.repeat(64)}`, 'replayHash must not be the zero hash');
export type ReplayHash = z.infer<typeof REPLAY_HASH>;

// ── Inbound payloads (Client → Server) ─────────────────────────────────────

/** Payload of the inbound `settle:report` message. */
export const SettleReportPayloadSchema = z.object({
  /** Decimal string representation of the on-chain uint256 duelId. */
  duelId: BigIntDecimal,
  outcome: SETTLE_OUTCOME,
  replayHash: REPLAY_HASH.optional(),
});
export type SettleReportPayload = z.infer<typeof SettleReportPayloadSchema>;

/** Payload of the inbound `settle:reset` message (EWIO consensus reset). */
export const SettleResetPayloadSchema = z.object({
  duelId: BigIntDecimal,
});
export type SettleResetPayload = z.infer<typeof SettleResetPayloadSchema>;

// ── Outbound (Server → Client) ─────────────────────────────────────────────

/**
 * Consensus states broadcast to both players.
 * - `proposed` — one player locked the proposal (first tap); the other can
 *   confirm/refute/dispute.
 * - `agreed` — both players confirmed the same winner; the worker submits the
 *   on-chain settlement (the authoritative result is the `duel:resolved`
 *   event).
 * - `disagreed` — winner mismatch or dispute: the duel is voided (worker state
 *   CANCELLED; the on-chain refund rides the existing cancelDuel/expire
 *   ladder — full refund, no fee).
 * - `reset` — a stale proposal was cleared; either player may re-report.
 */
export const SETTLE_CONSENSUS_STATE = z.enum(['proposed', 'agreed', 'disagreed', 'reset']);
export type SettleConsensusState = z.infer<typeof SETTLE_CONSENSUS_STATE>;

/** Server slot of a duel player (mirrors the Pong slot convention). */
export const SETTLE_SLOT = z.enum(['p1', 'p2']);
export type SettleSlot = z.infer<typeof SETTLE_SLOT>;

/**
 * Outbound `settle:consensus` message — no correlationId by design
 * (fire-and-forget broadcast, same pattern as `duel:choice_made`).
 */
export const SettleConsensusSchema = z.object({
  type: z.literal('settle:consensus'),
  payload: z.object({
    /** Decimal string representation of bigint for JSON-safe wire format. */
    duelId: BigIntDecimal,
    state: SETTLE_CONSENSUS_STATE,
    /** Slot of the player that locked the proposal (all states but `reset`). */
    proposedBy: SETTLE_SLOT.optional(),
    /** Server-resolved winner slot (`proposed`/`agreed`/`disagreed`-from-proposal). */
    winner: SETTLE_SLOT.optional(),
  }),
});
export type SettleConsensusMessage = z.infer<typeof SettleConsensusSchema>;
