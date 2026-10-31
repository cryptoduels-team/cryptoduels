/**
 * Tests for scripts/design/check-tokens.mjs + gen-tokens.mjs (design-token gate).
 *
 * Covers: pure helpers (parsePen, decideEmit, buildTokensJson, buildPenCss),
 * checkUsage (class scanning), and checkDrift (file sync).
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  buildPenCss,
  buildTokensJson,
  checkDrift,
  checkUsage,
  decideEmit,
  parsePen,
} from './gen-tokens.mjs';

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Set up a full repo-like structure under a temp dir for checkUsage tests.
 */
function setup(root, opts = {}) {
  const {
    themeContent = '@theme inline {}',
    baseContent = ':root { }',
    penContent = JSON.stringify({ variables: {} }),
    srcContent = '',
    twContent = '@theme default {\n  --color-red-500: oklch(63.7% 0.237 25.331);\n}',
  } = opts;
  mkdirSync(join(root, 'apps', 'web', 'app', 'tokens'), { recursive: true });
  mkdirSync(join(root, 'apps', 'web', 'src'), { recursive: true });
  mkdirSync(join(root, 'apps', 'web', 'node_modules', 'tailwindcss'), { recursive: true });
  mkdirSync(join(root, 'design'), { recursive: true });
  writeFileSync(join(root, 'apps', 'web', 'app', 'tokens', 'theme.css'), themeContent);
  writeFileSync(join(root, 'apps', 'web', 'app', 'tokens', 'base.css'), baseContent);
  writeFileSync(join(root, 'apps', 'web', 'node_modules', 'tailwindcss', 'theme.css'), twContent);
  writeFileSync(join(root, 'design', 'cryptoduels-master.pen'), penContent);
  if (srcContent) {
    writeFileSync(join(root, 'apps', 'web', 'src', 'foo.tsx'), srcContent);
  }
  return root;
}

// ── parsePen ────────────────────────────────────────────────────────────────

describe('parsePen', () => {
  it('parses a themed variable into distinct dark/light values', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    const penPath = join(dir, 'test.pen');
    writeFileSync(
      penPath,
      JSON.stringify({
        variables: {
          background: {
            type: 'color',
            value: [
              { value: '#080A09', theme: { mode: 'dark' } },
              { value: '#F4F0E7', theme: { mode: 'light' } },
            ],
          },
        },
      }),
    );

    const tokens = parsePen(penPath);
    assert.equal(tokens.background.dark, '#080a09');
    assert.equal(tokens.background.light, '#f4f0e7');

    rmSync(dir, { recursive: true, force: true });
  });

  it('parses a non-themed variable with the same value twice', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    const penPath = join(dir, 'test.pen');
    writeFileSync(
      penPath,
      JSON.stringify({
        variables: {
          brand: { type: 'color', value: '#F4552B' },
        },
      }),
    );

    const tokens = parsePen(penPath);
    assert.equal(tokens.brand.dark, '#f4552b');
    assert.equal(tokens.brand.light, '#f4552b');

    rmSync(dir, { recursive: true, force: true });
  });

  it('skips non-color variables (strings and numbers)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    const penPath = join(dir, 'test.pen');
    writeFileSync(
      penPath,
      JSON.stringify({
        variables: {
          'font-display': { type: 'string', value: 'Archivo' },
          'r-sm': { type: 'number', value: 6 },
          brand: { type: 'color', value: '#F4552B' },
        },
      }),
    );

    const tokens = parsePen(penPath);
    assert.ok(!('font-display' in tokens));
    assert.ok(!('r-sm' in tokens));
    assert.ok('brand' in tokens);

    rmSync(dir, { recursive: true, force: true });
  });
});

// ── checkUsage ──────────────────────────────────────────────────────────────

describe('checkUsage', () => {
  it('passes for a class using a declared token (from theme.css)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline { --color-ok: var(--ok); }',
      baseContent: ':root { --ok: #ff0000; }',
      penContent: JSON.stringify({ variables: { ok: { type: 'color', value: '#ff0000' } } }),
      srcContent: 'export default function Foo() { return <div className="text-ok">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.equal(viols.length, 0);

    rmSync(dir, { recursive: true, force: true });
  });

  it('fails for a class using an undeclared candidate token', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { --ghost: #abcdef; }',
      penContent: JSON.stringify({ variables: { ghost: { type: 'color', value: '#abcdef' } } }),
      srcContent: 'export default function Foo() { return <div className="text-ghost">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.ok(viols.length > 0, 'expected violation for undeclared token');
    assert.equal(viols[0].clazz, 'text-ghost');

    rmSync(dir, { recursive: true, force: true });
  });

  it('ignores Tailwind built-ins (text-sm, border-2, bg-none)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { }',
      penContent: JSON.stringify({ variables: { brand: { type: 'color', value: '#f4552b' } } }),
      srcContent:
        'export default function Foo() { return <div className="text-sm border-2 bg-none text-brand">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    const names = viols.map((v) => v.clazz);
    assert.ok(names.includes('text-brand'), 'text-brand should be reported');
    assert.ok(!names.includes('text-sm'), 'text-sm should be ignored');
    assert.ok(!names.includes('border-2'), 'border-2 should be ignored');
    assert.ok(!names.includes('bg-none'), 'bg-none should be ignored');

    rmSync(dir, { recursive: true, force: true });
  });

  it('detects variant-prefixed classes (hover:text-brand)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { --brand: #f4552b; }',
      penContent: JSON.stringify({ variables: { brand: { type: 'color', value: '#F4552B' } } }),
      srcContent:
        'export default function Foo() { return <div className="hover:text-brand">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.ok(
      viols.some((v) => v.clazz === 'hover:text-brand'),
      'hover:text-brand should be detected',
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('detects opacity-suffixed classes (border-line/50)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { --line: #202824; }',
      penContent: JSON.stringify({ variables: { line: { type: 'color', value: '#202824' } } }),
      srcContent:
        'export default function Foo() { return <div className="border-line/50">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.ok(
      viols.some((v) => v.clazz.includes('border-line')),
      'border-line/50 should be detected',
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('reports a class whose suffix has no --color-* anywhere (bg-surface)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      srcContent: 'export default function Foo() { return <div className="bg-surface">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.ok(
      viols.some((v) => v.clazz === 'bg-surface'),
      'bg-surface should be reported',
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('does not report a class from Tailwind default palette (bg-red-500)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      srcContent: 'export default function Foo() { return <div className="bg-red-500">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.equal(viols.length, 0, 'bg-red-500 should not be reported (Tailwind default)');

    rmSync(dir, { recursive: true, force: true });
  });

  it('does not report non-colour utilities that share a prefix (ring-inset, text-sm, border-2, divide-x)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { }',
      penContent: JSON.stringify({ variables: { brand: { type: 'color', value: '#f4552b' } } }),
      srcContent:
        'export default function Foo() { return <div className="ring-inset text-sm border-2 divide-x">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    const names = viols.map((v) => v.clazz);
    assert.ok(!names.includes('ring-inset'), 'ring-inset should be ignored');
    assert.ok(!names.includes('text-sm'), 'text-sm should be ignored');
    assert.ok(!names.includes('border-2'), 'border-2 should be ignored');
    assert.ok(!names.includes('divide-x'), 'divide-x should be ignored');

    rmSync(dir, { recursive: true, force: true });
  });

  it('reports a variant- and opacity-prefixed dead class (hover:bg-ghost/50)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cd-tokens-'));
    setup(dir, {
      themeContent: '@theme inline {}',
      baseContent: ':root { }',
      penContent: JSON.stringify({ variables: { ghost: { type: 'color', value: '#abcdef' } } }),
      srcContent:
        'export default function Foo() { return <div className="hover:bg-ghost/50">hi</div>; }',
    });

    const { violations: viols } = checkUsage(dir);
    assert.ok(
      viols.some((v) => v.clazz === 'hover:bg-ghost/50'),
      'hover:bg-ghost/50 should be detected',
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('the real repo passes (zero violations after adding the 9 tokens)', () => {
    // After adding the 9 missing tokens to theme.css, the gate should report
    // zero violations on the actual repository source tree.
    assert.doesNotThrow(() => {
      const { violations: viols } = checkUsage();
      assert.equal(
        viols.length,
        0,
        `expected 0 violations but got ${viols.length}: ${viols.map((v) => v.clazz).join(', ')}`,
      );
    });
  });
});

// ── decideEmit ──────────────────────────────────────────────────────────────

describe('decideEmit', () => {
  it('returns alias when a base.css var has the same dark value', () => {
    const token = { type: 'color', dark: '#f4552b', light: '#f4552b' };
    const baseVars = { '--accent': '#F4552B' };
    const existing = new Set();

    const result = decideEmit('brand', token, baseVars, existing);
    assert.equal(result.kind, 'alias');
    assert.ok(result.css.includes('--color-brand'));
    assert.ok(result.css.includes('var(--accent)'));
  });

  it('returns alias with exact-name preference over fuzzy', () => {
    // "line" exists in base.css with matching value — should use exact-name
    const token = { type: 'color', dark: '#202824', light: '#d8d1bf' };
    const baseVars = { '--line': '#202824', '--ghost': '#202824' };
    const dayVars = { '--line': '#d8d1bf', '--ghost': '#202824' };
    const existing = new Set();

    const result = decideEmit('line', token, baseVars, existing, dayVars);
    assert.equal(result.kind, 'alias');
    assert.ok(result.css.includes('var(--line)'), 'should use exact-name match');
    assert.ok(!result.css.includes('var(--ghost)'));
  });

  it('returns literal when no base.css var matches', () => {
    const token = { type: 'color', dark: '#120603', light: '#120603' };
    const baseVars = { '--brand': '#F4552B' };
    const existing = new Set();

    const result = decideEmit('brand-ink', token, baseVars, existing);
    assert.equal(result.kind, 'literal');
    assert.ok(result.rootRule.includes('#120603'));
    assert.ok(result.colorRule.includes('--color-brand-ink'));
  });

  it('returns null when already declared in theme.css', () => {
    const token = { type: 'color', dark: '#f4552b', light: '#f4552b' };
    const existing = new Set(['--color-brand']);
    const baseVars = {};

    assert.equal(decideEmit('brand', token, baseVars, existing), null);
  });
});

// ── buildTokensJson ─────────────────────────────────────────────────────────

describe('buildTokensJson', () => {
  it('sorts keys alphabetically and uses 2-space indent', () => {
    const tokens = {
      zebra: { type: 'color', dark: '#111', light: '#222' },
      apple: { type: 'color', dark: '#333', light: '#444' },
      mango: { type: 'string', dark: 'Mono', light: 'Mono' },
    };
    const output = buildTokensJson(tokens);
    const parsed = JSON.parse(output);
    const keys = Object.keys(parsed.variables);
    assert.deepEqual(keys, ['apple', 'mango', 'zebra']);
    assert.ok(output.endsWith('\n'), 'must end with newline');
  });
});

// ── buildPenCss ─────────────────────────────────────────────────────────────

describe('buildPenCss', () => {
  it('emits generated header comment', () => {
    const tokens = { surface: { type: 'color', dark: '#ff0000', light: '#ff0000' } };
    const css = buildPenCss(tokens, {}, new Set());
    assert.ok(css.includes('Generated by scripts/design/gen-tokens.mjs'));
    assert.ok(css.includes('do NOT edit by hand'));
  });

  it('never aliases a fixed pen ink to a variable that changes climate', () => {
    // Regression: --color-ink-950 pointed at var(--background), which is cream
    // in the day climate while the pen ink is fixed near-black.
    const tokens = { ink: { type: 'color', dark: '#080A09', light: '#080A09' } };
    const css = buildPenCss(tokens, { '--background': '#080A09' }, new Set(), {
      '--background': '#F4F0E7',
    });
    assert.ok(css.includes('--color-ink: var(--ink);'), 'fixed ink must be a literal');
    assert.ok(!css.includes('--color-ink: var(--background);'), 'must not alias across climates');
  });

  it('takes the stated alias when both climates agree', () => {
    const tokens = { brand: { type: 'color', dark: '#F4552B', light: '#F4552B' } };
    const css = buildPenCss(tokens, { '--accent': '#F4552B' }, new Set(), {});
    assert.ok(css.includes('--color-brand: var(--accent);'));
  });

  it('emits @theme inline block for aliases', () => {
    const tokens = { ok: { type: 'color', dark: '#ff0000', light: '#ff0000' } };
    const css = buildPenCss(tokens, { '--ok': '#FF0000' }, new Set());
    assert.ok(css.includes('@theme inline'));
    assert.ok(css.includes('--color-ok'));
  });

  it('emits :root and [data-theme] blocks for literals', () => {
    const tokens = { ghost: { type: 'color', dark: '#abcdef', light: '#fedcba' } };
    const css = buildPenCss(tokens, {}, new Set());
    assert.ok(css.includes(':root {'));
    assert.ok(css.includes("[data-theme='day']"));
    assert.ok(css.includes('--ghost: #abcdef;'));
    assert.ok(css.includes('--ghost: #fedcba;'));
  });

  it('is deterministic: same input → same output', () => {
    const tokens = {
      z: { type: 'color', dark: '#111', light: '#222' },
      a: { type: 'color', dark: '#333', light: '#444' },
    };
    const css1 = buildPenCss(tokens, { '--x': '#111' }, new Set());
    const css2 = buildPenCss(tokens, { '--x': '#111' }, new Set());
    assert.equal(css1, css2, 'output must be deterministic');
  });
});

// ── checkDrift — real repo ─────────────────────────────────────────────────

describe('checkDrift — real repo', () => {
  it('Check A: drift — after generation, committed files match generated', () => {
    // After running gen-tokens.mjs, the committed files should match.
    assert.doesNotThrow(() => checkDrift());
  });
});
