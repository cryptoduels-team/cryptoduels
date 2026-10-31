#!/usr/bin/env node
/**
 * Design-token generator.
 *
 * Reads design/cryptoduels-master.pen and writes:
 * 1. design/tokens.json — canonical token set (committed)
 * 2. apps/web/app/tokens/pen-tokens.css — generated CSS (not hand-edited)
 *
 * Usage: node scripts/design/gen-tokens.mjs
 *
 * Why: Pen variables must be exposed as --color-<name> so Tailwind v4 can
 * translate `text-line`, `bg-brand`, etc. into real CSS rules.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const PEN = join(root, 'design/cryptoduels-master.pen');

// ── Pure helpers ────────────────────────────────────────────────────────────

/**
 * Recursively find all .tsx files under a directory.
 */
function findTsx(base) {
  const results = new Set();
  if (!existsSync(base)) return [];
  for (const entry of readdirSync(base, { recursive: true })) {
    if (typeof entry === 'string' && entry.endsWith('.tsx')) {
      results.add(join(base, entry));
    }
  }
  return [...results];
}

/**
 * Parse the pen master and return a normalised token map.
 */
export function parsePen(masterPath = PEN) {
  const doc = JSON.parse(readFileSync(masterPath, 'utf8'));
  const variables = doc.variables ?? {};
  const tokens = {};

  for (const [name, entry] of Object.entries(variables)) {
    let dark, light;

    if (entry.type === 'color' && Array.isArray(entry.value)) {
      for (const v of entry.value) {
        if (v.theme?.mode === 'dark') dark = normalizeHex(v.value);
        if (v.theme?.mode === 'light') light = normalizeHex(v.value);
      }
    } else if (entry.type === 'color' && typeof entry.value === 'string') {
      const v = normalizeHex(entry.value);
      dark = v;
      light = v;
    } else {
      continue;
    }

    tokens[name] = { type: entry.type, dark, light };
  }

  return tokens;
}

function normalizeHex(hex) {
  const cleaned = hex.trim().replace('#', '');
  if (cleaned.length === 3) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`;
  }
  return `#${cleaned.toLowerCase()}`;
}

/**
 * Parse base.css and return { name: hexValue } for every --<name>: <hex>
 * in the :root block (dark mode).
 */
export function parseBaseCss(basePath = join(root, 'apps/web/app/tokens/base.css')) {
  const content = readFileSync(basePath, 'utf8');
  const map = {};
  const rootMatch = content.match(/:root\s*\{([\s\S]*?)(?=\[data-theme|\}$)/);
  if (!rootMatch) return map;
  const block = rootMatch[1];
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)) {
    map[m[1]] = normalizeHex(m[2]);
  }
  return map;
}

/**
 * The `[data-theme='day']` block, i.e. the light-climate overrides.
 * A variable absent here keeps its :root value in the day climate.
 */
export function parseBaseDayCss(basePath = join(root, 'apps/web/app/tokens/base.css')) {
  const content = readFileSync(basePath, 'utf8');
  const map = {};
  const dayMatch = content.match(/\[data-theme='day'\]\s*\{([\s\S]*?)\}/);
  if (!dayMatch) return map;
  for (const m of dayMatch[1].matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)) {
    map[m[1]] = normalizeHex(m[2]);
  }
  return map;
}

/**
 * Where a pen variable name differs from the code's own token name, the
 * mapping is stated here instead of guessed. A guessed alias is how
 * `--color-line` became `var(--background-elevated)` — same value in the dark
 * climate, a different colour in the day climate.
 *
 * Every entry is validated: the dark values must match, and the day values
 * must match unless the entry is listed in DAY_DEVIATIONS below.
 */
export const PREFERRED_ALIAS = {
  line: 'border',
  'line-strong': 'border-bright',
  brand: 'accent',
  'brand-hover': 'accent-hover',
  win: 'success',
  loss: 'danger',
  warn: 'warning',
  'background-card': 'background-subtle',
};

/**
 * Aliases whose day value deliberately differs from the pen value.
 *   win          — #3DDC97 on bone is 1.55:1; base.css uses #0F6B41 for AA.
 *   line-strong  — the pen keeps one value for both climates; the day climate
 *                  needs the lighter bone-line, as base.css already documents.
 */
export const DAY_DEVIATIONS = new Set(['win', 'line-strong']);

/**
 * Read theme.css and return a Set of --color-<name> identifiers declared there.
 */
export function readThemeCssPath() {
  return join(root, 'apps/web/app/tokens/theme.css');
}

export function readDeclaredColorNames(themePath = readThemeCssPath()) {
  const content = readFileSync(themePath, 'utf8');
  const names = new Set();
  for (const m of content.matchAll(/(--color-[\w-]+)\s*:/g)) {
    names.add(m[1]);
  }
  return names;
}

/**
 * Decide how to emit a colour token.
 * Returns { kind, css } for alias, or { kind, rootRule, dayRule, colorRule } for literal.
 */
export function decideEmit(name, token, baseVars, existingColors, dayVars = baseVars) {
  const dark = normalizeHex(token.dark ?? '');
  const light = normalizeHex(token.light ?? '');

  if (existingColors.has(`--color-${name}`)) return null;

  // An alias is only taken when it is proven, never guessed. Exact-name match
  // first, then the stated preference. Anything else becomes a literal, which
  // is always correct because it carries the pen value itself.
  const exact = baseVars[`--${name}`] && normalizeHex(baseVars[`--${name}`]) === dark ? name : null;
  const preferred = PREFERRED_ALIAS[name] ?? null;
  const aliasName = exact ?? preferred;

  if (aliasName) {
    const target = baseVars[`--${aliasName}`];
    if (!target) {
      throw new Error(
        `token "${name}": preferred alias --${aliasName} is not declared in the :root block of base.css`,
      );
    }
    if (normalizeHex(target) !== dark) {
      throw new Error(
        `token "${name}": --${aliasName} is ${target} in the dark climate, the pen says ${dark}`,
      );
    }
    const dayValue = normalizeHex(dayVars[`--${aliasName}`] ?? target);
    if (dayValue !== light && !DAY_DEVIATIONS.has(name)) {
      throw new Error(
        `token "${name}": --${aliasName} is ${dayValue} in the day climate, the pen says ${light}. ` +
          'Add it to DAY_DEVIATIONS with the reason, or let it fall back to a literal.',
      );
    }
    return {
      kind: 'alias',
      css: `  --color-${name}: var(--${aliasName});`,
    };
  }

  // Step 2: literal
  return {
    kind: 'literal',
    rootRule: `  --${name}: ${dark};`,
    dayRule: `  --${name}: ${light};`,
    colorRule: `  --color-${name}: var(--${name});`,
  };
}

/**
 * Write tokens.json with sorted keys, 2-space indent, trailing newline.
 */
export function buildTokensJson(tokens) {
  const sorted = {};
  for (const k of Object.keys(tokens).sort()) {
    sorted[k] = tokens[k];
  }
  return `${JSON.stringify({ themes: ['dark', 'light'], variables: sorted }, null, 2)}\n`;
}

/**
 * Build pen-tokens.css content.
 */
export function buildPenCss(tokens, baseVars, existingColors, dayVars = baseVars) {
  const rootLines = [];
  const dayLines = [];
  const themeLines = [];

  for (const [name, token] of Object.entries(tokens)) {
    const result = decideEmit(name, token, baseVars, existingColors, dayVars);
    if (!result) continue;

    if (result.kind === 'alias') {
      themeLines.push(result.css);
    } else {
      rootLines.push(result.rootRule);
      dayLines.push(result.dayRule);
      themeLines.push(result.colorRule);
    }
  }

  let css =
    '/* ============================================\n' +
    '   CryptoDuels Design Tokens — Pen aliases & literals\n' +
    '   Generated by scripts/design/gen-tokens.mjs — do NOT edit by hand\n' +
    '   ============================================ */\n\n';

  if (rootLines.length > 0) {
    css += `:root {\n${rootLines.join('\n')}\n}\n\n`;
  }
  // A fixed ink is the same colour in both climates, so redeclaring it under
  // [data-theme='day'] adds a block that duplicates :root byte for byte. Emit
  // it only when at least one literal actually changes in the day climate.
  const dayDiffers = dayLines.some((line, i) => line !== rootLines[i]);
  if (dayLines.length > 0 && dayDiffers) {
    css += `[data-theme='day'] {\n${dayLines.join('\n')}\n}\n\n`;
  }
  if (themeLines.length > 0) {
    css += `@theme inline {\n${themeLines.join('\n')}\n}\n`;
  }

  return css;
}

/**
 * Check A (drift): compare generated artefacts against committed files.
 * Throws on mismatch.
 */
export function checkDrift(rootPath = root) {
  const tokens = parsePen(join(rootPath, 'design/cryptoduels-master.pen'));
  const baseVars = parseBaseCss(join(rootPath, 'apps/web/app/tokens/base.css'));
  const dayVars = parseBaseDayCss(join(rootPath, 'apps/web/app/tokens/base.css'));
  const existingColors = readDeclaredColorNames(join(rootPath, 'apps/web/app/tokens/theme.css'));

  const expectedJson = buildTokensJson(tokens);
  const expectedCss = buildPenCss(tokens, baseVars, existingColors, dayVars);

  const jsonPath = join(rootPath, 'design/tokens.json');
  const cssPath = join(rootPath, 'apps/web/app/tokens/pen-tokens.css');

  if (existsSync(jsonPath)) {
    const actualJson = readFileSync(jsonPath, 'utf8');
    if (actualJson && actualJson !== expectedJson) {
      throw new Error('design/tokens.json is out of sync — run scripts/design/gen-tokens.mjs');
    }
  }

  if (existsSync(cssPath)) {
    const actualCss = readFileSync(cssPath, 'utf8');
    if (actualCss && actualCss !== expectedCss) {
      throw new Error('pen-tokens.css is out of sync — run scripts/design/gen-tokens.mjs');
    }
  }
}

/**
 * Non-colour suffixes that share a prefix with colour utilities but are
 * not colour tokens themselves (e.g. ring-inset, text-sm, border-2, etc).
 * Kept in one set so the gate can skip them in a single lookup.
 */
const NON_COLOR_SUFFIXES = new Set([
  'collapse',
  'dashed',
  'dotted',
  'inset',
  'offset-2',
  'hidden',
  'none',
  'x',
  'y',
  'y-0',
  'b-0',
  'b',
  't',
  'l',
  'r',
  '0',
  '2',
  '4',
  'left',
  'center',
  'right',
  'balance',
  'pretty',
  'xs',
  'sm',
  'base',
  'lg',
  'xl',
  '2xl',
  '3xl',
  '4xl',
  '5xl',
  '6xl',
  'cover',
  'contain',
  'fixed',
  'local',
  'scroll',
  'clip-text',
  'origin-border',
  'md',
  'inner',
  'auto',
  '1',
]);

/**
 * CSS colour keywords that Tailwind v4 accepts in any colour utility
 * (bg-, text-, border-, etc.) but which are NOT represented as
 * --color-* tokens in theme.css.  Kept here so the gate does not
 * report them as missing.
 */
const CSS_COLOR_KEYWORDS = new Set(['transparent', 'current', 'currentColor', 'inherit']);

/**
 * Check B (usage): scan .tsx files for colour-referencing classes.
 *
 * Candidate tokens = every --color-<name> from:
 *   1. apps/web/app/tokens/theme.css          (project tokens)
 *   2. apps/web/app/tokens/pen-tokens.css     (generated from pen master)
 *   3. apps/web/node_modules/tailwindcss/theme.css (Tailwind default palette, ~288)
 *
 * Every class matching ^(bg|text|border|...)-(.+)$ is checked against the
 * declared set.  A suffix without --color-<suffix> is a violation.
 */
export function checkUsage(rootPath = root) {
  const declared = new Set();
  const contentRe = /(--color-[\w-]+)\s*:/g;

  // 1. theme.css (project tokens)
  const themePath = join(rootPath, 'apps/web/app/tokens/theme.css');
  if (existsSync(themePath)) {
    for (const m of readFileSync(themePath, 'utf8').matchAll(contentRe)) {
      declared.add(m[1]);
    }
  }

  // 2. pen-tokens.css (generated)
  const penCssPath = join(rootPath, 'apps/web/app/tokens/pen-tokens.css');
  if (existsSync(penCssPath)) {
    const penContent = readFileSync(penCssPath, 'utf8');
    if (penContent) {
      for (const m of penContent.matchAll(contentRe)) {
        declared.add(m[1]);
      }
    }
  }

  // 3. Tailwind's default palette (~288 entries)
  const twPath = join(rootPath, 'apps/web/node_modules/tailwindcss/theme.css');
  if (!existsSync(twPath)) {
    throw new Error(
      'Check B cannot proceed: apps/web/node_modules/tailwindcss/theme.css not found — ' +
        'run `pnpm install` to install Tailwind before re-running this gate.',
    );
  }
  for (const m of readFileSync(twPath, 'utf8').matchAll(contentRe)) {
    declared.add(m[1]);
  }

  checkUsage._declaredCount = declared.size;

  // Custom shadow names from base.css (e.g. glow, hover) — not colour tokens.
  const shadowNames = new Set();
  const shadowPath = join(rootPath, 'apps/web/app/tokens/base.css');
  if (existsSync(shadowPath)) {
    for (const m of readFileSync(shadowPath, 'utf8').matchAll(/(--shadow-[\w-]+)\s*:/g)) {
      shadowNames.add(m[1].replace(/^--shadow-/, ''));
    }
  }

  // ── Scan .tsx files ──
  const classRe =
    /^(bg|text|border|fill|stroke|ring|from|via|to|divide|outline|decoration|caret|accent|shadow)-(.+)$/;
  const violations = [];
  const seen = new Set();

  for (const file of [
    ...findTsx(join(rootPath, 'apps/web/src')),
    ...findTsx(join(rootPath, 'apps/web/app')),
  ]) {
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Only extract classes from lines that carry a className/class assignment.
      // Lines that are just test descriptions, comments, or other text are skipped.
      if (
        !/[cC]lass[Nn]ame|class:|className\(|[cC]lass\{/.test(line) &&
        // Also skip lines that are clearly test descriptions or comments
        (line.trim().startsWith('it(') ||
          line.trim().startsWith('expect(') ||
          line.trim().startsWith('//') ||
          line.trim().startsWith('/*') ||
          line.trim().startsWith('*'))
      )
        continue;
      const strings = extractClassStrings(line);
      for (const raw of strings) {
        for (const cls of raw.split(/\s+/)) {
          // Strip variant prefix (last :)
          const base = cls.split(':').pop();
          // Strip opacity suffix (/...)
          const baseNoOp = base.split('/')[0];
          // Strip trailing punctuation from class names
          const cleaned = baseNoOp.replace(/[,;:}\])]+$/, '');
          if (/[[$]/.test(cleaned) || cleaned.startsWith('-') || cleaned === '') continue;

          // ring-offset-* is a special utility (ring-offset-color) — check the
          // colour suffix directly (ring-offset-background → background).
          const ringOffsetMatch = /^ring-offset-(.+)$/.exec(cleaned);
          if (ringOffsetMatch) {
            const name = ringOffsetMatch[1];
            if (!NON_COLOR_SUFFIXES.has(name) && !CSS_COLOR_KEYWORDS.has(name)) {
              if (!declared.has(`--color-${name}`)) {
                const key = `${file}:${i + 1}:${cls}`;
                if (!seen.has(key)) {
                  seen.add(key);
                  violations.push({ file, line: i + 1, clazz: cls });
                }
              }
            }
            continue;
          }

          const m = cleaned.match(classRe);
          if (!m) continue;
          let name = m[2];
          // Handle direction-prefixed compounds (border-t-accent → t-accent → accent)
          const dirMatch = /^([tblrx]-)(.+)$/.exec(name);
          if (dirMatch) name = dirMatch[2];
          if (NON_COLOR_SUFFIXES.has(name)) continue;
          // shadow-sm, shadow-glow, etc. are shadow names, not colour tokens
          if (m[1] === 'shadow' && shadowNames.has(name)) continue;
          // Built-in CSS colour keywords accepted by any colour utility
          if (CSS_COLOR_KEYWORDS.has(name)) continue;
          if (!declared.has(`--color-${name}`)) {
            const key = `${file}:${i + 1}:${cls}`;
            if (!seen.has(key)) {
              seen.add(key);
              violations.push({ file, line: i + 1, clazz: cls });
            }
          }
        }
      }
    }
  }

  return violations;
}

/**
 * Extract all quoted strings from a line of code.
 */
function extractClassStrings(line) {
  const results = [];
  for (const m of line.matchAll(/['"`]([^'"`]*?)['"`]/g)) {
    results.push(m[1]);
  }
  return results;
}

// ── CLI (runs only when executed directly, not when imported) ──────────────

async function main() {
  const tokens = parsePen();
  const baseVars = parseBaseCss();
  const dayVars = parseBaseDayCss();
  const existingColors = readDeclaredColorNames();

  const jsonContent = buildTokensJson(tokens);
  const cssContent = buildPenCss(tokens, baseVars, existingColors, dayVars);

  writeFileSync(join(root, 'design/tokens.json'), jsonContent);
  writeFileSync(join(root, 'apps/web/app/tokens/pen-tokens.css'), cssContent);

  console.log(`Generated design/tokens.json (${Object.keys(tokens).length} tokens)`);
  console.log('Generated pen-tokens.css');
}

if (process.argv[1]?.endsWith('gen-tokens.mjs')) {
  main();
}
