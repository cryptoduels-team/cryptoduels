/**
 * Audit-allowlist expiry gate: block commits where the security-allowlist
 * violates policy.  Enforces ENISA "Risk Acceptance & Exceptions policy"
 * (Secure by Design and Default Playbook v0.4 draft, 2026) and CISA
 * "Defense in Depth" (documenting any exceptions to security policy).
 *
 * Exit 0 = allow, exit 1 = block (expiry / consistency violation).
 *
 * This script is designed for testability:
 *   - extractWorkspaceIgnores(yamlText)     -> pure
 *   - checkAllowlist({ entries, now })      -> pure  (per-entry expiry)
 *   - checkConsistency({ allowlistGhsas, workspaceGhsas }) -> pure
 *   - checkAllowlistExpiry(opts) accepts injectable `readFileSyncFn` and
 *     `now` so tests can exercise every branch without touching disk.
 *
 * Fail-closed policy:  a missing or unreadable `.audit-allowlist.json` OR
 * `pnpm-workspace.yaml` is a BLOCK — both files are tracked in the repo, so
 * their absence means policy was accidentally dropped or corrupted.  This is
 * consistent with the repo's security-gate philosophy (fail closed on unknown
 * state).
 *
 * Design note — date comparison:  all dates are compared as `YYYY-MM-DD`
 * strings (lexicographic) to avoid timezone drift.  "Today" is the UTC date
 * (`toISOString`): a single canonical timezone for contributors and CI
 * spread across machines — clock drift is the vulnerability we are closing.
 */

import { pathToFileURL } from 'node:url';

/* ------------------------------------------------------------------ */
/*  Pure helpers (testable without disk / network)                      */
/* ------------------------------------------------------------------ */

/**
 * Extract GHSA identifiers from the `audit: > ignore:` section of
 * pnpm-workspace.yaml text.  Uses a regex because a full YAML parser
 * would add a heavy dependency for what is essentially a simple scan
 * of the pre-commit gate context (no nested structures needed).
 *
 * @param {string} text - raw file content of pnpm-workspace.yaml
 * @returns {string[]} e.g. ['GHSA-mp2f-45pm-3cg9', ...]
 */
function extractWorkspaceIgnores(text) {
  const result = [];
  const lines = String(text ?? '').split('\n');
  let inAuditSection = false;
  let auditIndent = 0;
  for (const raw of lines) {
    // Detect indentation level from leading whitespace.
    const leadingSpaces = raw.match(/^\s*/)?.[0]?.length ?? 0;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Enter the audit section when we see a top-level "audit:" key.
    if (!inAuditSection && /^(audit:|audit\s*:)/.test(trimmed)) {
      inAuditSection = true;
      auditIndent = leadingSpaces;
      continue;
    }
    // Exit the section when we hit a top-level key (same or lesser indent)
    // that is not a list item and not a child of audit (like "ignore:").
    if (
      inAuditSection &&
      leadingSpaces <= auditIndent &&
      /^[a-zA-Z]/.test(trimmed) &&
      !trimmed.startsWith('-')
    ) {
      inAuditSection = false;
      continue;
    }
    if (inAuditSection) {
      const m = trimmed.match(/^-+\s*(GHSA-[A-Za-z0-9-]+)/);
      if (m) result.push(m[1]);
    }
  }
  return result;
}

/**
 * Validate each allowlist entry for expiry compliance.
 *
 * Rules:
 *   1. expiresAt must exist and be a valid YYYY-MM-DD date.
 *   2. expiresAt must not be before today (expired).
 *   3. reviewDate must exist and be a valid YYYY-MM-DD date.
 *   4. reviewDate must not be after today (future-dated clock drift).
 *
 * Dates are compared as strings (YYYY-MM-DD lexicographic) to avoid
 * timezone drift — the whole point of this gate.
 *
 * @param {{ [key: string]: { reason?: string, reviewDate?: string, expiresAt?: string } }} entries
 * @param {string} now - ISO date string YYYY-MM-DD
 * @returns {string[]} problem messages (empty = all clean)
 */
function checkAllowlist({ entries, now }) {
  const problems = [];
  for (const [ghsa, entry] of Object.entries(entries)) {
    // Rule 1: expiresAt must exist and be valid YYYY-MM-DD.
    const expiresAt = entry.expiresAt;
    if (!expiresAt || typeof expiresAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
      problems.push(
        `${ghsa}: missing or invalid expiresAt — add a YYYY-MM-DD date 90 days after reviewDate, then run pnpm audit --fix so ignorePrune can track it.`,
      );
      continue; // skip further checks if expiresAt is missing.
    }
    // Rule 2: expiresAt must not be before today (expired).
    if (expiresAt < now) {
      problems.push(
        `${ghsa}: expired (${expiresAt} < ${now}) — re-review the advisory.  If still unfixed, update reviewDate and expiresAt to today+90d; otherwise remove the entry and run \`pnpm audit --fix\` so ignorePrune drops it.`,
      );
      continue;
    }
    // Rule 3: reviewDate must exist and be a valid YYYY-MM-DD date.
    const reviewDate = entry.reviewDate;
    if (!reviewDate || typeof reviewDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(reviewDate)) {
      problems.push(
        `${ghsa}: missing or invalid reviewDate — record the actual review date as YYYY-MM-DD (the 90-day expiry is computed from it).`,
      );
    } else if (reviewDate > now) {
      // Rule 4: reviewDate must not be after today (clock drift).
      problems.push(
        `${ghsa}: future-dated reviewDate (${reviewDate} > ${now}) — clock drift detected.  Set reviewDate to today or earlier to reflect the actual review date.`,
      );
    }
  }
  return problems;
}

/**
 * Cross-check allowlist GHSAs against pnpm-workspace.yaml audit.ignore.
 *
 * Rule 4: every GHSA in audit.ignore must have an allowlist entry (undocumented tolerance).
 * Rule 5: every allowlist entry's GHSA must appear in audit.ignore (orphaned entry).
 *
 * @param {{ allowlistGhsas: string[], workspaceGhsas: string[] }} params
 * @returns {string[]} problem messages (empty = consistent)
 */
function checkConsistency({ allowlistGhsas, workspaceGhsas }) {
  const problems = [];
  const allowlistSet = new Set(allowlistGhsas);
  const workspaceSet = new Set(workspaceGhsas);

  // Rule 4: workspace ignores without allowlist entries.
  for (const ghsa of workspaceGhsas) {
    if (!allowlistSet.has(ghsa)) {
      problems.push(
        `${ghsa}: listed in pnpm-workspace.yaml audit:ignore but has no allowlist entry — add a reason, reviewDate, and expiresAt to .audit-allowlist.json/entries.`,
      );
    }
  }

  // Rule 5: allowlist entries without workspace ignores.
  for (const ghsa of allowlistGhsas) {
    if (!workspaceSet.has(ghsa)) {
      problems.push(
        `${ghsa}: in .audit-allowlist.json/entries but NOT in pnpm-workspace.yaml audit:ignore — remove from allowlist or add the ignore line to pnpm-workspace.yaml.`,
      );
    }
  }

  return problems;
}

/* ------------------------------------------------------------------ */
/*  CLI helper                                                         */
/* ------------------------------------------------------------------ */

/** Compare import.meta.url against the CLI path, handling Windows */
function isMainModule(importMetaUrl, argvPath) {
  if (!argvPath) return false;
  return importMetaUrl === pathToFileURL(argvPath.replace(/\\/g, '/')).href;
}

/* ------------------------------------------------------------------ */
/*  Entrypoint (pure or CLI)                                           */
/* ------------------------------------------------------------------ */

/**
 * Check allowlist expiry and consistency.
 *
 * @param {object} opts
 * @param {string} [opts.allowlistPath] - relative path to .audit-allowlist.json (default: .audit-allowlist.json)
 * @param {string} [opts.workspacePath] - relative path to pnpm-workspace.yaml (default: pnpm-workspace.yaml)
 * @param {string} [opts.now] - YYYY-MM-DD date for comparison (default: today's UTC date)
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

  // Default now to today (UTC date — canonical timezone for the repo).
  const today = now ?? new Date().toISOString().slice(0, 10);

  // Determine the file reader: use injected fn, or read from disk.
  const readFile = readFileSyncFn || (await import('node:fs')).readFileSync.bind(null);

  const problems = [];

  // ---- Read allowlist ----
  let allowlistData;
  try {
    const raw = String(readFile(allowlistPath, 'utf8'));
    allowlistData = JSON.parse(raw);
  } catch (_err) {
    // Fail-closed: tracked file is missing/corrupt → BLOCK.
    return {
      blocked: true,
      problems: [
        '.audit-allowlist.json is missing or unreadable — policy file must be tracked and valid.',
      ],
    };
  }

  const entries = allowlistData.entries || {};

  // Per-entry expiry checks (rules 1-3).
  problems.push(...checkAllowlist({ entries, now: today }));

  // ---- Read workspace audit.ignore ----
  let workspaceIgnores;
  try {
    const wsRaw = String(readFile(workspacePath, 'utf8'));
    workspaceIgnores = extractWorkspaceIgnores(wsRaw);
  } catch {
    // Fail-closed (same as the allowlist): pnpm-workspace.yaml is tracked,
    // so an unreadable file means broken state — block and keep any
    // per-entry problems already collected above.
    problems.push(
      'pnpm-workspace.yaml is missing or unreadable — cannot verify audit.ignore consistency (fail-closed).',
    );
    return { blocked: true, problems };
  }

  const allowlistGhsas = Object.keys(entries);
  problems.push(...checkConsistency({ allowlistGhsas, workspaceGhsas: workspaceIgnores }));

  return { blocked: problems.length > 0, problems };
}

/* ------------------------------------------------------------------ */
/*  CLI execution                                                      */
/* ------------------------------------------------------------------ */

if (isMainModule(import.meta.url, process.argv[1])) {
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
/*  Exports for testing                                                */
/* ------------------------------------------------------------------ */

export {
  checkAllowlist,
  checkAllowlistExpiry,
  checkConsistency,
  extractWorkspaceIgnores,
  isMainModule,
};
