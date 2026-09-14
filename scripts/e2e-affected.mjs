// Decides which Playwright specs a change is worth running.
//
// Two tiers, by director decision:
//   - critical: the money paths (wallet + duel). Always run, and are the only
//     ones eligible to block a merge.
//   - advisory: the area the change actually touched. Reported, never blocking.
//
// Anything that is not clearly attributable widens the run to every spec. The
// failure mode we refuse is under-running: a change that silently skips the
// suite that would have caught it.

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const E2E_DIR = join(REPO_ROOT, 'apps', 'web', 'e2e');

/** Wallet and duel: if the page breaks there, money or a match is lost. */
export const CRITICAL_SPECS = [
  'e2e/duel-skill.spec.ts',
  'e2e/duel-vrf.spec.ts',
  'e2e/pong-duel.spec.ts',
  'e2e/wallet.spec.ts',
];

/** Areas whose specs are safe to run alone, derived from the routes those specs visit. */
const AREA_SPECS = [
  {
    area: 'lobby',
    pattern: /^apps\/web\/src\/lobby\//,
    specs: ['e2e/lobby.spec.ts', 'e2e/navigation.spec.ts'],
  },
  {
    area: 'landing',
    pattern: /^apps\/web\/src\/landing\//,
    specs: ['e2e/accessibility.spec.ts', 'e2e/landing.spec.ts'],
  },
  {
    area: 'matchmaking',
    pattern: /^apps\/web\/src\/matchmaking\//,
    specs: ['e2e/matchmaking.spec.ts'],
  },
  { area: 'history', pattern: /^apps\/web\/src\/history\//, specs: ['e2e/history.spec.ts'] },
  { area: 'wallet', pattern: /^apps\/web\/src\/wallet\//, specs: ['e2e/wallet.spec.ts'] },
  { area: 'duels', pattern: /^apps\/web\/src\/(duels|games|practice)\//, specs: CRITICAL_SPECS },
];

/** Changes that can affect every page: shared code, app shell, build config, dependencies. */
const GLOBAL_PATTERNS = [
  /^apps\/web\/src\/shared\//,
  /^apps\/web\/src\/(auth|config|contracts|design|security|ws|test)\//,
  /^apps\/web\/app\//,
  /^apps\/web\/(next\.config|playwright\.config|package\.json|tsconfig)/,
  /^apps\/web\/e2e\//,
  /^packages\/shared\//,
  /^\.github\/workflows\//,
  /^pnpm-lock\.yaml$/,
];

/** Prose and agent config cannot break a browser test. */
const IGNORED_PATTERNS = [/\.md$/, /^docs\//, /^\.pi\//, /^\.specs\//, /\.test\.mjs$/];

export function allSpecs() {
  return readdirSync(E2E_DIR)
    .filter((name) => name.endsWith('.spec.ts'))
    .map((name) => `e2e/${name}`)
    .sort();
}

/**
 * @param {string[]} changedPaths repository-relative paths, as `git diff --name-only` prints them
 * @returns {{critical: string[], advisory: string[], full: boolean, reason: string}}
 */
export function selectE2eSpecs(changedPaths) {
  const relevant = changedPaths.filter((p) => !IGNORED_PATTERNS.some((r) => r.test(p)));

  if (relevant.length === 0) {
    return {
      critical: CRITICAL_SPECS,
      advisory: [],
      full: false,
      reason: 'only docs and agent config changed',
    };
  }

  const global = relevant.find((p) => GLOBAL_PATTERNS.some((r) => r.test(p)));
  if (global) {
    return {
      critical: CRITICAL_SPECS,
      advisory: allSpecs(),
      full: true,
      reason: `${global} can affect every page, so everything runs`,
    };
  }

  const matched = new Set();
  const areas = new Set();
  let unmapped = null;
  for (const path of relevant) {
    const hit = AREA_SPECS.find((a) => a.pattern.test(path));
    if (hit) {
      areas.add(hit.area);
      for (const spec of hit.specs) matched.add(spec);
    } else if (!unmapped) {
      unmapped = path;
    }
  }

  if (unmapped) {
    return {
      critical: CRITICAL_SPECS,
      advisory: allSpecs(),
      full: true,
      reason: `${unmapped} is unmapped, so the run falls back to everything`,
    };
  }

  return {
    critical: CRITICAL_SPECS,
    advisory: [...matched].filter((s) => !CRITICAL_SPECS.includes(s)).sort(),
    full: false,
    reason: `scoped to the ${[...areas].sort().join(', ')} area`,
  };
}

function changedPathsFromGit(baseRef) {
  const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return out.split('\n').filter(Boolean);
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isCli) {
  const baseIndex = process.argv.indexOf('--base');
  const base = baseIndex === -1 ? 'origin/main' : process.argv[baseIndex + 1];
  const paths = process.argv.includes('--paths')
    ? process.argv.slice(process.argv.indexOf('--paths') + 1)
    : changedPathsFromGit(base);
  const { critical, advisory, full, reason } = selectE2eSpecs(paths);

  // key=value lines so the workflow can append them straight to $GITHUB_OUTPUT.
  console.log(`critical=${critical.join(' ')}`);
  console.log(`advisory=${advisory.join(' ')}`);
  console.log(`full=${full}`);
  console.log(`reason=${reason}`);
}
