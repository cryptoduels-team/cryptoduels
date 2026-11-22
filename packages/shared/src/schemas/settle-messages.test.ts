/**
 * TDD for the settlement message schemas (odd/tasks/permissionless-settlement.md
 * TDD item f): the schemas round-trip BigInt as string — `duelId` is a uint256
 * and must stay a DECIMAL STRING at the wire boundary (never a JS number,
 * never hex), surviving a JSON round-trip losslessly.
 */

import { describe, expect, it } from 'vitest';
import {
  REPLAY_HASH,
  SETTLE_OUTCOME,
  SettleConsensusSchema,
  SettleReportPayloadSchema,
  SettleResetPayloadSchema,
} from './settle-messages.js';

const MAX_UINT256 = '18446744073709551615';

describe('SettleReportPayloadSchema — BigInt as decimal string (TDD f)', () => {
  it('round-trips a max uint256 duelId through JSON losslessly', () => {
    const raw = { duelId: MAX_UINT256, outcome: 'won', replayHash: `0x${'ab'.repeat(32)}` };
    const parsed = SettleReportPayloadSchema.parse(raw);
    const roundTrip = SettleReportPayloadSchema.parse(JSON.parse(JSON.stringify(raw)));
    expect(roundTrip.duelId).toBe(MAX_UINT256); // stays a string — never coerced to a number
    expect(parsed).toEqual(raw);
  });

  it('accepts all three relative outcomes', () => {
    for (const outcome of ['won', 'lost', 'dispute'] as const) {
      expect(SettleReportPayloadSchema.parse({ duelId: '7', outcome }).outcome).toBe(outcome);
    }
    expect(SETTLE_OUTCOME.safeParse('win').success).toBe(false);
  });

  it('replayHash is optional but validated as 32-byte non-zero hex when present', () => {
    expect(
      SettleReportPayloadSchema.parse({ duelId: '7', outcome: 'won' }).replayHash,
    ).toBeUndefined();
    expect(
      SettleReportPayloadSchema.parse({
        duelId: '7',
        outcome: 'won',
        replayHash: `0x${'ab'.repeat(32)}`,
      }).replayHash,
    ).toBe(`0x${'ab'.repeat(32)}`);
    // R1 review fix: the zero hash is now rejected AT THE WIRE — a first
    // report locking `0x000…0` guaranteed the on-chain submission would
    // revert (InvalidReplayHash) and wasted the nonce/simulate work. The old
    // contract ("legal on the wire, worker drops") pushed the waste to the
    // settle path; rejecting at the boundary is cheaper and fails faster.
    expect(
      SettleReportPayloadSchema.safeParse({
        duelId: '7',
        outcome: 'won',
        replayHash: `0x${'00'.repeat(32)}`,
      }).success,
    ).toBe(false);
    expect(REPLAY_HASH.safeParse(`0x${'ab'.repeat(31)}`).success).toBe(false);
    expect(REPLAY_HASH.safeParse('ab'.repeat(64)).success).toBe(false); // missing 0x prefix
  });

  it('rejects non-string and non-decimal duelIds (no hex, no negatives, no numbers)', () => {
    const bad: unknown[] = [
      { duelId: 123, outcome: 'won' }, // JS number
      { duelId: '0x1a', outcome: 'won' }, // hex
      { duelId: '-7', outcome: 'won' }, // negative
      { duelId: '1.5', outcome: 'won' }, // float
      { duelId: '', outcome: 'won' }, // empty
      { duelId: 'x'.repeat(79), outcome: 'won' }, // > uint256 decimal width
    ];
    for (const value of bad) {
      expect(SettleReportPayloadSchema.safeParse(value).success).toBe(false);
    }
  });

  it('rejects a missing outcome', () => {
    expect(SettleReportPayloadSchema.safeParse({ duelId: '7' }).success).toBe(false);
  });
});

describe('SettleResetPayloadSchema', () => {
  it('accepts a decimal duelId and nothing else', () => {
    expect(SettleResetPayloadSchema.parse({ duelId: MAX_UINT256 })).toEqual({
      duelId: MAX_UINT256,
    });
    expect(SettleResetPayloadSchema.safeParse({}).success).toBe(false);
    expect(SettleResetPayloadSchema.safeParse({ duelId: '0xff' }).success).toBe(false);
  });
});

describe('SettleConsensusSchema — outbound broadcast', () => {
  it('round-trips every consensus state with the BigInt duelId as a string', () => {
    for (const state of ['proposed', 'agreed', 'disagreed', 'reset'] as const) {
      const message = {
        type: 'settle:consensus',
        payload: { duelId: MAX_UINT256, state, proposedBy: 'p1', winner: 'p2' },
      };
      const parsed = SettleConsensusSchema.parse(JSON.parse(JSON.stringify(message)));
      expect(parsed.payload.duelId).toBe(MAX_UINT256);
      expect(parsed.payload.state).toBe(state);
    }
  });

  it('rejects unknown states and non-slot winner values', () => {
    expect(
      SettleConsensusSchema.safeParse({
        type: 'settle:consensus',
        payload: { duelId: '1', state: 'voided' },
      }).success,
    ).toBe(false);
    expect(
      SettleConsensusSchema.safeParse({
        type: 'settle:consensus',
        payload: { duelId: '1', state: 'agreed', winner: 'player1' },
      }).success,
    ).toBe(false);
  });

  it('omits correlationId by design (fire-and-forget broadcast)', () => {
    const parsed = SettleConsensusSchema.parse({
      type: 'settle:consensus',
      payload: { duelId: '1', state: 'reset' },
    });
    expect('correlationId' in parsed).toBe(false);
  });
});

// ── R1 fix: zero replayHash rejected at the boundary ─────────────────────

describe('REPLAY_HASH zero-hash rejection (R1 fix)', () => {
  it('rejects the all-zero hash the contract would revert on', () => {
    const result = REPLAY_HASH.safeParse(`0x${'0'.repeat(64)}`);
    expect(result.success).toBe(false);
  });

  it('accepts a real 32-byte hash and rejects malformed ones (preserve)', () => {
    expect(REPLAY_HASH.safeParse(`0x${'ab'.repeat(32)}`).success).toBe(true);
    expect(REPLAY_HASH.safeParse(`0x${'ab'.repeat(31)}`).success).toBe(false);
    expect(REPLAY_HASH.safeParse('nothex').success).toBe(false);
  });
});
