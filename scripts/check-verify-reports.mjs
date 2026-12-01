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
// Exemption syntax (markers may sit on the checkbox line or any continuation
// line of the same item):
//   - [x] `skill/rule` <!-- vr: scope=caso-setOracleKey -->   (separate case)
//   - [x] `skill/rule` <!-- vr: same-case -->                 (same finding)
// A `[x]` line annotated with `vr: scope=` or `vr: same-case` does not clash
// with the open `[ ]` of the same id: the closed entry documents a different
// case of the same rule, not the open one.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
    // Bullet prefix (`-`, `*`, `+`, any indentation) and the id anywhere
    // before the first sentence break — judge findings M2/F3: stricter
    // shapes silently parsed 0 items and the gate passed a malformed ledger.
    const m = /^\s*[-*+]\s+\[([ xX])\]\s+(?:[^-#\n]{0,40})?`([^`]+)`/.exec(lines[i]);
    if (!m) continue;
    // The item's own text continues on indented lines until the next bullet:
    // an exemption comment may sit on any of those continuation lines.
    let continuation = '';
    for (
      let j = i + 1;
      j < lines.length && !/^\s*[-*+]\s+\[/.test(lines[j]) && !/^#{1,6} /.test(lines[j]);
      j++
    ) {
      continuation += ` ${lines[j]}`;
    }
    items.push({
      checked: m[1] !== ' ',
      id: m[2].trim(),
      lineNo: i + 1,
      line: lines[i],
      exempt: /<!--\s*vr:\s*(scope|same-case)\b/.test(lines[i] + continuation),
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
  // Lines of a `Traspasado` section — history rows, out of scope. A section
  // ends at the next heading of ANY level (judge finding F2: a `###` inside
  // `## Traspasado` must re-enable the check).
  const carriedLines = new Set();
  let inCarried = false;
  for (const [i, line] of content.split('\n').entries()) {
    if (/^#{1,6} /.test(line)) inCarried = /^#{1,6} .*Traspasado/.test(line);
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
 * summary table needs a provenance marker. The marker is an explicit,
 * dated-run statement anywhere in the document: `> Columns = run <date>`,
 * `columns reflect run <date>`, `run: <date>`, or a first-level title with
 * the report's own run date (`# ... (2026-12-01)`). Dates inside URLs are
 * not run dates and don't count (judge finding F4/L1, 2026-12-01).
 * @returns {{dates: string[]} | null} null when unambiguous, else finding
 */
export function findMissingProvenance(content) {
  // Strip URLs before counting dates: a link like /2026-11-24/ is not a run
  // reference. Also count slash-format dates (2026/11/24) so spelling
  // variants can't dodge the requirement.
  const withoutUrls = content.replace(/https?:\/\/\S+/g, ' ');
  const iso = withoutUrls.match(/\b20\d{2}-\d{2}-\d{2}\b/g) ?? [];
  const slash = withoutUrls.match(/\b20\d{2}\/\d{2}\/\d{2}\b/g) ?? [];
  const dates = [
    ...new Set(
      iso.map((d) => d.replaceAll('/', '-')).concat(slash.map((d) => d.replaceAll('/', '-'))),
    ),
  ];
  if (dates.length < 2) return null;
  // Explicit provenance statement anywhere in the document clears it. The
  // bare word "columnas" does NOT (judge finding F4): the statement must tie
  // the columns to a dated run — `Columns = run <date>` or equivalent.
  if (
    /columns?[^.\n]{0,30}(=|reflect|reflejan|corresponden a)\s*(el )?run\s*20\d{2}|columns?[^.\n]{0,20}20\d{2}-\d{2}-\d{2}|columnas[^.\n]{0,30}(=|reflejan|corresponden a)[^.\n]{0,30}20\d{2}|run\s*:?\s*20\d{2}-\d{2}-\d{2}/i.test(
      withoutUrls,
    )
  ) {
    return null;
  }
  // The report's own title pins the run: `# ... (<date>)` as the H1.
  if (/^# .*\(20\d{2}-\d{2}-\d{2}\)/m.test(content)) return null;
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
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
) {
  process.exit(main());
}
