#!/usr/bin/env node
/**
 * Comment-budget gate (check-comments).
 *
 * Founder decision 2026-11-29 (this branch): code comments in production
 * sources were audited with the /delete-comment protocol (skill in
 * .pi/skills/delete-comment). The corpus was found to be ~90% decision
 * records — the comments that remain are deliberately kept. This gate
 * makes the budget permanent: a file may never gain NEW comment lines
 * beyond its frozen baseline.
 *
 * Differential mode (mirrors check-file-size):
 *   - Baseline is frozen at the merge-base with origin/main, per file. A
 *     file absent from the merge-base is grandfathered at its CURRENT count
 *     (new/renamed files are never blocked).
 *   - A file whose comment-line count grows beyond baseline blocks the push.
 *   - Removing comments is always allowed (the budget only ever shrinks).
 *
 * Out of scope (never reaches this gate, not "exempt from it"):
 *   - tests (`.test.*`, `.spec.*`), generated paths, `.d.ts`, `.sol`
 *     (NatSpec is an industry doc standard), plain .md/.mdx — all excluded
 *     by EXEMPT or the extension filter. `contracts/` is outside PROD_GLOBS.
 *   - lines that are tooling directives: biome-ignore, eslint-disable,
 *     Stryker disable/restore, ponytail `shortcut:` debt markers, `// @ts-*`.
 *
 * Exit code: 0 when no file exceeds its baseline budget; 1 otherwise —
 * including when any production file could not be read (a gate that
 * measured nothing must not look green), or when the override file is
 * malformed (see scripts/check-comments-baseline.json's $comment).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PROD_GLOBS = ['apps/web/src', 'apps/worker/src', 'packages/shared/src'];

const EXEMPT = [
  /(^|[\\/])__tests__[\\/]/,
  /\.test\.[cm]?[jt]sx?$/,
  /\.spec\.[cm]?[jt]sx?$/,
  /\.d\.ts$/,
  /[\\/]generated[\\/]/,
  /[\\/]\.stryker-tmp[\\/]/,
];

/** Lines that are tooling directives or debt markers, not prose comments.
 * Exact directive prefixes only — the required rule qualifier or word
 * boundary keeps prose like `biome-ignored:` or `@ts-ignoreme` from
 * riding the exemption. */
const DIRECTIVE_RE =
  /^\s*\/\/[\s(]*(biome-ignore\s[\w/-]+|eslint-disable|@ts-(expect-error|ignore)[\s)]|@ts-check\b|@ts-nocheck\b|[sS]tryker[- ](?:disable|restore)\b|shortcut:)/;

/** Single-line `//` comment count for one file's content. Block/JSDoc prose
 * is deliberately NOT counted: the audit found it is decision-record(.)
 * density, and counting JSDoc would fight the public-API doc standard. */
export function countLineComments(content) {
  return content.split('\n').filter((line) => /^\s*\/\//.test(line) && !DIRECTIVE_RE.test(line))
    .length;
}

export function isExempt(relPath) {
  return EXEMPT.some((re) => re.test(relPath));
}

function git(args, cwd = process.cwd()) {
  // execFileSync, not execSync + string interpolation: repo convention
  // (scripts/file-size-baseline.mjs) — no shell, no injection surface.
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** Map relPath -> `//` comment count at a git rev. Returns undefined for a
 * file absent from the rev (distinguished from a read failure, which
 * rethrows so the gate never passes with unmeasured files). */
function commentCountAtRev(rev, files) {
  const counts = new Map();
  for (const rel of files) {
    let content;
    try {
      content = git(['show', `${rev}:${rel.replaceAll('\\', '/')}`]);
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err && err.status === 128) {
        continue; // path absent at this rev (new file) — see main()
      }
      throw new Error(`git show ${rev}:${rel} failed: ${err?.message ?? err}`);
    }
    counts.set(rel, countLineComments(content));
  }
  return counts;
}

function mergeBaseWithMain() {
  try {
    return git(['merge-base', 'HEAD', 'origin/main']).trim();
  } catch {
    return null;
  }
}

function main() {
  const mergeBase = mergeBaseWithMain();

  // Working-tree file list from git (tracked + untracked), production scope.
  const listing = git(['ls-files', '-co', '--exclude-standard', '--', ...PROD_GLOBS])
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((rel) => !isExempt(rel) && /\.(ts|tsx|mts|cts)$/.test(rel));

  const now = new Map();
  let unreadable = 0;
  for (const rel of listing) {
    let content;
    try {
      content = fs.readFileSync(rel, 'utf8');
    } catch {
      unreadable += 1;
      console.error(`WARNING: check-comments: ${rel} not readable — NOT checked.`);
      continue;
    }
    now.set(rel, countLineComments(content));
  }

  // Per-file explicit budget overrides — a comment the /delete-comment
  // protocol kept as a decision record may exceed the merge-base count.
  // Shape: { "<path>": { max, why } } — an entry without why fails the gate
  // (an override without justification is an excuse in disguise).
  const overrides = new Map();
  const repoRoot = git(['rev-parse', '--show-toplevel']).trim();
  // Windows may report the same root with different case or drive form
  // (Y:\ vs /y/ vs Y:/): compare normalized lowercase POSIX-ish paths.
  const norm = (p) =>
    p
      .replaceAll('\\', '/')
      .replace(/^\/([A-Za-z])\//, '$1:/')
      .replace(/^([A-Za-z]):$/i, '$1:')
      .toLowerCase();
  if (norm(process.cwd()) !== norm(repoRoot)) {
    console.error(
      `check-comments: must run from the repo root (${repoRoot}); cwd is ${process.cwd()}.`,
    );
    process.exit(1);
  }
  const baselinePath = path.join(repoRoot, 'scripts/check-comments-baseline.json');
  if (fs.existsSync(baselinePath)) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    } catch (err) {
      console.error(
        `check-comments: baseline JSON malformed — ${err?.message ?? err}. One bad key disables the whole budget, so this fails closed.`,
      );
      process.exit(1);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      console.error('check-comments: baseline JSON must be an object with a files map.');
      process.exit(1);
    }
    const unknownKeys = Object.keys(parsed).filter((k) => k !== '$comment' && k !== 'files');
    if (unknownKeys.length > 0) {
      console.error(
        `check-comments: baseline JSON has unknown top-level key(s) ${unknownKeys.join(', ')} — overrides in a misspelled key are ignored, so this fails closed. Valid keys: $comment, files.`,
      );
      process.exit(1);
    }
    for (const [rel, entry] of Object.entries(parsed.files ?? {})) {
      const max = entry?.max;
      const why = entry?.why;
      if (!Number.isInteger(max) || typeof why !== 'string' || why.trim() === '') {
        console.error(
          `check-comments: override for ${rel} needs an integer max and a non-empty why.`,
        );
        process.exit(1);
      }
      overrides.set(rel, max);
    }
  }

  const overBudget = [];
  if (mergeBase) {
    const baseline = commentCountAtRev(mergeBase, [...now.keys()]);
    for (const [rel, count] of now) {
      const base = Math.max(baseline.get(rel) ?? count, overrides.get(rel) ?? 0);
      if (count > base) {
        overBudget.push({ rel, base, count });
      }
    }
  } else if (unreadable === 0) {
    console.error(
      `WARNING: check-comments: origin/main merge-base unavailable — gate NOT evaluated (skipped, loud).`,
    );
  }

  if (overBudget.length > 0) {
    console.error('Comment budget exceeded (new `//` lines vs origin/main merge-base):');
    for (const { rel, base, count } of overBudget) {
      console.error(`  ${rel}: ${count} > baseline ${base}`);
    }
    console.error(
      'Protocol: classify the comment with /delete-comment (skill in .pi/skills/delete-comment).',
    );
    console.error('Tautology/stale -> delete it. Excuse -> delete + issue for the real fix.');
    console.error(
      'Decision record -> keep it, then raise this file baseline in scripts/check-comments-baseline.json with the justification.',
    );
    process.exit(1);
  }
  if (unreadable > 0) {
    console.error(
      `check-comments: ${unreadable} file(s) not readable — fix read access and re-run; this run failed.`,
    );
    process.exit(1);
  }
}

// Run only when invoked directly, not when imported by the test file
// (repo convention: scripts/check-file-size.mjs).
const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  main();
}
