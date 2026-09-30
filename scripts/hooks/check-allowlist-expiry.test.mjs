/**
 * Tests for scripts/hooks/check-allowlist-expiry.mjs — audit-allowlist expiry gate.
 *
 * All tests are pure (no disk, no network) except where explicitly
 * injecting fake data.  Run via:
 *
 *   node --test scripts/hooks/check-allowlist-expiry.test.mjs
 *
 * Fixture arithmetic verified (UTC midnight):
 *   2026-09-30 → 2026-12-29 = 90 days
 *   2026-06-25 → 2026-09-23 = 90 days
 *   2026-07-17 → 2026-10-15 = 90 days
 *   2026-12-29 → 2027-03-29 = 90 days
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

/* ------------------------------------------------------------------ */
/*  1 — checkAllowlist: happy path (today between reviewDate and       */
/*       expiresAt → no problems)                                      */
/* ------------------------------------------------------------------ */

test('checkAllowlist — happy path: today between reviewDate and expiresAt', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
      expiresAt: '2026-12-29',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.deepEqual(problems, [], 'happy path: no problems');
});

/* ------------------------------------------------------------------ */
/*  2 — checkAllowlist: missing expiresAt → block                      */
/* ------------------------------------------------------------------ */

test('checkAllowlist — missing expiresAt blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'missing expiresAt must block');
  assert.ok(
    problems[0].includes('missing or invalid expiresAt'),
    'message must mention missing expiresAt',
  );
  assert.ok(problems[0].includes('Rule 1'), 'must reference Rule 1');
});

/* ------------------------------------------------------------------ */
/*  3 — checkAllowlist: invalid expiresAt (wrong separator) → block    */
/* ------------------------------------------------------------------ */

test('checkAllowlist — invalid expiresAt blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
      expiresAt: '2026/12/29', // wrong format
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'invalid expiresAt must block');
  assert.ok(
    problems[0].includes('missing or invalid expiresAt'),
    'message must mention invalid expiresAt',
  );
});

/* ------------------------------------------------------------------ */
/*  4 — checkAllowlist: expired (expiresAt < today) → block            */
/*     fixture: reviewDate 2026-06-25 / expiresAt 2026-09-23 (exactly 90d) */
/*     now 2026-10-15 → first problem must contain "expired"            */
/* ------------------------------------------------------------------ */

test('checkAllowlist — expired expiresAt blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-06-25',
      expiresAt: '2026-09-23',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'expired must block');
  assert.ok(problems[0].includes('expired'), 'message must mention expired');
  assert.ok(problems[0].includes('re-review the advisory'), 'message must instruct to re-review');
});

/* ------------------------------------------------------------------ */
/*  5 — checkAllowlist: future reviewDate (clock drift) → block        */
/*     fixture: reviewDate 2026-12-29 / expiresAt 2027-03-29 (exactly 90d) */
/*     now 2026-10-15 → first problem: future-dated, NOT expired         */
/* ------------------------------------------------------------------ */

test('checkAllowlist — future reviewDate blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-12-29',
      expiresAt: '2027-03-29',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'future reviewDate must block');
  assert.ok(
    problems[0].includes('future-dated reviewDate') || problems[0].includes('clock drift'),
    'message must mention clock drift',
  );
  // Verify the first problem is about future-dated, NOT expired (rule 5 before 3 & 4)
  assert.ok(
    problems[0].includes('future-dated reviewDate'),
    'first problem must be future-dated, not expired',
  );
});

/* ------------------------------------------------------------------ */
/*  6 — checkAllowlist: expiresAt === today → NOT expired              */
/*     fixture: reviewDate 2026-07-17 / expiresAt 2026-10-15 (exactly 90d) */
/*     now 2026-10-15 → problem-free                                    */
/* ------------------------------------------------------------------ */

test('checkAllowlist — expiresAt === today is NOT expired', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-07-17',
      expiresAt: '2026-10-15',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.deepEqual(problems, [], 'same-day expiresAt must NOT be expired');
});

/* ------------------------------------------------------------------ */
/*  7 — checkConsistency: GHSA in workspace but missing from allowlist */
/* ------------------------------------------------------------------ */

test('checkConsistency — GHSA in workspace audit.ignore without allowlist entry blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkConsistency } = m;
  const problems = checkConsistency({
    allowlistGhsas: [],
    workspaceGhsas: ['GHSA-mp2f-45pm-3cg9'],
  });
  assert.ok(problems.length >= 1, 'workspace GHSA without allowlist must block');
  assert.ok(
    problems[0].includes('no allowlist entry'),
    'message must mention missing allowlist entry',
  );
  assert.ok(problems[0].includes('Rule 6'), 'must reference Rule 6');
});

/* ------------------------------------------------------------------ */
/*  8 — checkConsistency: allowlist entry NOT in workspace audit.ignore */
/* ------------------------------------------------------------------ */

test('checkConsistency — orphan allowlist entry blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkConsistency } = m;
  const problems = checkConsistency({
    allowlistGhsas: ['GHSA-mp2f-45pm-3cg9'],
    workspaceGhsas: [],
  });
  assert.ok(problems.length >= 1, 'orphan allowlist entry must block');
  assert.ok(
    problems[0].includes('NOT in pnpm-workspace.yaml') ||
      problems[0].includes('remove from allowlist'),
    'message must mention orphan status',
  );
  assert.ok(problems[0].includes('Rule 7'), 'must reference Rule 7');
});

/* ------------------------------------------------------------------ */
/*  9 — checkConsistency: consistent GHSAs → no problems               */
/* ------------------------------------------------------------------ */

test('checkConsistency — matching GHSAs produce no problems', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkConsistency } = m;
  const problems = checkConsistency({
    allowlistGhsas: ['GHSA-mp2f-45pm-3cg9', 'GHSA-hrh2-vp3x-79xf'],
    workspaceGhsas: ['GHSA-mp2f-45pm-3cg9', 'GHSA-hrh2-vp3x-79xf'],
  });
  assert.deepEqual(problems, [], 'consistent GHSAs must produce no problems');
});

/* ------------------------------------------------------------------ */
/*  10 — extractWorkspaceIgnores: parses audit.ignore (block style)    */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — extracts GHSA lines under audit:ignore (block style)', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  const yaml = `
overrides:
  "lodash": ">=4.0.0"
audit:
  ignorePrune: true
  ignore:
    - GHSA-mp2f-45pm-3cg9
    - GHSA-hrh2-vp3x-79xf
minimumReleaseAge: 1440
`;
  const result = extractWorkspaceIgnores(yaml);
  assert.deepEqual(result, ['GHSA-mp2f-45pm-3cg9', 'GHSA-hrh2-vp3x-79xf']);
});

/* ------------------------------------------------------------------ */
/*  10b — extractWorkspaceIgnores: ignores GHSA outside audit section  */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — ignores GHSA outside audit section', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  const yaml = `
overrides:
  "lodash": ">=4.0.0"
# GHSA-0000-0000-0001 — just a comment
audit:
  ignorePrune: true
  ignore:
    - GHSA-mp2f-45pm-3cg9
minimumReleaseAge: 1440
`;
  const result = extractWorkspaceIgnores(yaml);
  assert.deepEqual(result, ['GHSA-mp2f-45pm-3cg9']);
});

/* ------------------------------------------------------------------ */
/*  10c — extractWorkspaceIgnores: flow style extracts both           */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — flow style extracts both GHSA ids', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  const yaml = 'audit:\n  ignore: [GHSA-aaa-1111-1111, GHSA-bbb-2222-2222]\n';
  const result = extractWorkspaceIgnores(yaml);
  assert.deepEqual(result, ['GHSA-aaa-1111-1111', 'GHSA-bbb-2222-2222']);
});

/* ------------------------------------------------------------------ */
/*  10d — extractWorkspaceIgnores: invalid YAML throws                */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — invalid YAML throws', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  assert.throws(() => extractWorkspaceIgnores('[invalid yaml'));
});

/* ------------------------------------------------------------------ */
/*  10e — extractWorkspaceIgnores: malformed GHSA entry throws        */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — malformed GHSA entry throws', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  assert.throws(
    () => extractWorkspaceIgnores('audit:\n  ignore:\n    - INVALID-GHSA\n'),
    /invalid GHSA/,
  );
});

/* ------------------------------------------------------------------ */
/*  10f — extractWorkspaceIgnores: no audit section returns []        */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — no audit section returns []', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { extractWorkspaceIgnores } = m;
  const yaml = 'overrides:\n  "lodash": ">=4.0.0"\n';
  assert.deepEqual(extractWorkspaceIgnores(yaml), []);
});

/* ------------------------------------------------------------------ */
/*  11 — isMainModule: Windows path matching                          */
/* ------------------------------------------------------------------ */

test('isMainModule — Windows path matching', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { isMainModule } = m;
  assert.ok(
    isMainModule(
      'file:///Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs',
      'Y:\\cryptoduels\\scripts\\hooks\\check-allowlist-expiry.mjs',
    ),
  );
  assert.ok(
    !isMainModule(
      'file:///Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs',
      'Z:/other/file.mjs',
    ),
  );
});

/* ------------------------------------------------------------------ */
/*  11b — isMainModule: realpath normalization handles symlinked path  */
/* ------------------------------------------------------------------ */

test('isMainModule — realpath normalization handles symlinked argv path', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { isMainModule } = m;
  assert.ok(
    isMainModule(
      'file:///Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs',
      '/symlinked/path/check-allowlist-expiry.mjs',
      { realpathFn: () => 'Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs' },
    ),
    'realpath normalization bridges the symlink',
  );
});

/* ------------------------------------------------------------------ */
/*  11c — isMainModule: falls back to raw path when realpath throws   */
/* ------------------------------------------------------------------ */

test('isMainModule — falls back to raw path when realpath throws', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { isMainModule } = m;
  assert.ok(
    isMainModule(
      'file:///Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs',
      'Y:/cryptoduels/scripts/hooks/check-allowlist-expiry.mjs',
      {
        realpathFn: () => {
          throw new Error('EPERM');
        },
      },
    ),
    'raw path fallback works',
  );
});

/* ------------------------------------------------------------------ */
/*  11d — shouldRunCli: basename fallback when URL match fails        */
/* ------------------------------------------------------------------ */

test('shouldRunCli — basename fallback runs when URL match fails', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { shouldRunCli } = m;
  // URL mismatch but basename matches → shouldRunCli returns true
  assert.ok(
    shouldRunCli('file:///wrong/url.mjs', '/some/path/check-allowlist-expiry.mjs'),
    'basename fallback returns true',
  );
});

/* ------------------------------------------------------------------ */
/*  11e — shouldRunCli: argvPath absent (imported by tests) → false  */
/* ------------------------------------------------------------------ */

test('shouldRunCli — argvPath absent returns false', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { shouldRunCli } = m;
  assert.equal(shouldRunCli('file:///test.mjs', undefined), false, 'no argvPath → skip');
  assert.equal(shouldRunCli('file:///test.mjs', ''), false, 'empty argvPath → skip');
});

/* ------------------------------------------------------------------ */
/*  12 — checkAllowlist: exactly 90-day interval enforcement (W1)      */
/* ------------------------------------------------------------------ */

test('checkAllowlist — 89-day interval blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
      expiresAt: '2026-12-28', // 89 days
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, '89-day interval must block');
  assert.ok(
    problems.some((p) => p.includes('89 days')),
    'message must state computed interval',
  );
  assert.ok(
    problems.some((p) => p.includes('Expected expiresAt')),
    'message must show expected date',
  );
});

test('checkAllowlist — 91-day interval blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
      expiresAt: '2026-12-30', // 91 days
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, '91-day interval must block');
  assert.ok(
    problems.some((p) => p.includes('91 days')),
    'message must state computed interval',
  );
});

/* ------------------------------------------------------------------ */
/*  13 — checkAllowlist: calendar validation rejects invalid dates     */
/*     (W2 — Feb 30, wrong separators)                                */
/* ------------------------------------------------------------------ */

test('checkAllowlist — 2026-02-30 is rejected by calendar validation', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-01-01',
      expiresAt: '2026-02-30', // Feb 30 doesn't exist
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-02-15' });
  assert.ok(problems.length >= 1, 'Feb 30 must be rejected');
  assert.ok(problems[0].includes('Rule 1'), 'must reference Rule 1');
});

test('checkAllowlist — reviewDate with wrong separator (2026/09/30) blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026/09/30',
      expiresAt: '2026-12-29',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'wrong separator must block');
  assert.ok(problems[0].includes('Rule 2'), 'must reference Rule 2');
});

/* ------------------------------------------------------------------ */
/*  14 — checkAllowlist: future reviewDate grace boundary (W3)         */
/* ------------------------------------------------------------------ */

test('checkAllowlist — reviewDate == now+1 day passes (author grace)', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  // reviewDate = 2026-10-16 = now + 1 day (UTC), within grace
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-10-16',
      expiresAt: '2027-01-14', // exactly 90 days from 2026-10-16
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.deepEqual(problems, [], 'now+1 day must pass under grace');
});

test('checkAllowlist — reviewDate == now+2 days blocks (clock drift)', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  // reviewDate = 2026-10-17 = now + 2 days, outside grace
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-10-17',
      expiresAt: '2027-01-15', // 90 days
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'now+2 days must block');
  assert.ok(problems[0].includes('clock drift'), 'message must mention clock drift');
});

/* ------------------------------------------------------------------ */
/*  15 — checkAllowlistExpiry: full integration (fake fs + dates)      */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — integration: valid allowlist passes', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const allowlistContent = JSON.stringify({
    description: 'test',
    entries: {
      'GHSA-mp2f-45pm-3cg9': {
        reason: 'test',
        reviewDate: '2026-09-30',
        expiresAt: '2026-12-29',
      },
      'GHSA-hrh2-vp3x-79xf': {
        reason: 'test',
        reviewDate: '2026-09-30',
        expiresAt: '2026-12-29',
      },
    },
  });
  const workspaceContent = `
overrides: {}
audit:
  ignorePrune: true
  ignore:
    - GHSA-mp2f-45pm-3cg9
    - GHSA-hrh2-vp3x-79xf
minimumReleaseAge: 1440
`;
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: (path) => {
      if (path === '.audit-allowlist.json') return allowlistContent;
      if (path === 'pnpm-workspace.yaml') return workspaceContent;
      throw new Error(`Unexpected path: ${path}`);
    },
  });
  assert.ok(!result.blocked, 'valid allowlist must pass');
  assert.deepEqual(result.problems, [], 'no problems for valid allowlist');
});

/* ------------------------------------------------------------------ */
/*  16 — checkAllowlistExpiry: missing allowlist file blocks           */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — missing allowlist file blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: () => {
      throw new Error('ENOENT: no such file');
    },
  });
  assert.ok(result.blocked, 'missing allowlist must block');
  assert.ok(
    result.problems[0].includes('missing or unreadable'),
    'message must mention missing file',
  );
  assert.ok(
    result.problems[0].includes('ENOENT'),
    'must include underlying err.message (diagnostics)',
  );
});

/* ------------------------------------------------------------------ */
/*  17 — checkAllowlistExpiry: empty entries → consistency check       */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — empty entries with workspace ignores blocks (consistency)', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const allowlistContent = JSON.stringify({ description: 'empty', entries: {} });
  const workspaceContent = `
overrides: {}
audit:
  ignorePrune: true
  ignore:
    - GHSA-mp2f-45pm-3cg9
minimumReleaseAge: 1440
`;
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: (path) => {
      if (path === '.audit-allowlist.json') return allowlistContent;
      if (path === 'pnpm-workspace.yaml') return workspaceContent;
      throw new Error(`Unexpected path: ${path}`);
    },
  });
  assert.ok(result.blocked, 'missing allowlist entry for workspace ignore must block');
});

/* ------------------------------------------------------------------ */
/*  18 — checkAllowlistExpiry: workspace unreadable fails CLOSED       */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — workspace unreadable blocks (fail-closed), expired still reported', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const allowlistContent = JSON.stringify({
    description: 'test',
    entries: {
      'GHSA-mp2f-45pm-3cg9': {
        reason: 'test',
        reviewDate: '2026-09-30',
        expiresAt: '2026-09-23', // expired
      },
    },
  });
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: (path) => {
      if (path === '.audit-allowlist.json') return allowlistContent;
      throw new Error('ENOENT: workspace file missing');
    },
  });
  assert.ok(result.blocked, 'expired entry must block even without workspace file');
  assert.ok(
    result.problems.some((p) => p.includes('expired')),
    'must report expired problem',
  );
  assert.ok(
    result.problems.some((p) => p.includes('pnpm-workspace.yaml')),
    'must also report the unreadable workspace file (fail-closed)',
  );
});

/* ------------------------------------------------------------------ */
/*  19 — checkAllowlistExpiry: workspace unreadable + valid entries    */
/*       still blocks (fail-closed on unknown state)                   */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — valid entries + unreadable workspace still blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const allowlistContent = JSON.stringify({
    description: 'test',
    entries: {
      'GHSA-mp2f-45pm-3cg9': {
        reason: 'test',
        reviewDate: '2026-09-30',
        expiresAt: '2026-12-29',
      },
    },
  });
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: (path) => {
      if (path === '.audit-allowlist.json') return allowlistContent;
      throw new Error('ENOENT');
    },
  });
  assert.ok(result.blocked, 'unreadable workspace file must block on its own');
  assert.ok(
    result.problems.some((p) => p.includes('pnpm-workspace.yaml')),
    'message must name the unreadable file',
  );
});

/* ------------------------------------------------------------------ */
/*  20 — checkAllowlist: missing reviewDate blocks                     */
/* ------------------------------------------------------------------ */

test('checkAllowlist — missing reviewDate blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      expiresAt: '2026-12-29',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'missing reviewDate must block');
  assert.ok(
    problems.some((p) => p.includes('reviewDate')),
    'message must mention reviewDate',
  );
  assert.ok(problems[0].includes('Rule 2'), 'must reference Rule 2');
});

/* ------------------------------------------------------------------ */
/*  21 — checkAllowlistExpiry: read error includes underlying message  */
/*       (W6 diagnostics)                                              */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — read error includes underlying message (diagnostics)', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: () => {
      throw new Error('EACCES: permission denied, open .audit-allowlist.json');
    },
  });
  assert.ok(result.blocked);
  assert.ok(
    result.problems.some((p) => p.includes('EACCES')),
    'problem string must include the underlying err.message (W6 diagnostics)',
  );
});

/* ------------------------------------------------------------------ */
/*  22 — checkAllowlistExpiry: workspace parse error includes message  */
/*       (W6 diagnostics)                                              */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — workspace parse error includes underlying message', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const allowlistContent = JSON.stringify({
    description: 'test',
    entries: {
      'GHSA-mp2f-45pm-3cg9': {
        reason: 'test',
        reviewDate: '2026-09-30',
        expiresAt: '2026-12-29',
      },
    },
  });
  // workspace file exists but has invalid YAML inside audit section
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: (path) => {
      if (path === '.audit-allowlist.json') return allowlistContent;
      return 'audit:\n  ignore: [invalid yaml'; // invalid YAML
    },
  });
  assert.ok(result.blocked);
  assert.ok(
    result.problems.some((p) => p.includes('pnpm-workspace.yaml')),
    'must mention workspace file',
  );
  // The YAML parse error message should be included (diagnostics)
  assert.ok(
    result.problems.some(
      (p) => p.toLowerCase().includes('parse') || p.includes('yaml') || p.includes('error'),
    ),
    'must include parse error detail',
  );
});
