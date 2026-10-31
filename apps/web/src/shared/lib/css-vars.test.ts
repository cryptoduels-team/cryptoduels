import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every `var(--x)` the app references must be declared.
 *
 * A missing custom property is the quietest failure in the system: the browser
 * drops the whole declaration, so `style={{ background: 'var(--surface-elevated)' }}`
 * renders nothing and no error is raised. Two of them shipped exactly that way —
 * the practice board's light squares and the Pong centre line were transparent.
 *
 * This test reads the token files as text instead of asking a DOM to resolve
 * them, so it fails on the real defect rather than on jsdom's inability to
 * compute custom properties.
 */

const ROOT = join(import.meta.dirname, '../../..');
const TOKEN_FILES = [
  'app/tokens/base.css',
  'app/tokens/theme.css',
  'app/tokens/pen-tokens.css',
  'app/globals.css',
].map((p) => join(ROOT, p));

const SCAN_DIRS = ['src', 'app'].map((p) => join(ROOT, p));

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|css)$/.test(full) && !/\.test\.|\.spec\./.test(full)) out.push(full);
  }
  return out;
}

/** Names declared by `--name:` anywhere in the token files. */
function declaredNames(): Set<string> {
  const names = new Set<string>();
  for (const file of TOKEN_FILES) {
    for (const m of readFileSync(file, 'utf8').matchAll(/(--[\w-]+)\s*:/g)) names.add(m[1]);
  }
  return names;
}

/**
 * Names declared at top level, i.e. usable without a theme attribute.
 *
 * A token declared only inside `[data-theme='day']` passes a naive "is it
 * declared somewhere" check and still resolves to nothing in the dark climate,
 * which is the default for every route outside the landing page. `--line` lived
 * exactly there while `--color-line` mapped to --border, so `border-line` worked
 * and `var(--line)` did not.
 */
function rootDeclaredNames(): Set<string> {
  const names = new Set<string>();
  const themeBlocks = /\[data-theme[^{]*\{[\s\S]*?\n\}/g;
  for (const file of TOKEN_FILES) {
    const withoutThemeBlocks = readFileSync(file, 'utf8').replace(themeBlocks, '');
    for (const m of withoutThemeBlocks.matchAll(/(--[\w-]+)\s*:/g)) names.add(m[1]);
  }
  return names;
}

/** `var(--name)` references in the component and app source. */
function referencedNames(): Map<string, string> {
  const refs = new Map<string, string>();
  for (const dir of SCAN_DIRS) {
    for (const file of walk(dir)) {
      if (file.endsWith('.css')) continue; // token files are the declarations
      for (const m of readFileSync(file, 'utf8').matchAll(/var\((--[\w-]+)/g)) {
        if (!refs.has(m[1])) refs.set(m[1], file.replace(ROOT, '').replace(/\\/g, '/'));
      }
    }
  }
  return refs;
}

describe('CSS custom properties — every reference is declared', () => {
  it('CV.1 — no component reads a custom property that no token file declares', () => {
    const declared = declaredNames();
    const missing = [...referencedNames().entries()]
      .filter(([name]) => !declared.has(name))
      .map(([name, file]) => `${name} (${file})`);

    expect(missing, `undeclared custom properties:\n${missing.join('\n')}`).toEqual([]);
  });

  it('CV.3 — a property read from JS is declared outside any theme block', () => {
    // Declaring a token only under [data-theme='day'] satisfies CV.1 and still
    // leaves every dark-climate consumer resolving it to nothing.
    const atRoot = rootDeclaredNames();
    const themeOnly = [...referencedNames().entries()]
      .filter(([name]) => !atRoot.has(name))
      .map(([name, file]) => `${name} (${file})`);

    expect(
      themeOnly,
      `custom properties only declared inside a theme block:\n${themeOnly.join('\n')}`,
    ).toEqual([]);
  });

  it('CV.2 — the two JS-read aliases resolve to a canonical token', () => {
    // Regression pin: --surface-elevated and --brand were referenced by the
    // practice board and the Pong canvas but never declared, so both painted
    // nothing. They must stay declared and must forward to a real token.
    const base = readFileSync(TOKEN_FILES[0], 'utf8');
    expect(base).toMatch(/--surface-elevated:\s*var\(--background-elevated\)/);
    expect(base).toMatch(/--brand:\s*var\(--accent\)/);
  });
});
