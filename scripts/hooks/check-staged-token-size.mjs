#!/usr/bin/env node
/**
 * Pre-commit token budget gate.
 *
 * A file costs an agent roughly `bytes / 4` tokens to read, so a file above
 * 5,000 tokens is a file nobody reads in full: the agent skims it, misses the
 * rule buried at line 700, and the knowledge is lost while the file looks fine.
 * This gate keeps that from happening silently.
 *
 * Differential, same rule as the F3-G7 LoC gate in scripts/check-file-size.mjs:
 * it BLOCKS only the file this commit pushes across the budget. 223 tracked
 * files already exceed it (docs, skills, fixtures); an absolute gate would
 * freeze the repository and the team would learn to bypass the hook. Run
 * `pnpm check:token-size <path…>` to see every path that is already over.
 *
 * Why pre-commit and not pre-push (where the LoC gate lives): the LoC gate
 * guards the PR, this one guards the diff. A file that is too big to read is a
 * problem the moment it is written, not when it is pushed.
 *
 * Exempt: files nobody authors — lockfiles, codegen and build output, captured
 * golden fixtures, binaries, minified bundles, editor leftovers. Markdown is
 * NOT exempt: documentation is exactly what an agent must read whole.
 *
 * Exit code: 0 when nothing crosses; 1 when at least one file crosses.
 */

import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Tokens are estimated as bytes / 4 — the usual English-prose ratio. */
export const BYTES_PER_TOKEN = 4;

/** Budget for a single file. */
export const MAX_TOKENS = 5000;

/** Byte equivalent of MAX_TOKENS. */
export const MAX_BYTES = MAX_TOKENS * BYTES_PER_TOKEN;

/**
 * Paths nobody authors by hand: a machine writes them, a build emits them, or
 * they are not text at all. Splitting them is not a code change, so gating
 * them only produces noise.
 */
export const EXCLUDED_PATTERNS = Object.freeze([
  // Lockfiles — written by the package manager, never edited.
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock|foundry\.lock)$/,
  // Codegen and build output.
  /(^|\/)(generated|dist|\.next|\.turbo|coverage|typechain|typechain-types|artifacts|cache|deployments|out|__generated__)\//,
  // Captured fixtures: data recorded from a run, not written.
  /(^|\/)(tests\/golden|__golden__|__snapshots__)\//,
  // Vendored third-party source: copied verbatim on purpose, because its value is
  // being identical to what runs on chain (contracts/contracts/vendor/VRF.sol is
  // the ECVRF verifier Ronin's coordinator ships). Nobody authors it here, so
  // splitting it to fit a reading budget would destroy the only reason it exists.
  /(^|\/)vendor\//,
  // Binaries: bytes/4 means nothing and no agent reads them.
  /\.(png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|pdf|zip|gz|tgz|wasm|so|dll|exe|node|bin)$/i,
  // Minified bundles.
  /\.min\.(js|css)$/,
  // Editor leftovers that should never be committed anyway.
  /\.(bak|orig|rej)$/,
  // Vendored agent skills: copied verbatim from their upstream repo (Apache-2.0
  // impeccable, MIT unslop-ui). Same grounds as vendor/: nobody authors these
  // bytes here, and splitting upstream skill references would desynchronize
  // them from the source they must stay identical to.
  /(^|\/)\.pi\/skills\/(impeccable|unslop-ui)\//,
]);

/** Estimate the tokens a file costs an agent to read. */
export function estimateTokens(bytes) {
  return Math.ceil(bytes / BYTES_PER_TOKEN);
}

/** Decide whether a path is outside the gate (nobody authors it). */
export function isExcluded(filePath) {
  const p = filePath.replace(/\\/g, '/');
  return EXCLUDED_PATTERNS.some((re) => re.test(p));
}

/**
 * Decide the status of one file. Pure — the caller resolves the byte counts.
 *
 *   excluded             → exempt path
 *   ok                   → at or under budget, or shrinking under it
 *   crossed              → new file over budget, or ≤budget → >budget now
 *   over-but-not-crossed → already over at HEAD, so this commit is not the
 *                          one that created the debt → silent
 *
 * `baselineBytes` has three states and they are NOT interchangeable:
 *   - `number`    → the blob at HEAD; decides over-but-not-crossed
 *   - `null`      → no baseline blob (new file)
 *   - `undefined` → no baseline was looked up at all (absolute check, manual mode)
 * Both `null` and `undefined` fall through to `crossed`; only formatBlock's
 * message tells them apart.
 */
export function evaluateFile({ filePath, currentBytes, baselineBytes }) {
  if (isExcluded(filePath)) {
    return { status: 'excluded', filePath, currentBytes, baselineBytes };
  }
  if (currentBytes <= MAX_BYTES) {
    return { status: 'ok', filePath, currentBytes, baselineBytes };
  }
  if (baselineBytes !== null && baselineBytes > MAX_BYTES) {
    return { status: 'over-but-not-crossed', filePath, currentBytes, baselineBytes };
  }
  return { status: 'crossed', filePath, currentBytes, baselineBytes };
}

/** Thousands separator, independent of the host locale. */
function fmt(n) {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Build the blocking message. A gate that says "too big" without saying how to
 * split teaches nothing: the next commit repeats the same file.
 */
export function formatBlock(results) {
  const crossed = results.filter((r) => r.status === 'crossed');
  if (crossed.length === 0) return null;

  const lines = [
    '',
    `BLOCKED: token budget — ${crossed.length} staged file(s) over ${fmt(MAX_TOKENS)} tokens`,
    `         Tokens ≈ bytes / 4, so the budget is ${fmt(MAX_BYTES)} bytes per file.`,
    '         A file this big is not read whole, so its content stops being knowledge.',
    '',
  ];

  for (const r of crossed) {
    const detail =
      r.baselineBytes === undefined
        ? '(no baseline — absolute check)'
        : r.baselineBytes === null
          ? '(new file)'
          : `(was ${fmt(estimateTokens(r.baselineBytes))} → now ${fmt(estimateTokens(r.currentBytes))})`;
    lines.push(
      `  - ${r.filePath}: ${fmt(estimateTokens(r.currentBytes))} tokens ` +
        `(${fmt(r.currentBytes)} bytes, limit ${fmt(MAX_TOKENS)}) ${detail}`,
    );
  }

  lines.push(
    '',
    'How to split it (deleting code is not splitting):',
    '  1. One file, one job. Move the second responsibility to its own module and import it.',
    '  2. Data out of code. Constants, fixtures and long literals go to a data file;',
    '     for a skill document, the overflow goes to references/ next to SKILL.md.',
    '  3. Documentation: split by topic into separate documents and link them from an index.',
    '  4. Generated or captured files are never split — add the path to EXCLUDED_PATTERNS',
    '     in scripts/hooks/check-staged-token-size.mjs with the reason, and say so in the commit.',
    '  5. Re-check the result before committing:',
    '       pnpm check:token-size <path>',
    '',
  );

  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/*  git plumbing                                                       */
/* ------------------------------------------------------------------ */

const ZERO_SHA_RE = /^0+$/;

function git(args, opts = {}) {
  return spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

/**
 * Staged files as `{ path, newSha, oldSha }`, read from one raw diff.
 *
 * `--no-renames` keeps the -z layout to one path per record: a rename arrives
 * as delete + add, and deletes are filtered out upstream by `--diff-filter`.
 *
 * Returns `complete: false` when the stream did not parse cleanly (a non-empty
 * field that is not a `:` header, or a trailing header with no path). The caller
 * must warn in that case: a truncated parse that silently returns fewer entries
 * is indistinguishable from "fewer files staged".
 */
export function parseRawDiffZ(stdout) {
  const fields = stdout.split('\0');
  const entries = [];
  let complete = true;

  for (let i = 0; i + 1 < fields.length; i += 2) {
    const header = fields[i];
    const path = fields[i + 1];
    if (header === '' && path === '') break; // trailing NUL pair
    if (!header.startsWith(':') || path === '') {
      complete = false;
      break;
    }
    const [oldSha, newSha] = header.slice(1).split(' ').slice(2, 4);
    entries.push({ path, oldSha, newSha });
  }

  // A field left over after the pairs means a header was cut off from its path.
  const consumed = entries.length * 2;
  if (fields[consumed] !== undefined && fields[consumed] !== '') complete = false;
  return { entries, complete };
}

/**
 * Split entries into those whose current blob size is known and those it is
 * not. Pure, so the fail-safe warning path is testable without git.
 */
export function partitionEntries(entries, sizes) {
  const measured = [];
  const unmeasured = [];
  for (const e of entries) {
    const currentBytes = sizes.get(e.newSha);
    if (currentBytes === undefined) {
      unmeasured.push(e.path);
      continue;
    }
    measured.push({ entry: e, currentBytes, baselineBytes: sizes.get(e.oldSha) ?? null });
  }
  return { measured, unmeasured };
}

/** Blob sizes for a set of object ids, in one `cat-file` call. */
export function sizesFromShas(shas, runGit = git) {
  const wanted = [...new Set(shas.filter((s) => s && !ZERO_SHA_RE.test(s)))];
  const sizes = new Map();
  if (wanted.length === 0) return sizes;

  const out = runGit(['cat-file', '--batch-check=%(objectname) %(objectsize)'], {
    input: `${wanted.join('\n')}\n`,
  });
  // null means "could not measure". An empty map here is indistinguishable from
  // "nothing to measure": the caller would drop every entry and exit 0, which
  // reports an enforcement failure as success.
  if (out.status !== 0) return null;

  // `--batch-check` answers one line per input line, in order. Pair by index:
  // the diff reports abbreviated ids and the answer carries the full id, so
  // keying by the returned objectname would miss every lookup.
  const lines = out.stdout.split('\n');
  for (let i = 0; i < wanted.length; i += 1) {
    const parts = (lines[i] ?? '').trim().split(' ');
    const size = parts[1];
    if (size && size !== 'missing') sizes.set(wanted[i], Number(size));
  }
  return sizes;
}

/* ------------------------------------------------------------------ */
/*  modes                                                              */
/* ------------------------------------------------------------------ */

/** A gate that cannot measure must say so: silence reads as "all clear". */
function warnNotEnforced(reason) {
  process.stderr.write(
    `WARN: token budget gate skipped — ${reason}. The budget is NOT enforced on this commit.\n`,
  );
}

/** Hook mode: the staged set, compared against HEAD. */
function evaluateStaged() {
  const diff = git(['diff', '--cached', '--raw', '-z', '--no-renames', '--diff-filter=AMT']);
  if (diff.status !== 0) {
    warnNotEnforced('git diff failed');
    return [];
  }

  const parsed = parseRawDiffZ(diff.stdout);
  if (!parsed.complete) {
    warnNotEnforced('could not parse the staged diff');
    return [];
  }
  const { entries } = parsed;
  if (entries.length === 0) return [];

  const sizes = sizesFromShas(entries.flatMap((e) => [e.newSha, e.oldSha]));
  if (sizes === null) {
    warnNotEnforced('could not read the staged blob sizes');
    return [];
  }

  const { measured, unmeasured } = partitionEntries(entries, sizes);
  if (unmeasured.length > 0) {
    warnNotEnforced(`could not measure ${unmeasured.join(', ')}`);
  }
  return measured.map((m) =>
    evaluateFile({
      filePath: m.entry.path,
      currentBytes: m.currentBytes,
      baselineBytes: m.baselineBytes,
    }),
  );
}

/** Manual mode: every named path, absolute — no baseline, so debt is visible. */
function evaluatePaths(paths) {
  return paths
    .map((path) => {
      let bytes;
      try {
        bytes = statSync(path).size;
      } catch {
        process.stderr.write(`WARN: token budget gate — cannot read ${path}, skipped.\n`);
        return null;
      }
      return evaluateFile({ filePath: path, currentBytes: bytes, baselineBytes: undefined });
    })
    .filter(Boolean);
}

function main() {
  const args = process.argv.slice(2);
  const results = args.length > 0 ? evaluatePaths(args) : evaluateStaged();

  const block = formatBlock(results);
  if (block !== null) {
    process.stderr.write(block);
    process.exit(1);
  }
  process.exit(0);
}

const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  main();
}
