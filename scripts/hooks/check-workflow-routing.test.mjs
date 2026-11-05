/**
 * Workflow routing gate — every path the routing table names must exist.
 *
 * `enforce-skills` step 3b says a task type routes to a workflow skill that must
 * be read before work starts. A renamed or deleted file turns that row into a
 * silent dead end: the loader reads nothing and reports success. This test makes
 * the rot loud instead.
 *
 * The rows live between explicit sentinels. Parsing the whole section instead
 * pulled in the "what Gentle Shell already covers" reference table above it,
 * whose rows are not routing entries at all: three of them passed the existence
 * check by accident and their "condition" was the owner column.
 *
 * Run: node --test scripts/hooks/check-workflow-routing.test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENFORCE = join(repoRoot, '.pi/skills/enforce-skills/SKILL.md');
const WORKFLOW_ROOT = join(repoRoot, '.pi/workflow/mattpocock');

const SEPARATOR = /^\|[\s:|-]+\|$/;

const START = '<!-- routing:start -->';
const END = '<!-- routing:end -->';

/** The routing rows, delimited by sentinels so no other table can leak in. */
function routingSection() {
  const text = readFileSync(ENFORCE, 'utf8');
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  assert.ok(start >= 0, `enforce-skills lost its ${START} sentinel`);
  assert.ok(end > start, `enforce-skills lost its ${END} sentinel, or it precedes ${START}`);
  return text.slice(start + START.length, end);
}

/**
 * One entry per table data row, including rows that yield no path — a row that
 * silently yields nothing is the failure this gate exists to catch.
 */
function routingRows() {
  const lines = routingSection().split('\n');
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('|')) continue;
    const isSeparator = SEPARATOR.test(line);
    const nextIsSeparator = SEPARATOR.test(lines[i + 1] ?? '');
    if (isSeparator || nextIsSeparator) continue; // separator and header rows
    const cells = line
      .split('|')
      .map((cell) => cell.trim())
      .slice(1, -1); // drop the empty cells outside the outer pipes
    // A cell is a path cell when it holds a backticked token with a slash; the
    // condition may legitimately quote a bare filename like `AGENTS.md`.
    const isPathCell = (cell) => /`[^`]*\/[^`]*`/.test(cell);
    const condition = cells.find((cell) => cell.length > 0 && !isPathCell(cell)) ?? '';
    const paths = cells
      .flatMap((cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]))
      .filter((path) => path.includes('/'))
      .filter((path) => !path.includes('<')); // placeholders like odd/tasks/<feature>.md stay out
    rows.push({ condition, paths, raw: line });
  }
  return rows;
}

/** Data rows only: no separator, no header (a header is the line above a separator). */
function dataRowCount(block) {
  const lines = block.split('\n');
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('|')) continue;
    if (SEPARATOR.test(line)) continue; // separator
    if (SEPARATOR.test(lines[i + 1] ?? '')) continue; // header
    count += 1;
  }
  return count;
}

/** Repo-owned skills are written in full; vendored ones are relative to the workflow root. */
function resolvePath(path) {
  return path.startsWith('.pi/') ? join(repoRoot, path) : join(WORKFLOW_ROOT, path);
}

describe('enforce-skills routing table', () => {
  test('has rows', () => {
    assert.ok(routingRows().length >= 15, 'the routing table looks empty');
  });

  test('every routing row yields at least one path', () => {
    // A row whose path lost its extension used to vanish from the check while
    // the gate stayed green: measured, `engineering/prototype/SKILL` passed 6/6.
    const barren = routingRows()
      .filter((row) => row.paths.length === 0)
      .map((row) => row.raw.trim());
    assert.deepEqual(barren, [], `routing rows that name no file:\n${barren.join('\n')}`);
  });

  test('every named path exists', () => {
    const missing = [];
    for (const row of routingRows()) {
      for (const path of row.paths) {
        if (!existsSync(resolvePath(path))) missing.push(`${path}  (row: ${row.condition})`);
      }
    }
    assert.deepEqual(
      missing,
      [],
      `routing rows point at files that do not exist:\n${missing.join('\n')}`,
    );
  });

  test('every row states a condition, not just a path', () => {
    for (const row of routingRows()) {
      assert.ok(row.condition.length > 10, `row with a path but no real condition: ${row.raw}`);
    }
  });

  test('every group survives with rows of its own', () => {
    // Deleting a whole group used to leave the count above its floor, so the
    // routing tests stayed green; only an unrelated frontmatter count noticed.
    // Counting every `|` line was not enough either: header plus separator plus
    // one survivor still passed, so two of Grupo C's three rows could vanish.
    const section = routingSection();
    let grouped = 0;
    for (const group of ['Grupo A', 'Grupo B', 'Grupo C']) {
      const at = section.indexOf(group);
      assert.ok(at >= 0, `routing group missing: ${group}`);
      const after = section.slice(at);
      const nextGroup = after.slice(1).search(/\*\*Grupo /);
      const body = nextGroup === -1 ? after : after.slice(0, nextGroup + 1);
      const rows = dataRowCount(body);
      assert.ok(rows >= 2, `${group} is down to ${rows} data row(s)`);
      grouped += rows;
    }
    // No routing row may sit outside a group: an orphan row would be checked
    // for existence but never counted as part of the contract.
    const total = dataRowCount(section);
    assert.equal(
      grouped,
      total,
      `routing rows outside any group: grouped=${grouped}, total=${total}`,
    );
  });
});

describe('the vendored workflow library', () => {
  test('carries its licence and attribution', () => {
    assert.ok(
      existsSync(join(WORKFLOW_ROOT, 'LICENSE')),
      'vendored skills without their MIT licence',
    );
    assert.ok(
      existsSync(join(WORKFLOW_ROOT, 'README.md')),
      'vendored skills without provenance notes',
    );
    const licence = readFileSync(join(WORKFLOW_ROOT, 'LICENSE'), 'utf8');
    assert.match(licence, /MIT License/);
    assert.match(licence, /Matt Pocock/);
  });

  test('sits outside the Pi skill discovery path', () => {
    // Anything under .pi/skills/*/SKILL.md is auto-loaded into context every
    // turn. The vendored set exists to avoid that cost, so it must not be there.
    assert.equal(existsSync(join(repoRoot, '.pi/skills/mattpocock')), false);
    assert.equal(existsSync(join(repoRoot, '.pi/skills/engineering')), false);
    assert.ok(existsSync(WORKFLOW_ROOT), 'the vendored library is missing');
  });

  test('every vendored skill keeps its frontmatter', () => {
    const vendored = [
      ...new Set(
        routingRows()
          .flatMap((row) => row.paths)
          .filter((path) => !path.startsWith('.pi/')),
      ),
    ];
    assert.ok(vendored.length >= 10, 'expected a meaningful vendored set');
    for (const path of vendored) {
      const text = readFileSync(resolvePath(path), 'utf8');
      assert.match(text, /^---\nname:/, `${path} lost its frontmatter`);
      assert.match(text, /\ndescription:/, `${path} has no description`);
    }
  });
});
