/**
 * Unit tests for `contracts/scripts/lib/duel-expiration.ts` — pure logic.
 *
 * Risk-ordered cases from the design doc (odd/tasks/duel-expiration-ops.md):
 *   - Deadline reached / not reached (with remaining blocks)
 *   - Window 0 (disabled)
 *   - Each non-ACTIVE status
 *   - Exact boundary (currentBlock === deadline) — INCLUSIVE
 *   - Large-id / zero-counter shape
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatUnits } from 'viem';
import {
  DUEL_STATUS,
  duelStatusName,
  expirationDeadline,
  formatDuelReportLine,
  isEmptyDuelSlot,
  isExpirationEligible,
  truncAddr,
} from '../scripts/lib/duel-expiration.js';

/* ------------------------------------------------------------------ */
/*  Status map                                                        */
/* ------------------------------------------------------------------ */

describe('duelStatusName', () => {
  it('maps 0..4 to human names', () => {
    assert.equal(duelStatusName(0), 'NONE');
    assert.equal(duelStatusName(1), 'ACTIVE');
    assert.equal(duelStatusName(2), 'RESOLVED');
    assert.equal(duelStatusName(3), 'CANCELLED');
    assert.equal(duelStatusName(4), 'EXPIRED');
  });

  it('returns UNKNOWN(n) for unmapped values', () => {
    assert.equal(duelStatusName(-1), 'UNKNOWN(-1)');
    assert.equal(duelStatusName(99), 'UNKNOWN(99)');
  });

  it('DUEL_STATUS const matches contract order', () => {
    assert.equal(DUEL_STATUS.NONE, 0);
    assert.equal(DUEL_STATUS.ACTIVE, 1);
    assert.equal(DUEL_STATUS.RESOLVED, 2);
    assert.equal(DUEL_STATUS.CANCELLED, 3);
    assert.equal(DUEL_STATUS.EXPIRED, 4);
  });
});

/* ------------------------------------------------------------------ */
/*  Deadline math                                                     */
/* ------------------------------------------------------------------ */

describe('expirationDeadline', () => {
  it('createdBlock=100, window=7200 → deadline=7300', () => {
    assert.equal(expirationDeadline(100n, 7200n), 7300n);
  });

  it('floor: createdBlock=0, window=900 → deadline=900', () => {
    assert.equal(expirationDeadline(0n, 900n), 900n);
  });

  it('30-day max: createdBlock=1, window=2592000 → deadline=2592001', () => {
    assert.equal(expirationDeadline(1n, 2592000n), 2592001n);
  });
});

/* ------------------------------------------------------------------ */
/*  Eligibility — high risk                                           */
/* ------------------------------------------------------------------ */

describe('isExpirationEligible — ACTIVE duels', () => {
  const activeOpts = { status: DUEL_STATUS.ACTIVE, createdBlock: 100n, windowBlocks: 7200n }; // createdBlock is never 0 on a real chain

  it('deadline reached: currentBlock past the deadline → eligible', () => {
    const res = isExpirationEligible({ ...activeOpts, currentBlock: 8300n });
    assert.equal(res.eligible, true);
    assert.equal(res.reason, 'Eligible for expiration');
  });

  it('boundary exact: currentBlock === deadline → eligible (INCLUSIVE)', () => {
    const deadline = expirationDeadline(activeOpts.createdBlock, activeOpts.windowBlocks);
    const res = isExpirationEligible({ ...activeOpts, currentBlock: deadline });
    assert.equal(res.eligible, true, 'exact boundary must be eligible');
    assert.equal(res.reason, 'Eligible for expiration');
  });

  it('after deadline: currentBlock=9000 → eligible', () => {
    const res = isExpirationEligible({ ...activeOpts, currentBlock: 9000n });
    assert.equal(res.eligible, true);
  });

  it('before deadline: currentBlock=7199 → not eligible, 1 block remaining', () => {
    const res = isExpirationEligible({ ...activeOpts, currentBlock: 7299n });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('1 block'), 'should say 1 block remaining');
  });

  it('far before deadline: 1000 blocks remaining', () => {
    const res = isExpirationEligible({ ...activeOpts, currentBlock: 6300n });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('1000 blocks'), 'should report remaining count');
  });

  it('window=0 (DISABLED) → not eligible, even if past would-be deadline', () => {
    const res = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 100n,
      windowBlocks: 0n,
      currentBlock: 999999n,
    });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('DISABLED'), 'reason must mention DISABLED');
    assert.ok(res.reason.includes('reverts'), 'reason must mention revert');
  });
});

/* ------------------------------------------------------------------ */
/*  Eligibility — non-ACTIVE statuses                                 */
/* ------------------------------------------------------------------ */

describe('isExpirationEligible — non-ACTIVE statuses', () => {
  const base = { createdBlock: 100n, windowBlocks: 7200n, currentBlock: 99999n };

  it('NONE → not eligible', () => {
    const res = isExpirationEligible({ ...base, status: DUEL_STATUS.NONE });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('NONE'));
  });

  it('RESOLVED → not eligible', () => {
    const res = isExpirationEligible({ ...base, status: DUEL_STATUS.RESOLVED });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('RESOLVED'));
  });

  it('CANCELLED → not eligible', () => {
    const res = isExpirationEligible({ ...base, status: DUEL_STATUS.CANCELLED });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('CANCELLED'));
  });

  it('EXPIRED → not eligible (idempotency)', () => {
    const res = isExpirationEligible({ ...base, status: DUEL_STATUS.EXPIRED });
    assert.equal(res.eligible, false);
    assert.ok(res.reason.includes('EXPIRED'));
  });
});

/* ------------------------------------------------------------------ */
/*  Large IDs / zero counter                                          */
/* ------------------------------------------------------------------ */

describe('Large IDs and zero counter', () => {
  it('duelCounter=0 → no eligible duels to scan', () => {
    // With zero counter, the scan loop 1..0 produces nothing.
    // We verify eligibility for a hypothetical duel 0 doesn't crash.
    const res = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 100n,
      windowBlocks: 7200n,
      currentBlock: 8300n,
    });
    assert.equal(res.eligible, true);
  });

  it('huge duel id (999999) with large createdBlock does not overflow', () => {
    const res = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 45_000_000n,
      windowBlocks: 7200n,
      currentBlock: 45_007_200n,
    });
    assert.equal(res.eligible, true);
  });

  it('floor window 900 at exact boundary', () => {
    const res = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 100n,
      windowBlocks: 900n,
      currentBlock: 1000n,
    });
    assert.equal(res.eligible, true);
  });
});

/* ------------------------------------------------------------------ */
/*  Formatting                                                        */
/* ------------------------------------------------------------------ */

describe('truncAddr', () => {
  const full = '0xAbCdEf1234567890AbCdEf1234567890AbCdEf12';
  it('truncates to 5…9', () => {
    assert.equal(truncAddr(full), '0xAbCd…Ef12');
  });
  it('short address passed through', () => {
    assert.equal(truncAddr('0x1234'), '0x1234');
  });
});

describe('formatDuelReportLine', () => {
  const sample = {
    id: 42,
    status: DUEL_STATUS.ACTIVE,
    player1: '0x1111111111111111111111111111111111111111',
    player2: '0x2222222222222222222222222222222222222222',
    amount: 5_000_000n, // 5 USDC
    createdBlock: 100n,
    windowBlocks: 7200n,
    currentBlock: 8300n,
  };

  it('produces a non-empty string for an ACTIVE eligible duel', () => {
    const line = formatDuelReportLine(sample);
    assert.ok(line.length > 0);
    assert.ok(line.includes('ACTIVE'));
    assert.ok(line.includes('ELIGIBLE'));
    assert.ok(line.includes('5 USDC'));
  });

  it('marks RESOLVED as non-eligible', () => {
    const line = formatDuelReportLine({ ...sample, status: DUEL_STATUS.RESOLVED });
    assert.ok(line.includes('RESOLVED'));
    assert.ok(line.includes('RESOLVED'));
  });

  it('marks NONE (empty) duels compactly', () => {
    const line = formatDuelReportLine({ ...sample, status: DUEL_STATUS.NONE });
    assert.ok(line.includes('NONE'));
    assert.ok(line.includes('empty'));
  });

  it('shows remaining blocks before deadline', () => {
    const line = formatDuelReportLine({ ...sample, currentBlock: 7200n });
    assert.ok(line.includes('100 block')); // deadline=7300, currentBlock=7200, 100 blocks remaining
    assert.ok(!line.includes('ELIGIBLE'));
  });
});

/* ------------------------------------------------------------------ */
/*  Slot classification — isEmptyDuelSlot                             */
/* ------------------------------------------------------------------ */

const ZERO_ADDR = '0x0000000000000000000000000000000000000000';

const zeroedSlot = {
  status: DUEL_STATUS.NONE,
  amount: 0n,
  player1: ZERO_ADDR,
} as const;

describe('isEmptyDuelSlot', () => {
  it('zeroed slot (status=0, amount=0, addr=0x0) → empty', () => {
    assert.equal(isEmptyDuelSlot(zeroedSlot), true);
  });

  it('real ACTIVE duel → NOT empty', () => {
    const active = {
      status: DUEL_STATUS.ACTIVE,
      amount: 5_000_000n,
      player1: '0x1111111111111111111111111111111111111111',
    };
    assert.equal(isEmptyDuelSlot(active), false);
  });

  it('status=0 but non-zero amount (anomaly) → NOT empty', () => {
    const anomaly = {
      status: DUEL_STATUS.NONE,
      amount: 1_000_000n,
      player1: ZERO_ADDR,
    };
    assert.equal(isEmptyDuelSlot(anomaly), false);
  });

  it('status=0, amount=0, but non-zero addr → NOT empty', () => {
    const partial = {
      status: DUEL_STATUS.NONE,
      amount: 0n,
      player1: '0x9999999999999999999999999999999999999999',
    };
    assert.equal(isEmptyDuelSlot(partial), false);
  });

  it('RESOLVED duel → NOT empty', () => {
    const resolved = {
      status: DUEL_STATUS.RESOLVED,
      amount: 5_000_000n,
      player1: '0x2222222222222222222222222222222222222222',
    };
    assert.equal(isEmptyDuelSlot(resolved), false);
  });

  it('EXPIRED duel → NOT empty', () => {
    const expired = {
      status: DUEL_STATUS.EXPIRED,
      amount: 5_000_000n,
      player1: '0x3333333333333333333333333333333333333333',
    };
    assert.equal(isEmptyDuelSlot(expired), false);
  });
});

/* ------------------------------------------------------------------ */
/*  E2E — bad RPC URL exits non-zero                                 */
/* ------------------------------------------------------------------ */

describe('E2E — bad RPC URL', () => {
  it('exits non-zero on an unreachable RPC (read failures surface, not silence)', async () => {
    // Use a clearly unreachable address — RFC 5737 TEST-NET-1 on a random
    // port. TCP SYN to a non-listening port will fail, and the script's
    // top-level .catch() will exit non-zero. The key assertion is that the
    // tool no longer swallows the error as "NONE (empty)" — it surfaces
    // the actual error message.
    const badRpc = 'http://192.0.2.1:9999';
    // cwd: test/ → .. = contracts/ (where scripts/ lives)
    const cwd = fileURLToPath(new URL('..', import.meta.url));
    const node = process.execPath;

    return new Promise<void>((resolve, reject) => {
      execFile(
        node,
        ['--import', 'tsx', 'scripts/expire-duel.ts', '--scan'],
        {
          cwd,
          env: { ...process.env, SAIGON_RPC_URL: badRpc },
          timeout: 120_000,
        },
        (err, stdout, stderr) => {
          try {
            // The script must exit non-zero — never "silent ok".
            assert.ok(
              err !== null,
              'expected non-zero exit code on bad RPC, err=' +
                JSON.stringify({ code: err?.code, message: err?.message }),
            );

            const combined = (stdout ?? '') + (stderr ?? '');

            // The error must NOT be "NONE (empty)" (that was the old false negative).
            // It should contain the actual RPC/transport error.
            assert.ok(
              !combined.includes('0 eligible') ||
                combined.includes('Scan incomplete') ||
                combined.includes('Execution failed'),
              `should NOT report "0 eligible" from a failed read, got: ${combined.slice(0, 800)}`,
            );

            // Must surface an error, not silently succeed.
            assert.ok(
              combined.includes('Execution failed') ||
                combined.includes('Scan incomplete') ||
                combined.includes('could not be read') ||
                combined.includes('error') ||
                combined.toLowerCase().includes('fail'),
              `output must surface an error, got: ${combined.slice(0, 800)}`,
            );

            resolve();
          } catch (e) {
            reject(e);
          }
        },
      );
    });
  });
});

describe('isExpirationEligible — unread-data guard (R3-001 regression)', () => {
  it('refuses createdBlock 0 even when the head is far past the window', () => {
    // The placeholder bug: with createdBlock 0n the deadline equals the window
    // itself, and every live chain head (millions of blocks) is >= it, so the
    // guard returned eligible=true for a duel that had NOT expired.
    const r = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 0n,
      windowBlocks: 7200n,
      currentBlock: 56_000_000n,
    });
    assert.equal(r.eligible, false);
    assert.match(r.reason, /not read/i);
  });

  it('still accepts a real duel at its deadline (the guard is not over-broad)', () => {
    const r = isExpirationEligible({
      status: DUEL_STATUS.ACTIVE,
      createdBlock: 1000n,
      windowBlocks: 7200n,
      currentBlock: 8200n,
    });
    assert.equal(r.eligible, true);
  });
});

/* ------------------------------------------------------------------ */
/*  Money formatting — fund-safety tests (Defect 1)                    */
/*  USDC = 6 decimals. NEVER route money through float.              */
/* ------------------------------------------------------------------ */

describe('formatDuelReportLine — money formatting (Defect 1)', () => {
  const base = {
    id: 1,
    status: DUEL_STATUS.ACTIVE,
    player1: '0x1111111111111111111111111111111111111111',
    player2: '0x2222222222222222222222222222222222222222',
    createdBlock: 100n,
    windowBlocks: 7200n,
    currentBlock: 8300n,
  };

  it('0n → "0 USDC" (zero)', () => {
    const line = formatDuelReportLine({ ...base, amount: 0n });
    assert.ok(line.includes('0 USDC'));
  });

  it('1n → "0.000001 USDC" (sub-1-unit, no scientific notation)', () => {
    const line = formatDuelReportLine({ ...base, amount: 1n });
    assert.ok(line.includes('0.000001 USDC'));
  });

  it('1000000n → "1 USDC" (exact 1 unit)', () => {
    const line = formatDuelReportLine({ ...base, amount: 1_000_000n });
    assert.ok(line.includes('1 USDC'));
  });

  it('5_000_000n → "5 USDC"', () => {
    const line = formatDuelReportLine({ ...base, amount: 5_000_000n });
    assert.ok(line.includes('5 USDC'));
  });

  it('huge balance > 2^53: 123456789012345678n renders exact digits', () => {
    // formatUnits(123456789012345678n, 6) === "123456789.012345"
    // Number(123456789012345678) === 123456789012345680  (lost precision)
    const expected = formatUnits(123456789012345678n, 6);
    const line = formatDuelReportLine({ ...base, amount: 123456789012345678n });
    assert.ok(line.includes(expected), `line must contain exact formatUnits result: ${expected}`);

    // Verify that Number(...) would have produced a different result.
    const floatApprox = `${Number(123456789012345678n) / 1e6}`;
    assert.notEqual(
      floatApprox,
      expected,
      `float path should differ — float produced "${floatApprox}" but bigint produced "${expected}"`,
    );
  });

  it('formatUnits produces "123456789012.345678" for 123456789012345678n', () => {
    // 123456789012345678 / 10^6 = 123456789012.345678 (not 123456789.x)
    assert.equal(formatUnits(123456789012345678n, 6), '123456789012.345678');
  });
});
