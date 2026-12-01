#!/usr/bin/env node
/**
 * CI gate (KG-B, PR-1806 R4-K ledger row): validate the FORMAT of
 * comma-separated URL env vars before they reach a deploy.
 *
 * WHY this exists: NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS is OPTIONAL. A typo
 * used to throw at config build (took down every interactive route —
 * JD-W-1806); the fix made the client fail-soft (drop + console.warn), but a
 * browser-console warn in an ssr:false subtree never reaches server logs.
 * Ops could believe failover is configured while it silently isn't. This gate
 * closes that gap at deploy time: the deploy fails loudly, users never do.
 *
 * Scope: comma-separated URL list envs declared in URL_LIST_ENVS, validated
 * against each app's .env.example (the only surface CI can read). The runtime
 * client keeps the fail-soft drop — defense in depth, not a duplicate.
 *
 * Exit 0 = all valid (or unset). Exit 1 = malformed entries found.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The comma-separated URL env vars this gate guards. Extend this list — a var
 * missing here is NOT validated (the allowlist default is fail-open for new
 * vars, so adding one requires touching this file deliberately).
 */
export const URL_LIST_ENVS = ['NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS'];

/**
 * Validate one comma-separated URL list value.
 * @param {string} value raw env value ('' or undefined = unset → valid)
 * @returns {{ ok: true, urls: string[] } | { ok: false, errors: string[] }}
 */
export function validateUrlList(value) {
  if (value === undefined || value === null || value.trim() === '') {
    return { ok: true, urls: [] };
  }
  const errors = [];
  const urls = [];
  for (const raw of value.split(',')) {
    const url = raw.trim();
    if (url.length === 0) continue; // stray trailing comma — tolerated
    try {
      const parsed = new URL(url);
      // Same contract as wagmi.ts's client-side filter (JD-A-1806-03):
      // only http(s) is a usable RPC endpoint — URL() alone would admit
      // ftp:/javascript:/data: schemes that fail opaquely at request time.
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.push(`'${url}': non-http(s) scheme '${parsed.protocol}'`);
        continue;
      }
      urls.push(url);
    } catch {
      errors.push(`'${url}': not a parseable URL`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, urls };
}

/** Parse a .env.example file into { KEY: value } (ignores comments/blank). */
export function parseEnvExample(source) {
  const vars = {};
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key) vars[key] = value;
  }
  return vars;
}

function main() {
  let failures = 0;
  for (const app of ['apps/web', 'apps/worker']) {
    const envPath = join(app, '.env.example');
    let source;
    try {
      source = readFileSync(envPath, 'utf8');
    } catch {
      continue; // app without .env.example — nothing to validate there
    }
    const vars = parseEnvExample(source);
    for (const key of URL_LIST_ENVS) {
      if (!(key in vars)) continue; // unset → optional, valid
      const result = validateUrlList(vars[key]);
      if (!result.ok) {
        failures++;
        console.error(`[env-format] ${envPath} ${key}:`);
        for (const error of result.errors) {
          console.error(`  - ${error}`);
        }
      }
    }
  }
  if (failures > 0) {
    console.error(
      `\n[env-format] ${failures} malformed URL list env var(s) in .env.example. ` +
        `Fix the placeholder before deploy — the client would silently drop these ` +
        `(fail-soft) and the redundancy they provide would not exist.`,
    );
    process.exit(1);
  }
  console.log('[env-format] all URL list env vars valid.');
}

// node --test imports this module for the exported functions; only run the
// gate when executed directly.
const invokedDirectly = process.argv[1]?.endsWith('check-env-format.mjs') ?? false;
if (invokedDirectly) main();
