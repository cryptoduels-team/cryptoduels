/**
 * Tests for the search-tool guard rules (`.pi/extensions/hooks-guard/search-rules.ts`).
 *
 * Two data-backed rules from the 2026-11-01 study (docs/HOOKS-INVENTORY.md):
 * recursive GNU grep costs 29.5 s on this tree against 35 ms for tgrep/ripgrep,
 * and tgrep answers from a stale on-disk index when no server is watching.
 *
 * Run via `pnpm test:hooks`.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { findRecursiveGrep, searchesWithTgrep, tgrepFreshnessWarning } from './search-rules.ts';

describe('findRecursiveGrep', () => {
  test('blocks the repo-wide recursive forms', () => {
    assert.notEqual(findRecursiveGrep('grep -r foo .'), undefined);
    assert.notEqual(findRecursiveGrep('grep -R foo .'), undefined);
    assert.notEqual(findRecursiveGrep('grep -rn "x" apps/'), undefined);
    assert.notEqual(findRecursiveGrep('grep -rE "a|b" .'), undefined);
    assert.notEqual(findRecursiveGrep('grep --recursive foo'), undefined);
    assert.notEqual(findRecursiveGrep('/usr/bin/grep -rn x .'), undefined);
    assert.notEqual(findRecursiveGrep('grep.exe -r x .'), undefined);
  });

  test('blocks behind an environment assignment or a chain', () => {
    assert.notEqual(findRecursiveGrep('FOO=1 grep -rn x .'), undefined);
    assert.notEqual(findRecursiveGrep('cd apps && grep -r x .'), undefined);
    assert.notEqual(findRecursiveGrep('true; grep -r x .'), undefined);
  });

  test('the reason names a runnable replacement', () => {
    const reason = findRecursiveGrep('grep -rn x .');
    assert.match(String(reason), /tgrep/);
    assert.match(String(reason), /rg|git grep/);
  });

  test('leaves every non-recursive or better-tool form alone', () => {
    assert.equal(findRecursiveGrep('grep foo file.ts'), undefined);
    assert.equal(findRecursiveGrep('echo hi | grep foo'), undefined);
    assert.equal(findRecursiveGrep('grep -c foo file.ts'), undefined);
    assert.equal(findRecursiveGrep('git grep -n foo'), undefined);
    assert.equal(findRecursiveGrep('git grep -rn foo'), undefined);
    assert.equal(findRecursiveGrep('rg -n foo'), undefined);
    assert.equal(findRecursiveGrep('rg -r foo bar'), undefined);
    assert.equal(findRecursiveGrep('tgrep -F foo .'), undefined);
    assert.equal(findRecursiveGrep('pnpm lint'), undefined);
    assert.equal(findRecursiveGrep(''), undefined);
  });

  test('a quoted grep inside another command is not the command word', () => {
    assert.equal(findRecursiveGrep('echo "grep -r foo ."'), undefined);
    assert.equal(findRecursiveGrep('rg -F "grep -r foo" .'), undefined);
  });
});

describe('searchesWithTgrep', () => {
  test('detects a tgrep search in any position of a chain', () => {
    assert.equal(searchesWithTgrep('tgrep -F createDuelIntent .'), true);
    assert.equal(searchesWithTgrep('cd apps && tgrep -n foo'), true);
    assert.equal(searchesWithTgrep('/c/Users/chris/.pi/agent/bin/tgrep createDuelIntent .'), true);
  });

  test('lifecycle subcommands are not searches worth warning about', () => {
    assert.equal(searchesWithTgrep('tgrep serve .'), false);
    assert.equal(searchesWithTgrep('tgrep index .'), false);
    assert.equal(searchesWithTgrep('tgrep status .'), false);
  });

  test('does not fire when tgrep is only an argument or a quoted word', () => {
    assert.equal(searchesWithTgrep('rg -F tgrep .'), false);
    assert.equal(searchesWithTgrep('echo tgrep'), false);
    assert.equal(searchesWithTgrep('git log --grep tgrep'), false);
    assert.equal(searchesWithTgrep('pnpm tgrep'), false);
    assert.equal(searchesWithTgrep(''), false);
  });
});

/* ------------------------------------------------------------------ */
/*  tgrep freshness probe — the silent-stale-index failure mode         */
/* ------------------------------------------------------------------ */

const hasTgrep = ((): boolean => {
  try {
    execFileSync('tgrep', ['--version'], { stdio: 'ignore', timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
})();

describe('tgrepFreshnessWarning', { skip: hasTgrep ? false : 'tgrep is not installed' }, () => {
  test('warns when an index exists but no server is watching it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tgrep-guard-'));
    writeFileSync(join(dir, 'a.txt'), 'hello\n');
    try {
      execFileSync('tgrep', ['index', '.'], { cwd: dir, stdio: 'ignore', timeout: 60_000 });
      const previous = process.cwd();
      process.chdir(dir);
      try {
        const warning = tgrepFreshnessWarning();
        assert.match(String(warning), /no server/i);
        assert.match(String(warning), /tgrep serve/);
      } finally {
        process.chdir(previous);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
