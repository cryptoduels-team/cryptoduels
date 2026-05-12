#!/usr/bin/env node
/**
 * Pre-commit gate — forces `pnpm storage:check` whenever a commit bumps a
 * Solidity-side dependency that can drift the contract storage layout.
 *
 * Background: engram #1113 + #1238. Hardhat 3 + rocketh emit
 * non-deterministic AST node IDs that shift en bloque when an OpenZeppelin
 * dep bump lands. The storage-layout sentinel test catches the drift, but
 * only AFTER the bump merges. This gate moves the catch to pre-commit so
 * the developer regenerates the baseline (interactive `storage:update`) in
 * the same PR as the bump.
 *
 * Detection: a staged `package.json` / `contracts/package.json` / `pnpm-lock.yaml`
 * whose diff includes a version-line change for a dep in
 * `STORAGE_AFFECTING_DEPS`.
 *
 * On match: spawn `pnpm --filter contracts storage:check`. If exit != 0
 * (drift detected), block the commit with an actionable error message.
 *
 * Exit 0 = OK, 1 = drift detected (commit blocked).
 */
import { execFileSync, spawnSync } from 'node:child_process';

/**
 * Canonical set of deps whose bumps can drift the Solidity storage layout.
 * Order doesn't matter — Set provides O(1) lookup.
 *
 * @security If a new dep is added that affects solc output, it MUST be added
 *   here. Otherwise the gate misses the bump and the V1 verification of a
 *   downstream PR detects the drift instead (worse feedback loop).
 */
export const STORAGE_AFFECTING_DEPS = new Set([
  '@openzeppelin/contracts',
  '@openzeppelin/contracts-upgradeable',
]);

// `"<dep>": "<version>"` (package.json). Description/script lines have no
// version on the RHS, so the trailing version pattern filters them out.
const PKG_JSON_LINE = /^[+\-]\s*"([^"]+)"\s*:\s*"[^"]+"\s*,?$/;

/**
 * Parse a git diff blob and return the set of STORAGE_AFFECTING_DEPS whose
 * version line was added or removed. Two source shapes are recognised:
 *
 *   - package.json:           `"<dep>": "<version>"`
 *   - pnpm-lock.yaml v6/v9:   `/<dep>@<version>:` or `'<dep>@<version>':`
 *
 * Description/scripts lines in package.json that mention a dep name but lack
 * the canonical version-on-RHS shape do NOT count. pnpm-lock matches require
 * the surrounding token (`/`, `'`, `"`) so an unrelated comment that includes
 * `@openzeppelin/contracts@5.6.0` would not falsely trigger — comments don't
 * begin a YAML key with those tokens.
 *
 * @param {string} diff  Raw git diff output (one or more hunks).
 * @returns {Set<string>}  Deps from STORAGE_AFFECTING_DEPS found bumped.
 */
export function extractBumpedDeps(diff) {
  const found = new Set();
  for (const rawLine of diff.split(/\r?\n/)) {
    if (rawLine.length === 0) continue;
    if (rawLine[0] !== '+' && rawLine[0] !== '-') continue;

    // 1. package.json: "<dep>": "<version>"
    const pkgMatch = rawLine.match(PKG_JSON_LINE);
    if (pkgMatch && STORAGE_AFFECTING_DEPS.has(pkgMatch[1])) {
      found.add(pkgMatch[1]);
      continue;
    }

    // 2. pnpm-lock.yaml: `/<dep>@version:` (v6) OR `'<dep>@version':` (v9).
    // Iterate the known deps so scoped names (`@openzeppelin/...`) work
    // without complex regex anchoring around the leading `@`.
    for (const dep of STORAGE_AFFECTING_DEPS) {
      if (
        rawLine.includes(`/${dep}@`) ||
        rawLine.includes(`'${dep}@`) ||
        rawLine.includes(`"${dep}@`)
      ) {
        found.add(dep);
      }
    }
  }
  return found;
}

/**
 * Orchestrator over staged files. Walks the staged list, asks
 * `getDiff(file)` for each candidate, and returns the first match.
 *
 * @param {readonly string[]} stagedFiles
 * @param {(file: string) => string} getDiff
 * @returns {{ matched: false } | { matched: true; file: string; deps: Set<string> }}
 */
export function shouldCheckStorageLayout(stagedFiles, getDiff) {
  for (const file of stagedFiles) {
    const base = file.split('/').pop() ?? '';
    if (base !== 'package.json' && base !== 'pnpm-lock.yaml') continue;
    const diff = getDiff(file);
    if (!diff) continue;
    const deps = extractBumpedDeps(diff);
    if (deps.size > 0) {
      return { matched: true, file, deps };
    }
  }
  return { matched: false };
}

// ─── CLI ────────────────────────────────────────────────────────────────

function listStagedFiles() {
  const out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

function getDiffFor(file) {
  try {
    return execFileSync('git', ['diff', '--cached', '--', file], { encoding: 'utf8' });
  } catch {
    return '';
  }
}

function main() {
  const stagedFiles = listStagedFiles();
  if (stagedFiles.length === 0) return 0;

  const result = shouldCheckStorageLayout(stagedFiles, getDiffFor);
  if (!result.matched) return 0;

  const depList = [...result.deps].join(', ');
  console.error(
    `\nStorage-affecting dep bump detected in ${result.file}: ${depList}.\n` +
      `Running 'pnpm --filter contracts storage:check' to verify baseline...\n`,
  );

  const child = spawnSync('pnpm', ['--filter', 'contracts', 'storage:check'], {
    stdio: 'inherit',
    shell: /^win/i.test(process.platform),
  });

  if (child.status === 0) {
    console.error('Storage layout check passed. Commit may proceed.\n');
    return 0;
  }

  console.error(
    [
      '',
      'Storage layout drift detected.',
      '',
      'A dependency bump in this commit changed the Solidity AST. Regenerate',
      'the baseline interactively before committing:',
      '',
      '  pnpm --filter contracts storage:update',
      '',
      'Review the diffs the CLI prints:',
      '  - If diffs are AST-id-only (cosmetic — same slot/offset/label/type),',
      '    confirm "y" to legitimize as new baseline.',
      '  - If diffs are real storage changes (slot moved / type changed /',
      '    field added or dropped), this is an UPGRADE-BREAKING change.',
      '    Revert the dep bump or accept the breaking change explicitly.',
      '',
      'Refs: engram #1113 (AST drift pattern), engram #1238 (PR #333 hotfix).',
      '',
    ].join('\n'),
  );
  return 1;
}

// Run main() only when invoked directly, not when imported by tests.
if (process.argv[1] && process.argv[1].endsWith('check-storage-on-dep-bump.mjs')) {
  process.exit(main());
}
