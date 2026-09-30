/**
 * Tests for scripts/hooks/check-allowlist-expiry.mjs — audit-allowlist expiry gate.
 *
 * All tests are pure (no disk, no network) except where explicitly
 * injecting fake data.  Run via:
 *
 *   node --test scripts/hooks/check-allowlist-expiry.test.mjs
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
});

/* ------------------------------------------------------------------ */
/*  3 — checkAllowlist: invalid expiresAt → block                      */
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
/* ------------------------------------------------------------------ */

test('checkAllowlist — future reviewDate blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-12-29',
      expiresAt: '2027-03-28',
    },
  };
  const problems = checkAllowlist({ entries, now: '2026-10-15' });
  assert.ok(problems.length >= 1, 'future reviewDate must block');
  assert.ok(
    problems[0].includes('future-dated reviewDate') || problems[0].includes('clock drift'),
    'message must mention clock drift',
  );
});

/* ------------------------------------------------------------------ */
/*  6 — checkAllowlist: expiresAt === today → NOT expired              */
/* ------------------------------------------------------------------ */

test('checkAllowlist — expiresAt === today is NOT expired', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlist } = m;
  const entries = {
    'GHSA-mp2f-45pm-3cg9': {
      reason: 'test',
      reviewDate: '2026-09-30',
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
/*  10 — extractWorkspaceIgnores: parses audit.ignore correctly        */
/* ------------------------------------------------------------------ */

test('extractWorkspaceIgnores — extracts GHSA lines under audit:ignore', async () => {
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
/*  11 — extractWorkspaceIgnores: ignores GHSA outside audit section   */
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
/*  12 — isMainModule: Windows path matching                           */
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
/*  13 — checkAllowlistExpiry: full integration (fake fs + dates)      */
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
/*  14 — checkAllowlistExpiry: missing allowlist file blocks           */
/* ------------------------------------------------------------------ */

test('checkAllowlistExpiry — missing allowlist file blocks', async () => {
  const m = await import('./check-allowlist-expiry.mjs');
  const { checkAllowlistExpiry } = m;
  const result = await checkAllowlistExpiry({
    now: '2026-10-15',
    readFileSyncFn: () => {
      throw new Error('ENOENT');
    },
  });
  assert.ok(result.blocked, 'missing allowlist must block');
  assert.ok(
    result.problems[0].includes('missing or unreadable'),
    'message must mention missing file',
  );
});

/* ------------------------------------------------------------------ */
/*  15 — checkAllowlistExpiry: empty entries → still checks consistency */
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
/*  16 — checkAllowlistExpiry: workspace unreadable fails CLOSED       */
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
/*  17 — checkAllowlistExpiry: workspace unreadable + valid entries    */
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
/*  18 — checkAllowlist: missing reviewDate blocks                     */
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
});
