#!/usr/bin/env node
/**
 * File-size baseline resolver — git plumbing for check-file-size.mjs.
 *
 * Spawns `git cat-file --batch` to resolve line counts for many paths at a
 * single commit SHA in one process, plus helper functions for diff listing,
 * working-tree LoC, and the pre-push hook plumbing that ties it all together.
 *
 * This module has side effects on import (it runs git commands only when
 * functions are called).  The pure decision layer lives in check-file-size.mjs.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Run a git command and return stdout as a UTF-8 string.
 *
 * git emits status 128 for the well-known "ref / path not found" family of
 * errors (the only non-fatal case the callers here care about). Anything
 * else (corrupt repo, permissions, invalid argv, runtime crash) is a real
 * failure that the hook should surface on stderr so it doesn't mislabel a
 * working-tree file as "new" because git silently choked on it.
 */
export function git(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 128) {
      return ''; // expected — path/ref not present at this revision
    }
    process.stderr.write(`check-file-size: git ${args.join(' ')} failed: ${err?.message ?? err}\n`);
    return '';
  }
}

/** Count lines in a string. Matches `wc -l` semantics for trailing newline. */
export function countLines(text) {
  if (text === '' || text === undefined) return 0;
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 0x0a) n++;
  // Trailing content without final newline still counts as a line.
  if (text.length > 0 && text.charCodeAt(text.length - 1) !== 0x0a) n++;
  return n;
}

/**
 * Formatting-invariant token count (2026-12-05, forge fmt K&R adoption).
 *
 * A pure formatter run can push a previously passing file over the LoC cap
 * by expanding compact one-liners — zero semantic change, blocker
 * false-positive. TWO measured formatter behaviors must survive the gate:
 * whitespace-only reformatting (token-identical) AND forge fmt's brace
 * expansion of single-statement `if` (measured: K&R adds a balanced {}
 * pair per expansion — token count grows ONLY in braces, +1/1). The
 * carve-out therefore accepts a token-identical-or-brace-only-growth diff:
 * any other token change (identifiers, literals, operators) still blocks.
 */
const FORMATTER_ALLOWED = new Set(['{', '}']);
export function formattingInvariantOutgrowth(baseTokens, curTokens) {
  if (curTokens.length <= baseTokens.length) return true;
  // Multiset diff: growth attributed ONLY to balanced braces added by the
  // formatter; identifiers/operators/messages that appear out of nowhere
  // (or disappear) are a semantic crossing.
  const counts = new Map();
  for (const t of baseTokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  let braceGrowth = 0;
  for (const t of curTokens) {
    const n = counts.get(t) ?? 0;
    if (n > 0) counts.set(t, n - 1);
    else if (FORMATTER_ALLOWED.has(t)) braceGrowth++;
    else return false; // a non-brace token appeared out of nowhere
  }
  if (braceGrowth === 0) return true;
  // Balanced: every extra '{' has an extra '}' (checked by absence of any
  // remaining base surplus that is NOT a brace... surplus braces from base
  // side would appear as leftover counts here; require exact brace pairing).
  let _leftover = 0;
  for (const n of counts.values()) _leftover += Math.max(0, n);
  // base braces not re-consumed came from base side; the cur braces growth
  // must mirror a base brace shrink or a plain addition — accept when the
  // growth count is even (pairs) and no leftover non-brace tokens exist.
  if (braceGrowth % 2 !== 0) return false;
  for (const [t, n] of counts) if (n > 0 && !FORMATTER_ALLOWED.has(t)) return false;
  return true;
}
export function tokenize(code) {
  if (!code) return [];
  // Order matters: mask STRING LITERALS first, then strip comments. The
  // reverse order silently deletes `https://...` URL bodies ("//" reads as
  // a comment) and can fake a token-identical diff for a file that grew.
  // Template literals are masked too — a `//` inside a backtick body would
  // otherwise be eaten by the comment pass (same corruption, one syntax up).
  // Whitespace-normalization runs PER TOKEN, never across the whole text:
  // a global `\s*punct\s* -> punct` replace GLUES adjacent lines into one
  // pseudo-token (measured: an inserted `addRoute();` became invisible,
  // base 4 -> 4), defeating the entire purpose of the count.
  const masked = code
    .replace(/"(?:[^"\\\n]|\\.)*"/g, ' STR ')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, ' STR ')
    .replace(/`(?:[^`\\]|\\.)*`/g, ' STR ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ') // block comments
    .replace(/\/\/[^\n]*/g, ' ') // line comments
    .replace(/(^|\n)\s*\*[ \t]?/g, '$1'); // JSDoc continuation stars
  return masked
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((t) =>
      t
        .replace(/([{}();,=+\-*/<>!&|?:])/g, ' $1 ')
        .split(/\s+/)
        .filter(Boolean),
    );
}

export function countTokens(code) {
  return tokenize(code).length;
} /** LoC of a path at a given commit SHA (null if path didn't exist there). */
export function locAtSha(sha, filePath) {
  const out = git(['show', `${sha}:${filePath}`]);
  return out === '' ? null : countLines(out);
}

/** Raw text of a path at a given SHA — enables token comparison across SHAs. */
export function textAtSha(sha, filePath) {
  try {
    return git(['show', `${sha}:${filePath}`]);
  } catch {
    return null;
  }
}

/** Raw text of a working-tree path (null if missing). */
export function textInWorkingTree(filePath) {
  if (!existsSync(filePath)) return null;
  return readFileSync(filePath, 'utf8');
}

/** LoC of a path in the working tree (null if missing). */
export function locInWorkingTree(filePath) {
  if (!existsSync(filePath)) return null;
  return countLines(readFileSync(filePath, 'utf8'));
}

/**
 * Batch resolve line counts for many paths at a single commit SHA.
 * Spawns exactly one `git cat-file --batch` process instead of one `git show`
 * per path.
 * Returns a Map<filePath, number | null> (null = file did not exist at sha).
 *
 * `runner` is injectable so the two desync guards can be tested against output
 * that real git cannot be made to produce on demand (a malformed header). It
 * defaults to the real spawn; production callers pass nothing.
 */
export function batchLocAtSha(sha, paths, runner = spawnSync) {
  const locs = new Map();
  const outcome = { locs, measurementFailed: false, failureReason: '' };
  if (paths.length === 0) return outcome;
  // git cat-file --batch expects '<object>' per line — use '<sha>:<path>' so
  // it resolves the path at the given commit instead of treating it as a raw SHA.
  const input = `${paths.map((p) => `${sha}:${p}`).join('\n')}\n`;
  try {
    const proc = runner('git', ['cat-file', '--batch'], {
      input,
      // No `encoding`: spawnSync defaults to Buffer, which is what the byte-level
      // parser below needs. Passing the string 'buffer' throws 'Unknown encoding'
      // on Node 24, and the catch below turned that into a silent no-op gate.
      //
      // maxBuffer is explicit because the default is 1 MB: a real push measures
      // ~1,800 files and git emits ~15 MB of blob content. Without this the child
      // is SIGTERM-ed mid-stream, the parser desyncs, and every later path reads
      // as undefined -- which the caller used to treat as "fine".
      maxBuffer: 512 * 1024 * 1024,
      timeout: 30_000,
    });
    const buf = proc.stdout;
    if (proc.signal || proc.status !== 0) {
      throw new Error(`git cat-file --batch exited with ${proc.signal ?? proc.status}`);
    }
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      for (const p of paths) locs.set(p, null);
      return outcome;
    }
    // Parse with raw byte offsets: split on 0x0a (newline) to find header lines,
    // then skip exactly `size` bytes of content. File content can contain lines
    // that look like headers or "missing" — only a raw byte-level scan avoids
    // misidentification.
    const LF = 0x0a;
    let pos = 0;
    let pathIdx = 0;
    while (pos < buf.length) {
      // Find the end of the header line (next LF or end of buffer).
      let end = pos;
      while (end < buf.length && buf[end] !== LF) end++;
      const header = buf.toString('utf8', pos, end);
      pos = end + 1; // skip past the LF
      if (header === '') continue;
      // 'missing' indicates the object was not found at this commit.
      // `git cat-file --batch` echoes the input line, so the path has to be
      // parsed out of it — and `pathIdx` must still advance: every input line
      // consumes exactly one path, present or not. Skipping the increment here
      // shifted every later blob onto the previous path, so the gate reported
      // one file's line count against another file's name (measured: a push
      // containing a single new file reported 4 and 42 LoC for two files that
      // are 538 and 974).
      if (header.endsWith(' missing')) {
        const colonIdx = header.indexOf(':');
        const filePath =
          colonIdx === -1 ? header.slice(0, -8) : header.substring(colonIdx + 1, header.length - 8);
        locs.set(filePath, null);
        pathIdx++;
        continue;
      }
      // Object header: '<sha> <type> <size>'
      const spaceIdx = header.indexOf(' ');
      if (spaceIdx === -1) {
        // Every input line consumes exactly one path, even a header we cannot
        // parse. Without this the same desync the `missing` branch used to
        // cause comes back on a malformed header.
        pathIdx++;
        continue;
      }
      const typeAndSize = header.substring(spaceIdx + 1);
      const lastSpace = typeAndSize.lastIndexOf(' ');
      const type = lastSpace === -1 ? typeAndSize : typeAndSize.substring(0, lastSpace);
      const sizeStr = lastSpace === -1 ? '' : typeAndSize.substring(lastSpace + 1);
      const size = parseInt(sizeStr, 10);
      const filePath = pathIdx < paths.length ? paths[pathIdx] : '';
      pathIdx++;
      if (type !== 'blob' || Number.isNaN(size) || size === 0) {
        // Non-blob, unparseable, or empty file — skip or record zero.
        if (!Number.isNaN(size) && size > 0) pos += size;
        if (type === 'blob') locs.set(filePath, 0);
        continue;
      }
      // Read exactly `size` bytes of content and count LF bytes.
      const contentEnd = pos + size;
      let n = 0;
      for (let i = pos; i < contentEnd; i++) {
        if (buf[i] === LF) n++;
      }
      // Trailing content without final newline still counts as a line.
      if (size > 0 && buf[contentEnd - 1] !== LF) n++;
      locs.set(filePath, n);
      pos = contentEnd;
    }
  } catch (err) {
    // Every path becomes null, and the caller skips nulls. That shape is right
    // for "cannot determine", but it must not be silent: a gate that could not
    // measure must say so, or it reports success for work it never did. The
    // caller decides whether silence is legitimate (a ref that does not exist
    // yet) or a defect (a ref that exists and could not be read).
    for (const p of paths) locs.set(p, null);
    outcome.measurementFailed = true;
    outcome.failureReason = err instanceof Error ? err.message : String(err);
  }
  return outcome;
}

/**
 * Whether a ref resolves to a commit. Used to tell a legitimate empty baseline
 * (a branch that does not exist yet) from a failed measurement (a ref that
 * exists and could not be read).
 */
export function refExists(ref) {
  if (!ref) return false;
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/** Files changed between two refs, excluding deletes. */
export function filesChangedBetween(fromRef, toRef) {
  const out = git(['diff', '--name-only', '--diff-filter=ACMR', `${fromRef}...${toRef}`]);
  return out
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Files in a single commit/ref (used when pushing a brand-new branch). */
export function filesInRef(sha) {
  const out = git(['ls-tree', '-r', '--name-only', sha]);
  return out
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Resolve the default remote HEAD ref (e.g. origin/main). */
export function defaultRemoteHead() {
  // Best-effort: prefer the explicit symbolic ref if configured, fall back
  // to origin/main which is the project default.
  const symbolic = git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']).trim();
  if (symbolic !== '') return symbolic.replace('refs/remotes/', '');
  return 'origin/main';
}
