/**
 * Pure consensus state machine for the skill-duel settlement consensus
 * (odd/tasks/permissionless-settlement.md, T2).
 *
 * EWIO first-tap-locks (odd/research/duel-lifecycle/ewio-settlement-ladder.md §7):
 * the first result report locks the proposal — from then on only the
 * counterparty's confirm/refute counts, and a second report from the same
 * player is rejected (`locked`). Either player choosing `dispute`, or a winner
 * mismatch, voids the consensus (ChainEsport dispute machine: disagreement ⇒
 * CANCELLED + refund, never a dubious resolution). `dispute` voids even with
 * no prior proposal — it is a void request, not a proposal.
 *
 * The winner is resolved SERVER-side from (reporter slot, outcome):
 * `won` → the reporter, `lost` → the opponent. Clients never send a winner
 * identity — the server maps outcome to slot (house rule: the server is
 * authoritative for outcomes).
 *
 * This module is pure (no Redis, no clock, no I/O) — the Redis compare-and-swap
 * persistence wraps it in `ConsensusStore` below, and the WS-facing
 * orchestration (broadcasts, void path, settlement trigger) lives in
 * `controller.ts`.
 */

import type { Redis } from 'ioredis';

// ── Types ────────────────────────────────────────────────────────────────────

/** Relative outcome reported by a player. `won`/`lost` are relative to the reporter. */
export type SettleOutcome = 'won' | 'lost' | 'dispute';

export type ConsensusSlot = 'p1' | 'p2';

export type ConsensusStatus = 'proposed' | 'agreed' | 'disagreed';

export interface ConsensusRecord {
  readonly state: ConsensusStatus;
  /** Player slot that locked the proposal (first tap). */
  readonly proposedBy: ConsensusSlot;
  /** Server-resolved winner slot (proposed or agreed). Never a dispute-void value. */
  readonly winner: ConsensusSlot;
  /** 32-byte replay hash — first non-empty one reported (the contract rejects zero). */
  readonly replayHash: string | null;
  /** Monotonic version for optimistic CAS. */
  readonly v: number;
}

export interface SettleReportInput {
  readonly reporter: ConsensusSlot;
  readonly outcome: SettleOutcome;
  readonly replayHash: string | null;
  /** Wall-clock ms — injected for determinism. */
  readonly now: number;
}

export type SettleReportAction =
  /** First report locked the proposal. */
  | { kind: 'proposed'; record: ConsensusRecord; at: number }
  /** Counterparty confirmed the proposed winner. */
  | { kind: 'agreed'; record: ConsensusRecord; at: number }
  /** Mismatch or dispute — the consensus is voided. */
  | { kind: 'disagreed'; record: ConsensusRecord; at: number }
  /** Second report from the proposing player — first-tap-locks rejects it. */
  | { kind: 'locked' }
  /** Consensus already terminal (agreed/voided) — nothing more counts. */
  | { kind: 'final' };

export type SettleResetAction =
  /** A stale proposal was cleared. */
  | { kind: 'cleared'; at: number }
  /** No proposal to clear — idempotent no-op (the broadcast still goes out). */
  | { kind: 'noop'; at: number }
  /** Consensus already terminal — reset cannot un-agree or un-void. */
  | { kind: 'final' };

// ── Winner resolution (server-authoritative) ─────────────────────────────────

const OTHER: Record<ConsensusSlot, ConsensusSlot> = { p1: 'p2', p2: 'p1' };

/** Map a relative outcome to the winner slot. `dispute` has no winner. */
export function resolveWinnerSlot(
  reporter: ConsensusSlot,
  outcome: SettleOutcome,
): ConsensusSlot | null {
  if (outcome === 'dispute') return null;
  return outcome === 'won' ? reporter : OTHER[reporter];
}

// ── Transition (pure) ────────────────────────────────────────────────────────

/**
 * Apply one result report to the current consensus (or none).
 *
 * | current        | reporter        | outcome   | result    |
 * |----------------|-----------------|-----------|-----------|
 * | —              | anyone          | won/lost  | proposed  |
 * | —              | anyone          | dispute   | disagreed |
 * | proposed       | proposedBy      | won/lost  | locked    |
 * | proposed       | proposedBy      | dispute   | disagreed |
 * | proposed       | counterparty    | won/lost  | agreed / disagreed (winner match?) |
 * | proposed       | counterparty    | dispute   | disagreed |
 * | agreed/voided  | anyone          | anything  | final     |
 *
 * The replay hash is locked in from the first non-empty report: a proposer who
 * omitted it can still have the confirmer supply it at agreement.
 */
export function applySettleReport(
  current: ConsensusRecord | null,
  input: SettleReportInput,
): SettleReportAction {
  const { reporter, outcome, replayHash, now } = input;

  // Terminal consensus: the settlement/void already fired — nothing counts.
  if (current !== null && current.state !== 'proposed') {
    return { kind: 'final' };
  }

  // Dispute voids immediately — with or without a prior proposal (EWIO:
  // DISPUTE ⇒ void + refund; the disagreement is user-visible via the
  // `settle:consensus` disagreed broadcast + the existing cancel path).
  if (outcome === 'dispute') {
    const record: ConsensusRecord =
      current === null
        ? {
            state: 'disagreed',
            proposedBy: reporter,
            winner: OTHER[reporter],
            replayHash: replayHash !== null && replayHash !== '' ? replayHash : null,
            v: 1,
          }
        : { ...current, state: 'disagreed', v: current.v + 1 };
    return { kind: 'disagreed', record, at: now };
  }

  const winner = resolveWinnerSlot(reporter, outcome);
  if (winner === null) {
    // Unreachable (dispute handled above) — fail closed instead of guessing.
    return { kind: 'final' };
  }

  if (current === null) {
    // First tap locks the proposal.
    const record: ConsensusRecord = {
      state: 'proposed',
      proposedBy: reporter,
      winner,
      replayHash: replayHash !== null && replayHash !== '' ? replayHash : null,
      v: 1,
    };
    return { kind: 'proposed', record, at: now };
  }

  // current.state === 'proposed' from here.

  // First-tap-locks: only the counterparty's report counts after the proposal.
  if (current.proposedBy === reporter) {
    return { kind: 'locked' };
  }

  if (winner === current.winner) {
    // The confirmer may supply the replay hash the proposer omitted.
    const agreed: ConsensusRecord = {
      ...current,
      state: 'agreed',
      replayHash:
        current.replayHash ?? (replayHash !== null && replayHash !== '' ? replayHash : null),
      v: current.v + 1,
    };
    return { kind: 'agreed', record: agreed, at: now };
  }

  // Winner mismatch — void (ChainEsport: disagreement ⇒ CANCELLED + refund).
  const voided: ConsensusRecord = { ...current, state: 'disagreed', v: current.v + 1 };
  return { kind: 'disagreed', record: voided, at: now };
}

/**
 * EWIO consensus reset: clears a stale `proposed` record so either player can
 * re-report. Terminal consensus (agreed/voided) is NOT resettable — the
 * on-chain ladder owns terminal duels (ADR-0037).
 */
export function applySettleReset(current: ConsensusRecord | null, now: number): SettleResetAction {
  if (current === null) return { kind: 'noop', at: now };
  if (current.state === 'proposed') return { kind: 'cleared', at: now };
  return { kind: 'final' };
}

// ── Redis store (optimistic CAS) ─────────────────────────────────────────────

/** Redis key prefix — house `cryptoduels:` convention. */
export const SETTLE_CONSENSUS_KEY_PREFIX = 'cryptoduels:settlement:consensus:';

export function settleConsensusKey(duelId: bigint): string {
  return `${SETTLE_CONSENSUS_KEY_PREFIX}${duelId.toString()}`;
}

/**
 * Optimistic compare-and-swap for the consensus record — full-record ABA-safe.
 *
 * KEYS[1] = hash key. ARGV[1..5] = the FULL expected record (state,
 * proposedBy, winner, replayHash, v); ARGV[1] = '__EXPECTED_NULL__' when the
 * caller expects the key to be absent. ARGV[6] = '__DEL__' to delete,
 * otherwise field/value pairs; the LAST ARGV is always the TTL seconds.
 * Returns 1 on success, 0 on any expected-record mismatch — including same-
 * version-different-content (the ABA case: v restarts at 1 after a
 * reset+re-proposal, so a v-only compare would let a stale transition
 * computed from a discarded record win the CAS).
 *
 * The state machine itself lives in TS (above) — this script is a thin CAS so
 * two workers handling the same duel concurrently cannot interleave stale
 * writes (concurrency-patterns skill: atomic check-and-set).
 */
export const CONSENSUS_CAS_LUA = `
local EXPECTED_NULL = '__EXPECTED_NULL__'
local DEL = '__DEL__'

if ARGV[1] == EXPECTED_NULL then
  -- expected-null create-CAS: the key must be absent.
  if redis.call('EXISTS', KEYS[1]) == 1 then
    return 0
  end
else
  -- Full-record compare: ANY field mismatch (same v, different content)
  -- fails closed. HGET returns Lua false for a missing key/field, which
  -- never equals a string ARGV — absent key or corrupt record → conflict.
  for i, field in ipairs({'state', 'proposedBy', 'winner', 'replayHash', 'v'}) do
    if redis.call('HGET', KEYS[1], field) ~= ARGV[i] then
      return 0
    end
  end
end

if ARGV[6] == DEL then
  redis.call('DEL', KEYS[1])
  return 1
end
-- unpack(ARGV, 6, #ARGV-1): explicit bounds — ARGV[1..5] are the expected
-- record and ARGV[#ARGV] is the TTL; the pairs in between are the hash fields.
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], unpack(ARGV, 6, #ARGV - 1))
redis.call('EXPIRE', KEYS[1], ARGV[#ARGV])
return 1
`;

/**
 * Storage seam for the consensus record — the production implementation is
 * `ConsensusStore` (Redis CAS); tests inject a Map-backed double. This is the
 * production DI seam (concurrency-patterns skill: injected client, not a
 * fake in the test).
 */
export interface ConsensusStorePort {
  load(duelId: bigint): Promise<ConsensusRecord | null>;
  /**
   * CAS-write the transition result. `expected` is the record the transition
   * was computed from (`null` = key must be absent); `next` is the new record,
   * or `null` to delete (reset). Returns `false` on ANY expected-record
   * mismatch (full-record compare — same v with different content is a
   * conflict, ABA-safe) — the caller re-reads and retries.
   */
  save(
    duelId: bigint,
    expected: ConsensusRecord | null,
    next: ConsensusRecord | null,
  ): Promise<boolean>;
}

export interface ConsensusStoreDeps {
  /** The shared worker Redis client (same instance as matchmaking/dedup). */
  readonly redis: Redis;
  /** TTL seconds for the consensus record (bounded by the on-chain duel expiry). */
  readonly ttlSeconds: number;
}

/**
 * Redis-backed consensus persistence. The transition is computed in TS (pure
 * `applySettleReport`); this class only serializes and CAS-writes. `save`
 * returns `false` on a version conflict — the caller re-reads and retries.
 */
export class ConsensusStore implements ConsensusStorePort {
  private readonly redis: Redis;
  private readonly ttlSeconds: number;

  constructor(deps: ConsensusStoreDeps) {
    this.redis = deps.redis;
    this.ttlSeconds = deps.ttlSeconds;
  }
  async load(duelId: bigint): Promise<ConsensusRecord | null> {
    const raw = await this.redis.hgetall(settleConsensusKey(duelId));
    if (raw.state === undefined || raw.v === undefined) return null;
    const state = raw.state;
    if (state !== 'proposed' && state !== 'agreed' && state !== 'disagreed') return null;
    const proposedBy = raw.proposedBy === 'p1' || raw.proposedBy === 'p2' ? raw.proposedBy : null;
    const winner = raw.winner === 'p1' || raw.winner === 'p2' ? raw.winner : null;
    if (proposedBy === null || winner === null) return null;
    // Re-validate the rehydrated replayHash with the wire schema's shape: the
    // hash feeds the EIP-712 attestation and the settleSkillDuel bytes32, and
    // HGETALL is not a trusted boundary. A corrupt value degrades the hash to
    // null (the submission drops honestly) instead of riding an unchecked cast.
    const replayHash =
      raw.replayHash !== undefined &&
      /^0x[0-9a-fA-F]{64}$/.test(raw.replayHash) &&
      raw.replayHash !== `0x${'0'.repeat(64)}`
        ? raw.replayHash
        : null;
    // v is the CAS version — a non-integer (NaN, or a truncated parse like
    // '2.5' → 2) poisons every future CAS compare into a guaranteed conflict
    // (the stored string never equals the rehydrated one), burning the
    // controller's retries forever. Degrade the whole record instead. Legit
    // records start at v: 1, so v <= 0 is corruption-only.
    if (!/^[1-9][0-9]*$/.test(raw.v)) return null;
    const v = Number(raw.v);
    return {
      state,
      proposedBy,
      winner,
      replayHash,
      v,
    };
  }

  /**
   * CAS-write the transition result. `expected` is the record the transition
   * was computed from (`null` = key must be absent); `next` is the new record,
   * or `null` to delete (reset). The CAS compares the FULL expected record
   * (ABA-safe — same v with different content is a conflict); returns
   * `false` on any mismatch — the caller re-reads and retries.
   */
  async save(
    duelId: bigint,
    expected: ConsensusRecord | null,
    next: ConsensusRecord | null,
  ): Promise<boolean> {
    const key = settleConsensusKey(duelId);
    const expectedArgs =
      expected === null
        ? ['__EXPECTED_NULL__', '', '', '', '']
        : [
            expected.state,
            expected.proposedBy,
            expected.winner,
            expected.replayHash ?? '',
            expected.v.toString(),
          ];
    if (next === null) {
      const result = await this.redis.eval(
        CONSENSUS_CAS_LUA,
        1,
        key,
        ...expectedArgs,
        '__DEL__',
        this.ttlSeconds,
      );
      return result === 1;
    }
    const result = await this.redis.eval(
      CONSENSUS_CAS_LUA,
      1,
      key,
      ...expectedArgs,
      'state',
      next.state,
      'proposedBy',
      next.proposedBy,
      'winner',
      next.winner,
      'replayHash',
      next.replayHash ?? '',
      'v',
      next.v.toString(),
      this.ttlSeconds,
    );
    return result === 1;
  }
}
