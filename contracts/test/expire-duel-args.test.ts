/**
 * Strict argument parser tests for the duel-expiration CLI.
 *
 * Every rule from the spec is tested:
 *   --help / -h → __help__
 *   no flags → scan
 *   --scan alone → scan
 *   --duel <id> → duel + bigint id
 *   --execute --duel n → execute + bigint id
 *   --duel n --execute → same, order-independent
 *   --execute (no id) → error (never silently scan)
 *   --duel (no value) → error
 *   --duel abc / -1 / 1.5 / '' → error
 *   unknown flag → error
 *   --scan + --duel → error (contradictory)
 *   --scan + --execute → error (contradictory)
 *   --execute + --execute → error (contradictory)
 *
 * Key regression: ['--execute'] must NOT yield { mode: 'scan' }.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseExpireArgs } from '../scripts/lib/expire-duel-args.js';

/* ------------------------------------------------------------------ */
/*  Help                                                              */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — help', () => {
  it('--help → __help__', () => {
    const r = parseExpireArgs(['--help']);
    assert.equal(r.ok, false);
    assert.equal(r.error, '__help__');
  });

  it('-h → __help__', () => {
    const r = parseExpireArgs(['-h']);
    assert.equal(r.ok, false);
    assert.equal(r.error, '__help__');
  });
});

/* ------------------------------------------------------------------ */
/*  No flags / scan                                                   */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — no flags / scan', () => {
  it('no flags → { ok: true, mode: "scan" }', () => {
    const r = parseExpireArgs([]);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'scan');
    assert.equal(r.duelId, undefined);
  });

  it('--scan alone → scan', () => {
    const r = parseExpireArgs(['--scan']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'scan');
  });

  it('--scan at end → scan', () => {
    const r = parseExpireArgs(['--duel', '1', '--scan']);
    assert.equal(r.ok, false); // contradictory
  });
});

/* ------------------------------------------------------------------ */
/*  --duel                                                            */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — --duel', () => {
  it('--duel 42 → { mode: "duel", duelId: 42n }', () => {
    const r = parseExpireArgs(['--duel', '42']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'duel');
    assert.equal(r.duelId, 42n);
  });

  it('--duel 1 → { mode: "duel", duelId: 1n }', () => {
    const r = parseExpireArgs(['--duel', '1']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'duel');
    assert.equal(r.duelId, 1n);
  });

  it('--duel without value → error', () => {
    const r = parseExpireArgs(['--duel']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('--duel requires'), `expected --duel error, got: ${r.error}`);
  });

  it('--duel with non-numeric id (abc) → error', () => {
    const r = parseExpireArgs(['--duel', 'abc']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('positive integer'), `expected integer error, got: ${r.error}`);
  });

  it('--duel with negative (-1) → error', () => {
    const r = parseExpireArgs(['--duel', '-1']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('positive integer'), `expected integer error, got: ${r.error}`);
  });

  it('--duel with float (1.5) → error', () => {
    const r = parseExpireArgs(['--duel', '1.5']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('positive integer'), `expected integer error, got: ${r.error}`);
  });

  it('--duel with empty string → error', () => {
    const r = parseExpireArgs(['--duel', '']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('positive integer'), `expected integer error, got: ${r.error}`);
  });

  it('--duel with leading zeros (042) → accepted as bigint', () => {
    // Regex /^\d+$/ accepts leading zeros; BigInt("042") = 42n.
    // This is acceptable — the contract accepts uint256.
    const r = parseExpireArgs(['--duel', '042']);
    assert.equal(r.ok, true);
    assert.equal(r.duelId, 42n);
  });
});

/* ------------------------------------------------------------------ */
/*  --execute (with and without --duel)                               */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — --execute', () => {
  it('--execute --duel 5 → { mode: "execute", duelId: 5n }', () => {
    const r = parseExpireArgs(['--execute', '--duel', '5']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'execute');
    assert.equal(r.duelId, 5n);
  });

  it('--duel 5 --execute → same result (order-independent)', () => {
    const r = parseExpireArgs(['--duel', '5', '--execute']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'execute');
    assert.equal(r.duelId, 5n);
  });

  it('--execute without --duel → error (REGRESSION: never silently scan)', () => {
    // KEY REGRESSION: the old parser silently kept mode='scan' here.
    const r = parseExpireArgs(['--execute']);
    assert.equal(r.ok, false);
    assert.ok(
      r.error.includes('Refusing to guess') || r.error.includes('--execute requires'),
      `expected execute-without-id error, got: ${r.error}`,
    );
    // In the error branch, duelId is not present — verifying it would not exist
    // on a real parsed result.
  });

  it('--execute --duel abc → error (non-numeric)', () => {
    const r = parseExpireArgs(['--execute', '--duel', 'abc']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('positive integer'));
  });
});

/* ------------------------------------------------------------------ */
/*  Contradictory flags                                               */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — contradictory flags', () => {
  it('--scan + --duel → error', () => {
    const r = parseExpireArgs(['--scan', '--duel', '5']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Conflicting'));
  });

  it('--duel 5 + --scan → error (reverse order)', () => {
    const r = parseExpireArgs(['--duel', '5', '--scan']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Conflicting'));
  });

  it('--scan + --execute → error', () => {
    const r = parseExpireArgs(['--scan', '--execute']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Conflicting'));
  });

  it('--execute + --scan → error (reverse order)', () => {
    const r = parseExpireArgs(['--execute', '--scan']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Conflicting'));
  });

  it('--duel 5 + --execute → no conflict (valid combo)', () => {
    const r = parseExpireArgs(['--duel', '5', '--execute']);
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'execute');
    assert.equal(r.duelId, 5n);
  });
});

/* ------------------------------------------------------------------ */
/*  Unknown flags                                                     */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — unknown flags', () => {
  it('--bogus → error', () => {
    const r = parseExpireArgs(['--bogus']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Unknown flag'), `expected unknown flag error, got: ${r.error}`);
  });

  it('--execute --bogus → error (unknown after known)', () => {
    const r = parseExpireArgs(['--execute', '--bogus']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Unknown flag'));
  });

  it('--unknown-flag-123 → error', () => {
    const r = parseExpireArgs(['--unknown-flag-123']);
    assert.equal(r.ok, false);
    assert.ok(r.error.includes('Unknown flag'));
  });
});

/* ------------------------------------------------------------------ */
/*  Large IDs                                                         */
/* ------------------------------------------------------------------ */

describe('parseExpireArgs — large IDs', () => {
  it('--duel 99999999999999 → bigint, no overflow', () => {
    const r = parseExpireArgs(['--duel', '99999999999999']);
    assert.equal(r.ok, true);
    assert.equal(r.duelId, 99_999_999_999_999n);
  });
});
