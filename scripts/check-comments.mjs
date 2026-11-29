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
 *   - Baseline is frozen at the merge-base with origin/main, per file.
 *   - A file whose comment-line count grows beyond baseline blocks the push.
 *   - Removing comments is always allowed (the budget only ever shrinks).
 *   - New files start at their current count (no grandfathering burden).
 *
 * Exemptions (same grounds as F3-G7):
 *   - tests (`.test.*`, `.spec.*`), `contracts/scripts/`, generated paths,
 *     `.d.ts`, .sol NatSpec contracts (NatSpec is an industry doc standard),
 *     plain .md/.mdx.
 *   - lines that are tooling directives: biome-ignore, eslint-disable,
 *     stryker disable, ponytail `shortcut:` debt markers, `// @ts-*`.
 *
 * Exit code: 0 when no file exceeds its baseline budget; 1 otherwise.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROD_GLOBS = ['apps/web/src', 'apps/worker/src', 'packages/shared/src'];

const EXEMPT = [
  /(^|[\\/])__tests__[\\/]/,
  /\.test\.[cm]?[jt]sx?$/,
  /\.spec\.[cm]?[jt]sx?$/,
  /\.d\.ts$/,
  /[\\/]generated[\\/]/,
  /[\\/]\.stryker-tmp[\\/]/,
];

/** Lines that are tooling directives or debt markers, not prose comments. */
const DIRECTIVE_RE =
  /^\s*\/\/\s*(biome-ignore|eslint-disable|stryker disable|@ts-(ignore|expect-error|check)|shortcut:)/;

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

/** Map relPath -> `//` comment count at a git rev. */
function commentCountAtRev(rev, files) {
  const counts = new Map();
  for (const rel of files) {
    try {
      const content = git(['show', `${rev}:${rel.replaceAll('\\', '/')}`]);
      counts.set(rel, countLineComments(content));
    } catch {
      counts.set(rel, 0); // file did not exist at this rev
    }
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
  for (const rel of listing) {
    let content;
    try {
      content = execFileSync(
        process.platform === 'win32' ? 'cmd' : 'cat',
        process.platform === 'win32' ? ['/d', '/c', 'type', rel] : [rel],
        {
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        },
      );
    } catch {
      continue;
    }
    now.set(rel, countLineComments(content));
  }

  // Per-file explicit budget overrides — a comment the /delete-comment
  // protocol kept as a decision record may exceed the merge-base count.
  let overrides = new Map();
  const baselinePath = path.join(process.cwd(), 'scripts/check-comments-baseline.json');
  if (fs.existsSync(baselinePath)) {
    const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    overrides = new Map(Object.entries(parsed.files ?? {}));
  }

  const overBudget = [];
  if (mergeBase) {
    const baseline = commentCountAtRev(mergeBase, [...now.keys()]);
    for (const [rel, count] of now) {
      const base = Math.max(baseline.get(rel) ?? 0, overrides.get(rel) ?? 0);
      if (count > base) {
        overBudget.push({ rel, base, count });
      }
    }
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
  process.exit(0);
}

main();
