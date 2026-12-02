#!/usr/bin/env node
/**
 * CI gate (KG-B, PR-1806 R4-K ledger row): validate the FORMAT of
 * comma-separated URL env vars in the .env.example documentation surface.
 *
 * WHAT THIS GATE ACTUALLY GUARANTEES (re-judgment JD-A-1806-2 finding 1 —
 * the guarantee must be worded honestly): it validates the DOCUMENTED value
 * in the dot-env-example files on a scheduled cadence. The value ops actually sets
 * in the Railway/Vercel dashboard is NOT readable by CI — a typo there is
 * still only caught by the client's fail-soft drop (JD-W-1806 class). This
 * gate kills the documentation-drift class (like incident #557 for check-
 * env-sync) and forces the placeholder to stay a working example.
 *
 * Run: node scripts/check-env-format.mjs (repo root).
 * Exit 0 = all valid (or unset). Exit 1 = malformed entries OR no file read
 * (a gate that measured nothing must not look green — same doctrine as
 * check-comments.mjs).
 */

import { readFileSync } from 'node:fs';

import { dirname, join, resolve } from 'node:path';

import { fileURLToPath } from 'node:url';

/**
 * URL-list env vars this gate guards, with the schemes each legitimately
 * accepts (JD-B-004: RONIN_RPC_FALLBACK_URLS is the worker-side fund-adjacent
 * list; wss: belongs to WS vars, NOT RPC lists).
 * Extend this list deliberately — a var missing here is NOT validated.
 * Scheme sets are shared with the client filter (apps/web/src/wallet/config/
 * wagmi.ts) — keep both in sync on purpose.
 */
const SCHEMES = {
  rpc: (protocol) => protocol === 'https:' || protocol === 'http:',
  ws: (protocol) => protocol === 'wss:' || protocol === 'ws:',
};

export const URL_LIST_ENVS = [
  { key: 'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS', scheme: 'rpc' },
  { key: 'RONIN_RPC_FALLBACK_URLS', scheme: 'rpc' },
];

const ENV_EXAMPLE_PATHS = ['apps/web/.env.example', 'apps/worker/.env.example'];

/**
 * Validate one comma-separated URL list value against an allowed scheme set.
 * @param {string} value raw env value (undefined/'' = unset → valid)
 * @param {(protocol: string) => boolean} isAllowedScheme
 * @returns {{ ok: true, urls: string[] } | { ok: false, errors: string[] }}
 */
export function validateUrlList(value, isAllowedScheme = SCHEMES.rpc) {
  if (value === undefined || value === null) return { ok: true, urls: [] };
  if (typeof value !== 'string') {
    // JD-B-007: the module is exported and test-visible — a non-string must
    // fail the gate, not crash it.
    return { ok: false, errors: [`value is not a string (${typeof value})`] };
  }
  if (value.trim() === '') return { ok: true, urls: [] };
  const errors = [];
  const urls = [];
  for (const raw of value.split(',')) {
    const url = raw.trim();
    if (url.length === 0) continue; // stray trailing comma — tolerated
    try {
      const parsed = new URL(url);
      if (!isAllowedScheme(parsed.protocol)) {
        errors.push(`'${url}': scheme '${parsed.protocol}' not allowed (http(s)/wss only)`);
        continue;
      }
      urls.push(url);
    } catch {
      errors.push(`'${url}': not a parseable URL`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, urls };
}

/**
 * Parse a .env.example file into { KEY: value }.
 *dotenv-compatible for the shapes this repo uses: skips blanks and whole-line
 * comments, strips a matched quote pair, tolerates '=' inside values, and
 * strips `export ` prefixes and unquoted inline ` # comment` tails
 * (JD-B-006/008 parser fail-open classes).
 */
export function parseEnvExample(source) {
  const vars = {};
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    let body = trimmed;
    const exportPrefix = body.match(/^export\s+(?=[A-Z_][A-Z0-9_]*=)/);
    if (exportPrefix) body = body.slice(exportPrefix[0].length);
    const eq = body.indexOf('=');
    if (eq <= 0) continue;
    const key = body.slice(0, eq).trim();
    let value = body.slice(eq + 1).trim();
    const quoted = value.match(/^"(.*)"$/s) ?? value.match(/^'(.*)'$/s);
    if (quoted) {
      value = quoted[1]; // matched pair only — asymmetric quotes stay visible
    } else {
      // Unquoted: an inline comment tail is a comment, not part of the value.
      const hashAt = value.search(/\s#/);
      if (hashAt !== -1) value = value.slice(0, hashAt).trim();
    }
    if (key) vars[key] = value;
  }
  return vars;
}

/**
 * Run the gate against a repo root. Returns the failure count.
 * Exported so the exit behavior is testable (JD-A-1806-2 finding 3).
 * @param {string} rootDir repo root (default: this file's project root)
 */
export function runGate(rootDir = defaultRoot()) {
  let failures = 0;
  let filesRead = 0;
  for (const relPath of ENV_EXAMPLE_PATHS) {
    const envPath = join(rootDir, relPath);
    let source;
    try {
      source = readFileSync(envPath, 'utf8');
    } catch {
      continue;
    }
    filesRead++;
    const vars = parseEnvExample(source);
    for (const { key, scheme } of URL_LIST_ENVS) {
      if (!(key in vars)) continue; // unset → optional, valid
      const result = validateUrlList(vars[key], SCHEMES[scheme]);
      if (!result.ok) {
        failures++;
        console.error(`[env-format] ${relPath} ${key}:`);
        for (const error of result.errors) {
          // Repo-controlled single-line text; no argv/shell sink exists.
          console.error(`  - ${error}`);
        }
      }
    }
  }
  if (filesRead === 0) {
    // Doctrine (check-comments.mjs): a gate that measured nothing must not
    // look green — e.g. invoked from a subdirectory with wrong paths.
    console.error('[env-format] no .env.example file could be read — gate measured nothing.');
    return ++failures;
  }
  return failures;
}

function defaultRoot() {
  // Resolved from this module (ci-local.mjs pattern), NOT cwd — so running
  // from apps/web or scripts/ still measures the repo (JD-A-1806-2 finding 2).
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

function main() {
  const failures = runGate();
  if (failures > 0) {
    console.error(
      `\n[env-format] ${failures} malformed URL list env var(s) in .env.example. ` +
        `Fix the placeholder before merging — the client would silently drop these ` +
        `(fail-soft) and the redundancy they document would not exist.`,
    );
    process.exit(1);
  }
  console.log('[env-format] all URL list env vars valid.');
}

// Direct-invocation guard resolved from URLs, not a string suffix (the
// ci-local.mjs pattern — a differently-named importer must not trigger main).
const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
