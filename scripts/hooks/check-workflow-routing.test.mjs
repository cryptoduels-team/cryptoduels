/**
 * Workflow routing gate — every path the routing table names must exist.
 *
 * `enforce-skills` step 3b says a task type routes to a workflow skill that must
 * be read before work starts. A renamed or deleted file turns that row into a
 * silent dead end: the loader reads nothing and reports success. This test makes
 * the rot loud instead.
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

/** The routing table lives between its heading and the next `###`. */
function routingSection() {
  const text = readFileSync(ENFORCE, 'utf8');
  const start = text.indexOf('### 3b.');
  assert.ok(start >= 0, 'enforce-skills lost its step 3b routing section');
  const end = text.indexOf('\n### ', start + 1);
  return text.slice(start, end === -1 ? text.length : end);
}

/** Rows are markdown table lines; every backticked `.md` path in any cell is a claim. */
function routingRows() {
  return routingSection()
    .split('\n')
    .filter((line) => line.startsWith('|') && line.includes('`'))
    .map((line) => {
      const cells = line.split('|').map((cell) => cell.trim());
      // The condition is the first non-empty cell; paths may sit in any later
      // cell (owner, contrast, method). Checking only one column would let a
      // renamed file in another column rot silently.
      const condition = cells[1] ?? '';
      const paths = cells
        .slice(2)
        .flatMap((cell) => [...cell.matchAll(/`([^`]+\.md)`/g)].map((m) => m[1]))
        .filter((path) => !path.includes('<')); // placeholders like odd/tasks/<feature>.md
      return { condition, paths };
    })
    .filter((row) => row.paths.length > 0);
}

describe('enforce-skills routing table', () => {
  test('has rows', () => {
    assert.ok(routingRows().length >= 10, 'the routing table looks empty');
  });

  test('every named path exists', () => {
    const missing = [];
    for (const row of routingRows()) {
      for (const path of row.paths) {
        // Repo-owned skills are written out in full; vendored ones are relative.
        const resolved = path.startsWith('.pi/') ? join(repoRoot, path) : join(WORKFLOW_ROOT, path);
        if (!existsSync(resolved)) missing.push(`${path}  (row: ${row.condition})`);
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
      assert.ok(
        row.condition.length > 10,
        `row with a path but no real condition: ${row.condition}`,
      );
    }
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
    const found = routingRows().flatMap((row) => row.paths);
    const vendored = [...new Set(found.filter((path) => !path.startsWith('.pi/')))];
    assert.ok(vendored.length >= 10, 'expected a meaningful vendored set');
    for (const path of vendored) {
      const text = readFileSync(join(WORKFLOW_ROOT, path), 'utf8');
      assert.match(text, /^---\nname:/, `${path} lost its frontmatter`);
    }
  });
});
