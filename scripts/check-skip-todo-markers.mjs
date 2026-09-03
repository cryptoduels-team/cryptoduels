#!/usr/bin/env node
/**
 * Enforce AGENTS.md `.only` / `.skip` / `.todo` policy (F3-G2 taxonomy).
 *
 * - PROHIBITED: `it.only` / `describe.only` / `test.only` (always BLOCKER).
 * - PROHIBITED: standalone `describe.skip(...)` (use ternary service gate or remove).
 * - PROHIBITED: `it.todo(...)` without a preceding `// TODO-SPEC:` marker.
 * - PROHIBITED: `test.skip(true, ...)` without a preceding `// BLOCKED-BY:` marker.
 * - PROHIBITED: `it.skip('literal')` / `test.skip(\`literal\`)` — an
 *   unconditional skip with a string/template first argument (hidden dead
 *   test). Runtime conditions like `test.skip(isDown, ...)` are allowed.
 *
 * Markers must appear in the 5 lines immediately above the construct.
 *
 * Modes:
 *   - CLI without args: read staged test files via `git diff --cached`.
 *   - CLI with args: analyze the given paths (manual / CI mode).
 *
 * Exit code 0 if clean, 1 if any FAIL.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const MARKER_WINDOW = 5; // lines to look back when checking for TODO-SPEC / BLOCKED-BY

const TEST_FILE_PATTERN = /\.(test|spec)\.(ts|tsx|mjs|js|jsx)$/;

const COMMENT_LINE = /^\s*(?:\/\/|\*|\/\*)/;
const STRING_OR_TEMPLATE = /(["'`])(?:[^\\]|\\.)*?\1/g;

/**
 * Strip line-level comments and string literal contents to reduce false
 * positives where `it.only` etc. appear inside comments or docstrings.
 *
 * String/template blanking is delimiter-preserving: the quote characters are
 * kept and only the interior is blanked. That lets the checks distinguish a
 * real `test.skip('literal', ...)` (quote survives → flagged) from a `skip(`
 * call inside a string (interior blanked, `(` gone → ignored), while all
 * comment/whole-string false positives stay masked.
 */
function maskNonCode(line) {
  if (COMMENT_LINE.test(line)) return ''; // whole-line comment
  // mask inline strings/templates, keeping the delimiter (best-effort — sufficient for this policy)
  let masked = line.replace(
    STRING_OR_TEMPLATE,
    (m) => m[0] + ' '.repeat(m.length - 2) + m.at(-1),
  );
  // mask trailing `// ...` after code
  const inline = masked.indexOf('//');
  if (inline !== -1) masked = masked.slice(0, inline);
  return masked;
}

function hasMarkerInWindow(lines, idx, markerRegex) {
  const start = Math.max(0, idx - MARKER_WINDOW);
  for (let i = idx - 1; i >= start; i--) {
    if (markerRegex.test(lines[i])) return true;
  }
  return false;
}

/**
 * Marker-cluster lookback: when a marker covers a *cluster* of consecutive
 * `it.todo` / `test.skip(true)` constructs, only the first one in the run
 * gets the marker in its immediate 5-line window. This extends the search
 * upward through blank lines, comments, and other matching constructs of the
 * same family (controlled by `clusterContinuesRegex`) until a line of real
 * code is reached. If a marker is found before real code, the construct is
 * covered.
 */
function hasMarkerInCluster(lines, idx, markerRegex, clusterContinuesRegex) {
  // First check the immediate 5-line window — covers the leader of a cluster.
  if (hasMarkerInWindow(lines, idx, markerRegex)) return true;
  // Then walk backwards through cluster siblings (other todo/skip(true) calls,
  // their argument lines, blank lines, and comment lines) and stop at real code.
  for (let i = idx - 1; i >= 0; i--) {
    const raw = lines[i];
    if (markerRegex.test(raw)) return true;
    const trimmed = raw.trim();
    if (trimmed === '') continue;
    if (COMMENT_LINE.test(raw)) continue;
    // Inside a multi-line construct call (open paren / closing paren / arg-string).
    if (clusterContinuesRegex.test(raw)) continue;
    // Anything else is real code — stop the lookback.
    return false;
  }
  return false;
}

// Lines that are part of a cluster of consecutive it.todo / test.skip(true) calls:
// the construct call itself, its arguments split across lines, and its closing
// paren / semicolon. Match by checking that the line does NOT introduce new
// scope (functions, declarations) — we recognise the few shapes the construct
// can take.
const CLUSTER_LINE_TODO = /\b(?:it|test)\.todo\s*\(|^\s*['"`]|^\s*\)\s*;?\s*$|^\s*,\s*$/;
const CLUSTER_LINE_SKIP_TRUE =
  /\b(?:it|test)\.skip\s*\(\s*true\b|^\s*['"`]|^\s*\)\s*;?\s*$|^\s*,\s*$/;

/**
 * @param {string} content  Full source text.
 * @param {string} path     Path to the file being analyzed.
 * @returns {Array<{path: string, line: number, severity: 'fail', code: string, message: string}>}
 */
export function analyzeFile(content, path) {
  const lines = content.split(/\r?\n/);
  const issues = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const code = maskNonCode(raw);

    // .only — always FAIL.
    if (/\b(?:it|test|describe)\.only\b/.test(code)) {
      issues.push({
        path,
        line: i + 1,
        severity: 'fail',
        code: 'only-permanent',
        message: '.only is forbidden in committed tests — it silences the rest of the suite.',
      });
      continue;
    }

    // describe.skip — allowed ONLY as part of a ternary (service gate).
    // Heuristic: if the line (or the masked code) contains `describe.skip` AND
    // does NOT show a `?` before it OR the line is not the tail of a ternary,
    // it is standalone.
    if (/\bdescribe\.skip\b/.test(code)) {
      const isTernaryTail = isPartOfDescribeSkipTernary(lines, i, code);
      if (!isTernaryTail) {
        issues.push({
          path,
          line: i + 1,
          severity: 'fail',
          code: 'describe-skip-standalone',
          message:
            'Standalone describe.skip is forbidden. Use a `cond ? describe : describe.skip` service gate or remove the block.',
        });
        continue;
      }
    }

    // it.todo — requires // TODO-SPEC: marker in the 5 preceding lines OR
    // anywhere in the marker-cluster lookback (covers consecutive it.todo blocks
    // sharing a single marker above the leader).
    if (/\b(?:it|test)\.todo\s*\(/.test(code)) {
      if (!hasMarkerInCluster(lines, i, /\/\/\s*TODO-SPEC:/i, CLUSTER_LINE_TODO)) {
        issues.push({
          path,
          line: i + 1,
          severity: 'fail',
          code: 'todo-missing-marker',
          message:
            'it.todo / test.todo requires a `// TODO-SPEC: <context>` comment in the immediate 5 lines or in the comment block above the cluster.',
        });
      }
      continue;
    }

    // test.skip(true, ...) — requires // BLOCKED-BY: marker (same cluster logic).
    if (/\b(?:it|test)\.skip\s*\(\s*true\b/.test(code)) {
      if (!hasMarkerInCluster(lines, i, /\/\/\s*BLOCKED-BY:/i, CLUSTER_LINE_SKIP_TRUE)) {
        issues.push({
          path,
          line: i + 1,
          severity: 'fail',
          code: 'skip-true-missing-marker',
          message:
            'test.skip(true, ...) requires a `// BLOCKED-BY: <issue> — alt coverage: <path>` comment in the immediate 5 lines or above the cluster.',
        });
      }
    }
    // it.skip('literal') / test.skip(`literal`) — unconditional skip: a dead
    // test with no runtime gate. Checked after skip(true) (patterns are
    // disjoint — a `true` first arg cannot also be a quote). Permitted forms:
    // a runtime condition `test.skip(<condition>, ...)` or a documented
    // `// BLOCKED-BY:` marker with `test.skip(true, ...)`.
    else if (/\b(?:it|test)\.skip\s*\(\s*['"`]/.test(code)) {
      issues.push({
        path,
        line: i + 1,
        severity: 'fail',
        code: 'skip-unconditional',
        message:
          "Unconditional it.skip('...') / test.skip(`...`) is forbidden. Skip on a runtime condition — test.skip(<condition>, ...) — or use a `// BLOCKED-BY: <issue> — alt coverage: <path>` marker with test.skip(true, ...).",
      });
    }
    // test.skip(<non-literal-expr>, ...) is the runtime conditional form and is OK.
  }

  return issues;
}

/**
 * `describe.skip` can appear as the right branch of a ternary that selects
 * between `describe` and `describe.skip` based on a service availability flag,
 * e.g. `const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;`.
 * That construct is allowed. Detect it by scanning backward from the
 * `describe.skip` occurrence: if we see a `?` before a `:` on the same logical
 * statement, it is a ternary.
 */
function isPartOfDescribeSkipTernary(lines, idx, codeLine) {
  // Quick same-line check.
  const sameLine = codeLine.replace(/\bdescribe\.skip\b.*$/, '');
  if (/[?]\s*describe\s*$/.test(sameLine.trim()) || /[?][^:]*:[^:]*$/.test(sameLine)) {
    return true;
  }
  // Multi-line ternary: scan up to 3 previous masked lines for `?` and `:` markers.
  let combined = sameLine;
  for (let j = idx - 1; j >= Math.max(0, idx - 3); j--) {
    combined = `${maskNonCode(lines[j])}\n${combined}`;
    if (/\?[\s\S]*:[\s\S]*$/.test(combined) && /\?\s*describe\b/.test(combined)) {
      return true;
    }
  }
  return false;
}

// ─── CLI ────────────────────────────────────────────────────────────────

function listStagedTestFiles() {
  const out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM'], {
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && TEST_FILE_PATTERN.test(p));
}

function formatIssue(issue) {
  return `${issue.path}:${issue.line}  [${issue.code}]  ${issue.message}`;
}

function main() {
  const argv = process.argv.slice(2);
  const paths =
    argv.length > 0 ? argv.filter((p) => TEST_FILE_PATTERN.test(p)) : listStagedTestFiles();

  if (paths.length === 0) {
    return 0; // nothing to check
  }

  const failures = [];
  for (const p of paths) {
    let content;
    try {
      content = readFileSync(p, 'utf8');
    } catch {
      // file may have been deleted between staging and read — skip
      continue;
    }
    failures.push(...analyzeFile(content, p));
  }

  if (failures.length === 0) {
    return 0;
  }

  console.error('\nskip/todo/only policy violations:');
  for (const issue of failures) {
    console.error(`  ${formatIssue(issue)}`);
  }
  console.error(
    `\n${failures.length} violation(s) found. See AGENTS.md \`.only/.skip/.todo policy\` for the rules.`,
  );
  return 1;
}

// Node ESM main-module check: run main() only when invoked directly,
// not when imported by the test file.
if (process.argv[1] && process.argv[1].endsWith('check-skip-todo-markers.mjs')) {
  process.exit(main());
}
