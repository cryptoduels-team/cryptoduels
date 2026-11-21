#!/usr/bin/env node
/**
 * Operator nonce gate (S3, audit-prevention-gates).
 *
 * Every operator-EOA transaction must carry the nonce the NonceQueue handed
 * out. A flow that rides viem's nonceManager instead leaves two nonce
 * trackers on one EOA, and a collision burns the other flow's transaction.
 * The reference pattern is the NonceQueue adapter
 * (apps/worker/src/duels/adapters/viem-vault-adapter.ts):
 * nonceQueue.enqueue(key, (nonce) => ...) and send with that nonce —
 * either explicitly, or through the simulateContract({ ..., nonce }) whose
 * request is sent. A file that sends with explicit `nonce` properties must
 * show NonceQueue consumption (.enqueue() from a queue receiver) —
 * otherwise the nonce may be sourced from a second tracker
 * (viem nonceManager).
 *
 * Rules:
 *   N1  every writeContract( call site in apps/worker/src passes a nonce:
 *       an explicit `nonce` property in its argument object, or a
 *       single-identifier argument produced by a preceding
 *       simulateContract({ ..., nonce ... }) in the same file (the
 *       adapter's request variable). Captured references — `const X =
 *       <expr>.writeContract`, optionally `... writeContract as T` and/or
 *       `... writeContract.bind(...)`
 *       — are writeContract( call sites: every `X(` must satisfy N1 the
 *       same way (a binding that is never called is not a finding)
 *   N2  a file that cannot satisfy N1 must be listed in
 *       scripts/baselines/operator-nonce-allowlist.json with a reason
 *   N3  an allowlist entry whose file no longer has a nonceless site is
 *       stale and fails — the entry dies with the site it excused
 *
 * Structural scan (like check-alert-contract): regex over comment-stripped
 * source, no AST. Fail-closed: anything it cannot read structurally counts
 * as nonceless.
 *
 * shortcut: bindings are tracked only as "const X = <chain>.writeContract[ as T][.bind(...)][ as T]"; renamed destructures ({ writeContract: send }) and the parenthesized "(x as T).bind(x)" form are invisible to the gate, catch them by review until an AST pass is justified.
 *
 * Exit 1 with the offending file:line. Pure: reads a tree + one JSON,
 * writes stdout.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { isMain } from './lib/is-main.mjs';

/** `nonce` as a property, colon, comma, or trailing shorthand. */
const NONCE_PROP = /\bnonce\s*[:,}\]]/;
/** A single-identifier argument list (possibly with a trailing comma). */
const SINGLE_IDENT = /^([A-Za-z_$][\w$]*)\s*,?\s*$/;
/**
 * A captured writeContract reference:
 * `const X = <expr>.writeContract`, optionally with a type assertion
 * (`... writeContract as T`) and/or a trailing `.bind(...)` call, in either
 * order (`... writeContract[ as T][.bind(...)][ as T]`). `X` is a
 * write-binding: every `X(` must satisfy N1 like a direct writeContract( call.
 */
const WRITE_BINDING =
  /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*[\w$]+(?:\.[\w$]+)*\.writeContract(?:\s+as\s+[^;\n]+)?(?:\s*\.\s*bind\s*\([^;()]*\))?(?:\s+as\s+[^;\n]+)?\s*;/g;

/**
 * F2 marker: NonceQueue consumption — the real tree consumes through a queue
 * receiver (`nonceQueue.enqueue(` / `queue.enqueue(`), so the marker is
 * anchored to those receivers instead of any `.enqueue(`.
 */
const QUEUE_CONSUMPTION_MARKER = /(?:nonceQueue|queue)\.enqueue\(/;

/**
 * Blank comments AND string/template contents, preserving newlines and
 * quotes. Keeps line numbers intact and makes paren balancing immune to
 * parentheses inside comments or strings.
 */
export function stripComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  const blank = (ch) => (ch === '\n' ? '\n' : ' ');
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
    } else if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        out += blank(source[i]);
        i += 1;
      }
      out += '  ';
      i += 2;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\') {
          out += '  ';
          i += 2;
        } else {
          out += source[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
      }
      if (i < n) {
        out += quote;
        i += 1;
      }
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/**
 * Text between the balanced parens opening at openParen. Returns '' when
 * they never balance — that call is structurally unreadable and must be
 * treated as nonceless (fail-closed).
 */
function balancedBlock(source, openParen) {
  let depth = 0;
  for (let i = openParen; i < source.length; i += 1) {
    if (source[i] === '(') depth += 1;
    else if (source[i] === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openParen + 1, i);
    }
  }
  return '';
}

/**
 * writeContract call sites: line number, argument text, and the index of
 * the call (used to bound the simulateContract search). Also includes the
 * call sites of captured writeContract references (`const X = <expr>
 * .writeContract[.bind(...)]` → every `X(`). Expects comment-stripped
 * source.
 */
export function findWriteContractSites(source) {
  const sites = [];
  for (const m of source.matchAll(/writeContract\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    sites.push({
      index: m.index,
      line: source.slice(0, open).split('\n').length,
      args: balancedBlock(source, open),
    });
  }
  const bindings = new Set();
  for (const m of source.matchAll(WRITE_BINDING)) bindings.add(m[1]);
  for (const name of bindings) {
    for (const m of source.matchAll(new RegExp(`\\b${name}\\s*\\(`, 'g'))) {
      const open = m.index + m[0].length - 1;
      sites.push({
        index: m.index,
        line: source.slice(0, open).split('\n').length,
        args: balancedBlock(source, open),
      });
    }
  }
  return sites;
}

/**
 * Whether one writeContract site passes a nonce.
 *  (a) explicit `nonce` property in the argument object, or
 *  (b) the single-identifier adapter pattern: `const { id } = await ...
 *      simulateContract({ ..., nonce ... })` strictly before the call,
 *      where `id` is the identifier that is sent.
 */
export function siteHasNonce(source, site) {
  const args = site.args.trim();
  if (NONCE_PROP.test(args)) return true;
  const id = SINGLE_IDENT.exec(args);
  if (!id) return false;
  const pattern = new RegExp(
    `const\\s*\\{\\s*${id[1]}\\s*\\}\\s*=\\s*await\\s+[^;{]*?simulateContract\\(\\{`,
    'g',
  );
  let best = null;
  for (const m of source.matchAll(pattern)) {
    if (m.index > site.index) break;
    best = m;
  }
  if (!best) return false;
  // The match ends at "({" — the paren is the second-to-last character.
  const open = best.index + best[0].length - 2;
  return NONCE_PROP.test(balancedBlock(source, open));
}

/**
 * Validate a scanned file set against the allowlist.
 * @param files     [{ file, text }] — repo-relative path + raw source
 * @param allowlist [{ file, reason }]
 * @returns list of human-readable violations
 */
export function checkOperatorNonce(files, allowlist = []) {
  const problems = [];
  const allow = new Map();
  for (const entry of allowlist) {
    if (!entry || typeof entry.file !== 'string' || entry.file === '') {
      problems.push('operator-nonce allowlist: entry without a file');
      continue;
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      problems.push(
        `operator-nonce allowlist: ${entry.file} has no reason — N2 requires a documented reason`,
      );
    }
    allow.set(entry.file, entry.reason);
  }

  const flagged = new Map(); // file -> nonceless site count
  for (const { file, text } of files) {
    const source = stripComments(text);
    let explicitNonce = false;
    for (const site of findWriteContractSites(source)) {
      if (siteHasNonce(source, site)) {
        if (NONCE_PROP.test(site.args.trim())) explicitNonce = true;
        continue;
      }
      flagged.set(file, (flagged.get(file) ?? 0) + 1);
      if (!allow.has(file)) {
        problems.push(
          `${file}:${site.line} — writeContract() without a queue nonce (no explicit nonce, no ` +
            `simulateContract-with-nonce) — route the send through NonceQueue ` +
            `(pattern: apps/worker/src/duels/adapters/viem-vault-adapter.ts) or add a reasoned ` +
            `entry to scripts/baselines/operator-nonce-allowlist.json`,
        );
      }
    }
    // F2: an explicit `nonce` property can be sourced from a second tracker
    // (`nonce: await getTransactionCount()`). A file that sends with explicit
    // nonces must also show NonceQueue consumption (.enqueue() from a queue
    // receiver) in the same file — a marker-level guarantee, not a nonce
    // provenance one.
    if (explicitNonce && !allow.has(file) && !QUEUE_CONSUMPTION_MARKER.test(source)) {
      problems.push(
        `${file} — writeContract nonce is explicit but the file must show NonceQueue ` +
          `consumption (.enqueue() from a queue receiver) — the nonce may come from a ` +
          `second tracker (viem nonceManager); consume it through NonceQueue.enqueue ` +
          `(pattern: apps/worker/src/duels/adapters/viem-vault-adapter.ts) or add a reasoned ` +
          `entry to scripts/baselines/operator-nonce-allowlist.json`,
      );
    }
  }

  for (const file of [...allow.keys()].sort()) {
    if (!files.some((f) => f.file === file)) {
      problems.push(`operator-nonce allowlist: ${file} is not in the scanned tree — stale entry`);
    } else if (!flagged.has(file)) {
      problems.push(
        `operator-nonce allowlist: ${file} no longer has a nonceless writeContract — remove the stale entry`,
      );
    }
  }
  return problems;
}

function walkTs(root, dir = root) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTs(root, full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

if (isMain(import.meta.url)) {
  const root = process.cwd();
  const srcRoot = join(root, 'apps', 'worker', 'src');
  const allowPath = join(root, 'scripts', 'baselines', 'operator-nonce-allowlist.json');
  if (!existsSync(allowPath)) {
    console.error(`operator nonce gate: ${allowPath} is missing`);
    process.exit(1);
  }
  const spec = JSON.parse(readFileSync(allowPath, 'utf8'));
  const allowlist = Array.isArray(spec?.entries) ? spec.entries : null;
  if (!allowlist) {
    console.error('operator nonce gate: allowlist must be { "entries": [{ file, reason }] }');
    process.exit(1);
  }
  const files = walkTs(srcRoot).map((full) => ({
    // Forward slashes: the allowlist is committed and must match on Windows too.
    file: relative(root, full).split(sep).join('/'),
    text: readFileSync(full, 'utf8'),
  }));
  const problems = checkOperatorNonce(files, allowlist);
  if (problems.length > 0) {
    console.error(`operator nonce gate: ${problems.length} problem(s)`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `operator nonce gate: OK — ${files.length} files scanned, ` +
      `${allowlist.length} allowlisted with reasons`,
  );
}
