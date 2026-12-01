// check-verify-reports.mjs — format gate for .pi/automations/verify-reports/*.md
//
// The verify-reports are the ledger later review rounds (R2/R4-K) and the
// weekly verify-skills runs consume. Two format defects corrupt that ledger
// without any gate noticing:
//
//   1. The same rule id marked `[x]` (resolved) AND `[ ]` (open) in the same
//      file. A consumer that dedupes by rule id silently drops the open case
//      (found 2026-12-01 in verify-blockchain: solidity-ronin/custom-errors).
//   2. A body citing more than one run date without a provenance marker on its
//      summary table (found 2026-12-01 in verify-security: 2026-11-17 content
//      with 2026-12-01 gates appended, columns unlabeled).
//
// Exit codes: 0 ok, 1 findings, 2 usage/configuration error.
//
// Exemption syntax (both markers must sit on the checkbox's own line):
//   - [x] `skill/rule` <!-- vr: scope=caso-setOracleKey -->   (separate case)
//   - [x] `skill/rule` <!-- vr: same-case -->                 (same finding)
// A `[x]` line annotated with `vr: scope=` or `vr: same-case` does not clash
// with the open `[ ]` of the same id: the closed entry documents a different
// case of the same rule, not the open one.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const REPORTS_DIR = '.pi/automations/verify-reports';

/** @returns {string[]} report file paths, POSIX-style relative to cwd */
export function listReports(dir = REPORTS_DIR) {
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .sort()
      .map((f) => `${dir}/${f}`);
  } catch {
    return [];
  }
}

/**
 * Extract checkbox items: `{ checked, id, line, lineNo, exempt }`.
 * Id is the first `backtick-quoted a/b` token after the checkbox marker.
 */
export function parseCheckboxes(content) {
  const items = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^- \[([ xX])\] `([^`]+)`/.exec(lines[i]);
    if (!m) continue;
    items.push({
      checked: m[1] !== ' ',
      id: m[2],
      lineNo: i + 1,
      line: lines[i],
      exempt: /<!--\s*vr:\s*(scope|same-case)\b/.test(lines[i]),
    });
  }
  return items;
}

/**
 * Rule 1 — a rule id cannot be both [x] and [ ] in one report unless the [x]
 * carries a `vr: scope=` / `vr: same-case` exemption (a different case of the
 * same rule) or sits in a "Traspasado" (carried-over) section: carried-over
 * rows are history from a previous run by format, so they cannot close an
 * open finding of the current run.
 * @returns {{id: string, openLine: number, closedLine: number}[]}
 */
export function findDualStates(content) {
  const items = parseCheckboxes(content);
  // Lines of `## Traspasado ...` section headers — history rows, out of scope.
  const carriedLines = new Set();
  let inCarried = false;
  for (const [i, line] of content.split('\n').entries()) {
    if (/^## /.test(line)) inCarried = /Traspasado/.test(line);
    if (inCarried) carriedLines.add(i + 1);
  }
  const byId = new Map();
  for (const it of items) {
    if (carriedLines.has(it.lineNo) && it.checked) continue; // history row
    const list = byId.get(it.id) ?? [];
    list.push(it);
    byId.set(it.id, list);
  }
  const clashes = [];
  for (const [id, list] of byId) {
    const open = list.find((it) => !it.checked);
    const closed = list.find((it) => it.checked && !it.exempt);
    if (open && closed) {
      clashes.push({ id, openLine: open.lineNo, closedLine: closed.lineNo });
    }
  }
  return clashes;
}

/**
 * Rule 2 — when the body cites ≥2 distinct run dates (ISO yyyy-mm-dd) the
 * summary table needs a provenance marker: within 4 lines above / 3 below the
 * `| Skill |` table header there must be either a dated-run statement
 * (`run <date>` / `columnas`) or the standard refresh header — a title of the
 * form `Grupo <name> (<date>)` right above the table pins the columns to that
 * run. Reports whose title already carries the date are unambiguous.
 * @returns {{dates: string[]} | null} null when unambiguous, else finding
 */
export function findMissingProvenance(content) {
  const dates = [...new Set(content.match(/\b20\d{2}-\d{2}-\d{2}\b/g) ?? [])];
  if (dates.length < 2) return null;
  const lines = content.split('\n');
  const tableHeader = lines.findIndex(
    (l) => /^\|\s*Skill\s*\|/.test(l) || /^\|\s*skill\s*\|/.test(l),
  );
  if (tableHeader === -1) return { dates };
  const provenanceWindow = lines.slice(Math.max(0, tableHeader - 6), tableHeader + 3).join('\n');
  if (/run 20\d{2}|columnas/i.test(provenanceWindow)) return null;
  // Standard refresh header: `# Verify-skills — Grupo <name> (<date>)` within
  // the first lines of the file pins the table's run date.
  const title = lines.slice(0, 3).join('\n');
  if (/^# Verify-skills.*20\d{2}-\d{2}-\d{2}/m.test(title) && /Grupo/m.test(title)) return null;
  return { dates };
}

export function main(argv = process.argv.slice(2)) {
  const dir = argv[0] ?? REPORTS_DIR;
  const reports = listReports(dir);
  if (reports.length === 0) {
    console.error(`check-verify-reports: no reports found in ${dir} — wrong path?`);
    return 2;
  }
  let findings = 0;
  for (const file of reports) {
    const content = readFileSync(file, 'utf8');
    for (const clash of findDualStates(content)) {
      findings++;
      console.error(
        `${file}:${clash.openLine} — rule \`${clash.id}\` is both [x] (line ${clash.closedLine}) and [ ] (line ${clash.openLine}). ` +
          'A consumer deduping by id drops the open case. Split the closed entry to a distinct case title and annotate it `<!-- vr: scope=<case> -->`, or close the open item with evidence.',
      );
    }
    const prov = findMissingProvenance(content);
    if (prov) {
      findings++;
      console.error(
        `${file} — body cites ${prov.dates.length} run dates (${prov.dates.join(', ')}) with no provenance marker near the summary table. ` +
          "State which run the table's columns reflect (e.g. a `> Columns = run <date>` blockquote above the table).",
      );
    }
  }
  if (findings > 0) {
    console.error(`check-verify-reports: ${findings} finding(s) — fix the reports above.`);
    return 1;
  }
  console.log(`check-verify-reports: ${reports.length} reports, format OK.`);
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
) {
  process.exit(main());
}
