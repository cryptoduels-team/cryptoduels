/**
 * Audit-allowlist expiry gate: block commits where the security-allowlist
 * violates policy.  Enforces ENISA "Risk Acceptance & Exceptions policy"
 * (Secure by Design and Default Playbook v0.4 draft, 2026) and CISA
 * "Defense in Depth" (documenting any exceptions to security policy).
 *
 * Exit 0 = allow, exit 1 = block (expiry / consistency violation).
 *
 * ── Rule table ──────────────────────────────────────────────────────
 * checkAllowlist (per entry):
 *   Rule 1 — expiresAt is a real calendar date (shape + UTC round-trip).
 *   Rule 2 — reviewDate is a real calendar date (shape + UTC round-trip).
 *   Rule 5 — reviewDate ≤ today UTC + 1 day (author calendar-day grace).
 *   Rule 3 — expiresAt − reviewDate is exactly 90 days (UTC midnight).
 *   Rule 4 — expiresAt ≥ today UTC (not expired).
 *
 * checkConsistency (cross-file):
 *   Rule 6 — every GHSA in workspace audit.ignore has an allowlist entry.
 *   Rule 7 — every allowlist entry GHSA is in workspace audit.ignore.
 * ─────────────────────────────────────────────────────────────────────
 *
 * Fail-closed:  a missing / unreadable file or a parse error → block,
 * with the underlying err.message included in the problem string.
 *
 * Design note — date comparison:  all dates are compared as YYYY-MM-DD
 * strings (lexicographic) to avoid timezone drift.  "Today" is the UTC date
 * (Date.toISOString().slice(0,10)).  See MDN Date —
 * https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Date
 * (Date.UTC + UTC getters give the canonical calendar round-trip).
 *
 * yaml parsing:  static import 'yaml' means running without node_modules
 * fails at module load → non-zero exit in the pre-commit hook → fail-closed.
 *
 * Testable:  pure helpers (checkAllowlist, checkConsistency, extractWorkspaceIgnores)
 * accept parameters and return values.  runCli is exported so tests can invoke
 * it with injected import.meta.url / process.argv[1] shims.
 */

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import YAML from 'yaml';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const realpathSyncNative = realpathSync.native;

/**
 * Return true when s is a real calendar date — not just a shape match.
 * Uses Date.UTC + UTC getters: a date built from UTC values must read back
 * the same y/m/d or the input was invalid (MDN Date, 2025-12-08).
 */
function isValidCalendarDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

/** Milliseconds since epoch for a YYYY-MM-DD UTC midnight. */
function dayMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getTime();
}

/** Add n calendar days to a YYYY-MM-DD string (UTC midnight arithmetic). */
function addDays(dateStr, n) {
  const dt = new Date(dayMs(dateStr));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/*  extractWorkspaceIgnores — real YAML parser (replaces regex)        */
/* ------------------------------------------------------------------ */

/**
 * Extract GHSA identifiers from the audit.ignore key of a
 * pnpm-workspace.yaml document — parses the actual YAML, not regex.
 *
 * - YAML.parse(text) → doc?.audit?.ignore
 * - undefined/null → [] (no audit section = no ignores)
 * - non-array → throw
 * - each entry: coerce to string, validate GHSA format; malformed → throw
 *
 * @param {string} text - raw file content
 * @returns {string[]} list of valid GHSA IDs (empty when no audit section)
 * @throws {Error} on invalid YAML, non-array, or malformed GHSA ids
 */
function extractWorkspaceIgnores(text) {
  const doc = YAML.parse(text);
  if (!doc || typeof doc !== 'object') return [];

  const raw = doc.audit?.ignore;
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error('audit.ignore must be a list of GHSA ids');
  }

  return raw.map((entry) => {
    const s = String(entry);
    if (!/^GHSA-[A-Za-z0-9-]+$/.test(s)) {
      throw new Error(`audit.ignore contains invalid GHSA id: "${s}"`);
    }
    return s;
  });
}

/* ------------------------------------------------------------------ */
/*  checkAllowlist  (Rules 1-5, enforcement order 1→2→5→3→4)           */
/* ------------------------------------------------------------------ */

/**
 * Validate each allowlist entry for expiry compliance.
 *
 * Enforcement order within this function:
 *   1. Rule 1  — expiresAt calendar-valid
 *   2. Rule 2  — reviewDate calendar-valid
 *   3. Rule 5  — not future-dated (before interval so clock drift reports first)
 *   4. Rule 3  — exactly 90-day interval  (before expired so expired reports first for consistent-then-expired)
 *   5. Rule 4  — not expired
 *
 * @param {{ [key: string]: { reason?: string, reviewDate?: string, expiresAt?: string } }} entries
 * @param {string} now - UTC date string YYYY-MM-DD
 * @returns {string[]} problem messages (empty = all clean)
 */
function checkAllowlist({ entries, now }) {
  const problems = [];
  for (const [ghsa, entry] of Object.entries(entries)) {
    // Rule 1 — expiresAt calendar-valid
    if (!entry.expiresAt || !isValidCalendarDate(entry.expiresAt)) {
      problems.push(
        `${ghsa}: missing or invalid expiresAt (Rule 1) — add a YYYY-MM-DD date 90 days after reviewDate, then run \`pnpm audit --fix\` so ignorePrune can track it.`,
      );
      continue;
    }

    // Rule 2 — reviewDate calendar-valid
    if (!entry.reviewDate || !isValidCalendarDate(entry.reviewDate)) {
      problems.push(
        `${ghsa}: missing or invalid reviewDate (Rule 2) — record the actual review date as YYYY-MM-DD (the 90-day expiry is computed from it).`,
      );
      continue;
    }

    // Rule 5 — reviewDate ≤ now + 1 day (author calendar-day grace)
    // A date-only YYYY-MM-DD has no timezone; the author writes their LOCAL
    // calendar day while "now" is the UTC day, so reviewDate == now+1 day can
    // be legitimate.  Block only when reviewDate > now + 1 day (clock drift).
    const maxReviewDate = addDays(now, 1);
    if (entry.reviewDate > maxReviewDate) {
      problems.push(
        `${ghsa}: future-dated reviewDate (${entry.reviewDate} > ${maxReviewDate}) — clock drift detected.  Set reviewDate to today or earlier (the 1-day grace covers the author writing their local calendar day ahead of UTC).`,
      );
    }

    // Rule 3 — exactly 90-day interval (UTC midnight arithmetic)
    const diffDays = (dayMs(entry.expiresAt) - dayMs(entry.reviewDate)) / 86400000;
    if (diffDays !== 90) {
      const expectedExpiresAt = addDays(entry.reviewDate, 90);
      problems.push(
        `${ghsa}: interval is ${diffDays} days, not exactly 90 (Rule 3). Expected expiresAt: ${expectedExpiresAt}. Update expiresAt, or re-review and reset both dates.`,
      );
    }

    // Rule 4 — not expired (expiresAt ≥ now)
    if (entry.expiresAt < now) {
      problems.push(
        `${ghsa}: expired (${entry.expiresAt} < ${now}) — re-review the advisory.  If still unfixed, update reviewDate and expiresAt to today+90d; otherwise remove the entry and run \`pnpm audit --fix\` so ignorePrune drops it.`,
      );
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/*  checkConsistency  (Rules 6-7)                                      */
/* ------------------------------------------------------------------ */

/**
 * Cross-check allowlist GHSAs against pnpm-workspace.yaml audit.ignore.
 *
 * @param {{ allowlistGhsas: string[], workspaceGhsas: string[] }} params
 * @returns {string[]} problem messages (empty = consistent)
 */
function checkConsistency({ allowlistGhsas, workspaceGhsas }) {
  const problems = [];
  const allowlistSet = new Set(allowlistGhsas);
  const workspaceSet = new Set(workspaceGhsas);

  // Rule 6 — workspace ignores without allowlist entries
  for (const ghsa of workspaceGhsas) {
    if (!allowlistSet.has(ghsa)) {
      problems.push(
        `${ghsa}: listed in pnpm-workspace.yaml audit:ignore but has no allowlist entry (Rule 6) — add a reason, reviewDate, and expiresAt to .audit-allowlist.json/entries.`,
      );
    }
  }

  // Rule 7 — allowlist entries without workspace ignores
  for (const ghsa of allowlistGhsas) {
    if (!workspaceSet.has(ghsa)) {
      problems.push(
        `${ghsa}: in .audit-allowlist.json/entries but NOT in pnpm-workspace.yaml audit:ignore (Rule 7) — remove from allowlist or add the ignore line to pnpm-workspace.yaml.`,
      );
    }
  }

  return problems;
}

/* ------------------------------------------------------------------ */
/*  isMainModule  (pure, realpath-aware)                               */
/* ------------------------------------------------------------------ */

/**
 * Check whether the current process.argv[1] matches this module.
 * Normalizes argvPath through realpathSync.native so symlinked invocations
 * resolve correctly.  Falls back to the raw path when realpath throws.
 *
 * @param {string} importMetaUrl - this module's import.meta.url
 * @param {string} argvPath - process.argv[1]
 * @param {{ realpathFn?: typeof realpathSyncNative }} opts - injectable for tests
 * @returns {boolean}
 */
function isMainModule(importMetaUrl, argvPath, { realpathFn } = {}) {
  if (!argvPath) return false;
  const rp = realpathFn ?? realpathSyncNative;
  let resolved;
  try {
    resolved = rp(argvPath).replace(/\\/g, '/');
  } catch {
    resolved = argvPath.replace(/\\/g, '/');
  }
  return importMetaUrl === pathToFileURL(resolved).href;
}

/* ------------------------------------------------------------------ */
/*  shouldRunCli  (pure decision helper)                               */
/* ------------------------------------------------------------------ */

/**
 * Pure decision: should this invocation execute the CLI logic?
 * Returns true when the URL matches or the basename (normalized) is correct,
 * false when the module is merely imported by another file (tests).
 *
 * @param {string} importMetaUrl - this module's import.meta.url
 * @param {string} argvPath - process.argv[1]
 * @returns {boolean}
 */
function shouldRunCli(importMetaUrl, argvPath) {
  if (!argvPath) return false;
  if (isMainModule(importMetaUrl, argvPath)) return true;
  // Basename fallback: URL comparison can fail on path-normalization quirks;
  // if the basename matches we still run (fail-closed).
  const basename = argvPath.replace(/\\/g, '/').split('/').pop();
  return basename === 'check-allowlist-expiry.mjs';
}

/* ------------------------------------------------------------------ */
/*  checkAllowlistExpiry  (full pipeline)                              */
/* ------------------------------------------------------------------ */

/**
 * Check allowlist expiry and consistency.
 *
 * @param {object} opts
 * @param {string} [opts.allowlistPath] - relative path to .audit-allowlist.json
 * @param {string} [opts.workspacePath] - relative path to pnpm-workspace.yaml
 * @param {string} [opts.now] - YYYY-MM-DD date for comparison (default: today UTC)
 * @param {(path: string) => string} [opts.readFileSyncFn] - file reader for test injection
 * @returns {{ blocked: boolean, problems: string[] }}
 */
async function checkAllowlistExpiry(opts) {
  const {
    allowlistPath = '.audit-allowlist.json',
    workspacePath = 'pnpm-workspace.yaml',
    now,
    readFileSyncFn,
  } = opts || {};

  const today = now ?? new Date().toISOString().slice(0, 10);
  const readFile = readFileSyncFn || (await import('node:fs')).readFileSync.bind(null);

  const problems = [];

  // ---- Read allowlist ----
  let allowlistData;
  try {
    const raw = String(readFile(allowlistPath, 'utf8'));
    allowlistData = JSON.parse(raw);
  } catch (err) {
    // Fail-closed: tracked file is missing/corrupt → BLOCK, include err.message.
    return {
      blocked: true,
      problems: [
        `.audit-allowlist.json is missing or unreadable — ${err.message}. Policy file must be tracked and valid.`,
      ],
    };
  }

  const entries = allowlistData.entries || {};
  problems.push(...checkAllowlist({ entries, now: today }));

  // ---- Read workspace audit.ignore ----
  let workspaceIgnores;
  try {
    const wsRaw = String(readFile(workspacePath, 'utf8'));
    workspaceIgnores = extractWorkspaceIgnores(wsRaw);
  } catch (err) {
    // Fail-closed: pnpm-workspace.yaml is tracked, so unreadable means broken.
    // Keep per-entry problems already collected above.
    problems.push(
      `pnpm-workspace.yaml is missing or unreadable — ${err.message}. Cannot verify audit.ignore consistency (fail-closed).`,
    );
    return { blocked: true, problems };
  }

  const allowlistGhsas = Object.keys(entries);
  problems.push(...checkConsistency({ allowlistGhsas, workspaceGhsas: workspaceIgnores }));

  return { blocked: problems.length > 0, problems };
}

/* ------------------------------------------------------------------ */
/*  runCli  (CLI entrypoint, side effects)                             */
/* ------------------------------------------------------------------ */

/**
 * Run the CLI logic when the module is the main entrypoint.
 *
 * - When directly invoked: `node scripts/hooks/check-allowlist-expiry.mjs`
 *   → runs checkAllowlistExpiry → prints problems → exits 0 or 1.
 * - When imported by tests: process.argv[1] ≠ this file → silent no-op.
 * - Basename fallback: if URL match fails but basename matches, still runs
 *   with a one-line stderr note (fail-closed).
 *
 * @param {string} [importMetaUrl] - defaults to this module's import.meta.url
 * @param {string} [argvPath] - defaults to process.argv[1]
 */
export async function runCli(importMetaUrl = import.meta.url, argvPath = process.argv[1]) {
  if (!shouldRunCli(importMetaUrl, argvPath)) return;

  // Print basename-fallback warning when URL match failed
  if (argvPath && !isMainModule(importMetaUrl, argvPath)) {
    process.stderr.write('WARN: URL match failed; running by basename fallback\n');
  }

  const result = await checkAllowlistExpiry({});

  for (const p of result.problems) {
    console.error(`BLOCK: ${p}`);
  }

  if (result.blocked) {
    console.error(
      '\nAudit-allowlist expiry gate: one or more entries violate policy. Fix as instructed above before committing.',
    );
    process.exit(1);
  }

  console.error('Audit-allowlist expiry gate: all entries valid.');
  process.exit(0);
}

/* ------------------------------------------------------------------ */
/*  CLI execution (module-level, guarded by shouldRunCli)              */
/* ------------------------------------------------------------------ */

await runCli();

/* ------------------------------------------------------------------ */
/*  Exports for testing                                                */
/* ------------------------------------------------------------------ */

export {
  checkAllowlist,
  checkAllowlistExpiry,
  checkConsistency,
  extractWorkspaceIgnores,
  isMainModule,
  shouldRunCli,
};
