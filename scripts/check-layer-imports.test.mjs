/**
 * Tests for scripts/check-layer-imports.mjs — the hexagonal layer gate (ADR-0030).
 *
 * Why pure-function tests first: the same reason as check-file-size.test.mjs. The
 * decision layer (what counts as a violation) is where the bugs live; the fs walk
 * is a thin shell that should stay obvious.
 *
 * The gate matters only if it can fail, and today the repository has zero `domain/`
 * directories, so scanning the real tree proves nothing. Every rule below is
 * therefore exercised against in-memory sources, and the end-to-end case builds a
 * real temporary tree with a violating file in it.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { collectDomainFiles, findViolations, isDomainSourcePath } from './check-layer-imports.mjs';

const DOMAIN_FILE = 'apps/worker/src/duels/domain/duel-state.ts';

const violationsOf = (source, path = DOMAIN_FILE) => findViolations({ path, source });

describe('isDomainSourcePath', () => {
  it('accepts any file under a domain/ directory, in either slash style', () => {
    assert.equal(isDomainSourcePath('apps/worker/src/duels/domain/x.ts'), true);
    assert.equal(isDomainSourcePath('apps\\worker\\src\\duels\\domain\\x.ts'), true);
    assert.equal(isDomainSourcePath('apps/web/src/wallet/domain/amount.ts'), true);
    assert.equal(isDomainSourcePath('packages/shared/src/games/domain/tick.ts'), true);
  });

  it('rejects sibling layers, a folder merely named domain-ish, and tests', () => {
    assert.equal(isDomainSourcePath('apps/worker/src/duels/adapters/vault.ts'), false);
    assert.equal(isDomainSourcePath('apps/worker/src/duels/domain-adapter/x.ts'), false);
    assert.equal(isDomainSourcePath('apps/worker/src/duels/domain/x.test.ts'), false);
    assert.equal(isDomainSourcePath('apps/worker/src/duels/domain/x.spec.ts'), false);
  });
});

describe('findViolations — R1 runtime imports of infrastructure', () => {
  it('flags each module the ADR forbids', () => {
    const cases = [
      "import { createPublicClient } from 'viem';",
      "import Redis from 'ioredis';",
      "import { WebSocketServer } from 'ws';",
      "import { NextResponse } from 'next/server';",
      "import express from 'express';",
      "import { readFileSync } from 'node:fs';",
      "import { execSync } from 'node:child_process';",
    ];
    for (const source of cases) {
      const found = violationsOf(source);
      assert.equal(found.length, 1, `should flag: ${source}`);
      assert.equal(found[0].rule, 'infrastructure-import');
    }
  });

  it('flags a side-effect import and a dynamic import, not just named ones', () => {
    assert.equal(violationsOf("import 'ioredis';")[0]?.rule, 'infrastructure-import');
    assert.equal(
      violationsOf("const viem = await import('viem');")[0]?.rule,
      'infrastructure-import',
    );
  });
});

describe('findViolations — R2 type-only imports count', () => {
  it('flags an import type of infrastructure: the coupling is the same', () => {
    const found = violationsOf("import type { PublicClient } from 'viem';");
    assert.equal(found[0]?.rule, 'infrastructure-import');
  });
});

describe('findViolations — R3 pure code is untouched', () => {
  it('allows domain siblings, shared types and pure libraries', () => {
    const source = [
      "import type { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';",
      "import { transition } from './duel-state-machine.js';",
      "import { calculatePrize } from '../domain/prize.js';",
      "import assert from 'node:assert/strict';",
    ].join('\n');
    assert.deepEqual(violationsOf(source), []);
  });
});

describe('findViolations — R4 the wall clock', () => {
  it('flags every way of reading the current time', () => {
    for (const source of [
      'const t = Date.now();',
      'const d = new Date();',
      'const p = performance.now();',
    ]) {
      const found = violationsOf(source);
      assert.equal(found[0]?.rule, 'clock-read', `should flag: ${source}`);
    }
  });

  it('allows parsing a date it was given — that is not reading the clock', () => {
    assert.deepEqual(violationsOf('const created = new Date(isoString);'), []);
    assert.deepEqual(violationsOf('const parsed = Date.parse(isoString);'), []);
  });
});

describe('findViolations — R5 the environment', () => {
  it('flags reading process.env from the domain', () => {
    const found = violationsOf('const url = process.env.RPC_URL;');
    assert.equal(found[0]?.rule, 'environment-read');
  });
});

describe('findViolations — the report is usable', () => {
  it('reports path, line and the offending detail', () => {
    const found = violationsOf("const a = 1;\nimport { createClient } from 'viem';\n", DOMAIN_FILE);
    assert.equal(found.length, 1);
    assert.equal(found[0].path, DOMAIN_FILE);
    assert.equal(found[0].line, 2);
    assert.match(found[0].detail, /viem/);
  });
});

describe('collectDomainFiles', () => {
  it('walks a real tree and returns only domain sources', () => {
    const root = mkdtempSync(join(tmpdir(), 'layer-gate-'));
    try {
      mkdirSync(join(root, 'duels/domain'), { recursive: true });
      mkdirSync(join(root, 'duels/adapters'), { recursive: true });
      writeFileSync(join(root, 'duels/domain/state.ts'), 'export const a = 1;\n');
      writeFileSync(join(root, 'duels/domain/state.test.ts'), 'export const b = 1;\n');
      writeFileSync(join(root, 'duels/adapters/vault.ts'), "import 'viem';\n");

      const files = collectDomainFiles(root);
      assert.deepEqual(
        files.map((f) => f.replaceAll('\\', '/').replace(root.replaceAll('\\', '/'), '')),
        ['/duels/domain/state.ts'],
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('randomness is a boundary, not a rule (ADR-0030)', () => {
  it('flags node:crypto inside domain/', () => {
    const violations = findViolations({
      path: 'matchmaking/domain/picker.ts',
      source: [
        "import crypto from 'node:crypto';",
        'export const pick = () => crypto.randomInt(3);',
        '',
      ].join('\n'),
    });
    assert.equal(violations.length, 1);
    assert.equal(violations[0].rule, 'infrastructure-import');
    assert.match(violations[0].detail, /node:crypto/);
  });
});

describe('the gate can fail — end to end', () => {
  it('exits 1 and lists the file when a domain file imports viem', () => {
    const root = mkdtempSync(join(tmpdir(), 'layer-gate-e2e-'));
    try {
      mkdirSync(join(root, 'duels/domain'), { recursive: true });
      writeFileSync(
        join(root, 'duels/domain/bad.ts'),
        "import { createPublicClient } from 'viem';\nexport const c = createPublicClient;\n",
      );

      const result = execFileSync('node', ['scripts/check-layer-imports.mjs', '--root', root], {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      assert.fail(`should have exited 1, got stdout: ${result}`);
    } catch (error) {
      const failure = /** @type {{status: number, stdout: string, stderr: string}} */ (error);
      assert.equal(failure.status, 1);
      assert.match(`${failure.stdout}${failure.stderr}`, /duels\/domain\/bad\.ts/);
      assert.match(`${failure.stdout}${failure.stderr}`, /viem/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports every violation across files, not just the first one', () => {
    const root = mkdtempSync(join(tmpdir(), 'layer-gate-multi-'));
    try {
      mkdirSync(join(root, 'duels/domain'), { recursive: true });
      writeFileSync(
        join(root, 'duels/domain/one.ts'),
        ["import { readFileSync } from 'node:fs';", 'export const r = readFileSync;', ''].join(
          '\n',
        ),
      );
      writeFileSync(
        join(root, 'duels/domain/two.ts'),
        ['export const now = () => Date.now();', 'export const env = process.env;', ''].join('\n'),
      );

      try {
        execFileSync('node', ['scripts/check-layer-imports.mjs', '--root', root], {
          encoding: 'utf8',
          stdio: 'pipe',
        });
        assert.fail('should have exited 1');
      } catch (error) {
        const failure = /** @type {{status: number, stdout: string, stderr: string}} */ (error);
        const output = `${failure.stdout}${failure.stderr}`;
        assert.equal(failure.status, 1);
        assert.match(output, /duels\/domain\/one\.ts/);
        assert.match(output, /duels\/domain\/two\.ts/);
        assert.match(output, /clock-read/);
        assert.match(output, /environment-read/);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses --root with no directory instead of crashing', () => {
    try {
      execFileSync('node', ['scripts/check-layer-imports.mjs', '--root'], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
      assert.fail('should have exited 2');
    } catch (error) {
      const failure = /** @type {{status: number, stdout: string, stderr: string}} */ (error);
      assert.equal(failure.status, 2);
      assert.match(`${failure.stdout}${failure.stderr}`, /--root needs a directory/);
    }
  });

  it('exits 0 on a tree with no domain directories, and says how many files it saw', () => {
    const root = mkdtempSync(join(tmpdir(), 'layer-gate-empty-'));
    try {
      mkdirSync(join(root, 'duels/adapters'), { recursive: true });
      writeFileSync(join(root, 'duels/adapters/vault.ts'), "import 'viem';\n");
      const stdout = execFileSync('node', ['scripts/check-layer-imports.mjs', '--root', root], {
        encoding: 'utf8',
      });
      assert.match(stdout, /0/);
      assert.match(stdout, /domain/i);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
