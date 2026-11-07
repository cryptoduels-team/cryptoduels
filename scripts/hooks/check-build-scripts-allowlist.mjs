/**
 * Supply-chain gate: block commits that add or bump dependencies with
 * install/postinstall lifecycle scripts unless they are listed in
 * `pnpm-workspace.yaml > allowBuilds` (pnpm 10.6+ / 12+).
 *
 * Exit 0 = allow, exit 1 = block (lifecycle script without allowlist entry).
 *
 * Designed for testability:
 *   - collectChangedDependencies(staged, head)  -> pure
 *   - parseAllowBuilds(content)       -> pure
 *   - queryRegistry(packageName, timeoutMs)     -> injectable
 *
 * Fail-open: network unreachable -> warn, allow (same as check-new-deps).
 *
 * References:
 *   - pnpm Settings: https://pnpm.io/settings
 *   - pnpm approve-builds: https://pnpm.io/10.x/cli/approve-builds
 */

/* ------------------------------------------------------------------ */
/*  Imports (top-level for synchronous isMainModule)                   */
/* ------------------------------------------------------------------ */

import {
  collectChangedDependencies,
  extractAliasPackage,
  extractAliasVersionSpec,
  isMainModule,
  readAllManifestPairs,
  readPnpmWorkspace,
} from './lib/manifest-io.mjs';

/* ------------------------------------------------------------------ */
/*  Pure helpers                                                       */
/* ------------------------------------------------------------------ */

/**
 * Parse the allowBuilds map from pnpm-workspace.yaml content (pnpm 12 setting; keys set to true are approved).
 * Supports both inline (`allowBuilds: {}`) and multi-line map format.
 *
 * Returns `null` when the `allowBuilds` key is completely absent from the YAML
 * (configuration missing / file unparsable) — callers must treat this as a
 * blocking error.  Returns `[]` when the key exists but is empty (legitimate:
 * the repo has no build scripts and the gate has nothing to check).
 */
function parseAllowBuilds(content) {
  const text = String(content ?? '');

  // Inline empty map: `allowBuilds: {}`
  if (/allowBuilds\s*:\s*\{\s*\}/.test(text)) return [];

  // pnpm 12 map form (multi-line):
  //   allowBuilds:
  //     'pkg': true
  // Approved packages are the keys whose value is `true`.
  const blockMatch = text.match(/allowBuilds\s*:\s*\n([\s\S]*?)(?=\n[a-zA-Z]|$)/);
  if (!blockMatch) {
    // The key may still be present with nothing after it — `allowBuilds:` as the
    // last line of the file, with no trailing newline. That is an empty allowlist,
    // not a missing key, and blocking there would be a false positive.
    return /^\s*allowBuilds\s*:/m.test(text) ? [] : null;
  }

  const items = [];
  for (const line of blockMatch[1].split('\n')) {
    const m = line.trim().match(/^['"]?([^'":]+)['"]?\s*:\s*true/);
    if (m) items.push(m[1]);
  }
  return items; // [] means key present but empty; non-empty means allowlist
}

/**
 * Check whether a version spec is a non-registry spec (workspace:, file:, etc).
 */
const UNRESOLVABLE_PREFIXES = [
  'workspace:',
  'file:',
  'link:',
  'portal:',
  'git+',
  'github:',
  'npm:',
];

function isUnresolvableSpec(spec) {
  return UNRESOLVABLE_PREFIXES.some((p) => spec.startsWith(p));
}

/* ------------------------------------------------------------------ */
/*  Registry helper                                                    */
/* ------------------------------------------------------------------ */

/**
 * Query the npm registry for package metadata.
 * Returns { hasInstallScript: boolean, error?: string }.
 */
async function queryRegistry(packageName, timeoutMs) {
  const url = `https://registry.npmjs.org/${encodeURIComponent(packageName)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return { hasInstallScript: false, error: `HTTP ${resp.status}` };
    const json = await resp.json();
    // Check if the latest version has install or postinstall scripts
    const latestVersion = json['dist-tags']?.latest || json.version;
    const versionData = json.versions?.[latestVersion] || json;
    const scripts = versionData.scripts || {};
    return { hasInstallScript: !!(scripts.install || scripts.postinstall) };
  } catch (err) {
    return { hasInstallScript: false, error: err.message || String(err) };
  }
}

/* ------------------------------------------------------------------ */
/*  Manifest helpers                                                   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Main check                                                         */
/* ------------------------------------------------------------------ */

async function checkBuildScriptsAllowlist(opts) {
  const {
    stagedManifests,
    headManifests,
    stagedManifestsParsed,
    onlyBuiltDeps,
    queryRegistryFn,
    timeoutMs,
  } = opts;

  const blocks = [];
  const warnings = [];

  for (const path of stagedManifests) {
    const staged = stagedManifestsParsed[path];
    const head = headManifests[path] || {};
    if (!staged) {
      warnings.push(`WARNING: ${path} — manifest could not be read or parsed, skipping`);
      continue;
    }
    if (!head) headManifests[path] = {};

    const changed = collectChangedDependencies(staged, head);

    // Batch registry queries for changed deps
    const batchResults = await Promise.all(
      changed.map(async (d) => {
        const aliasPackageName = extractAliasPackage(d.version);
        const queryName = aliasPackageName || d.name;
        return { dep: d, queryName, result: await queryRegistryFn(queryName, timeoutMs) };
      }),
    );

    for (const { dep, queryName, result } of batchResults) {
      // Skip unresolvable specs (workspace:, file:, etc.). An `npm:` alias is NOT
      // one of them: it installs a real package, and `queryName` above is already
      // that package's name, so its install scripts can be checked. Skipping the
      // alias form let a postinstall run unvetted (judgment-day JD-A-002).
      if (extractAliasVersionSpec(dep.version) === null && isUnresolvableSpec(dep.version)) {
        warnings.push(
          `WARNING: ${dep.name}@${dep.version} — ${path} (non-registry spec, cannot check install scripts)`,
        );
        continue;
      }

      // Network error -> warn, allow
      if (result.error) {
        warnings.push(
          `NETWORK: could not reach npm registry for ${queryName} (${result.error}) — allowing.`,
        );
        continue;
      }

      // No install/postinstall script -> no concern
      if (!result.hasInstallScript) continue;

      // Has install script — check against allowlist
      if (onlyBuiltDeps.includes(queryName)) {
        warnings.push(
          `WARNING: ${dep.name}@${dep.version} — ${path} (has install script, already in allowBuilds allowlist)`,
        );
      } else {
        blocks.push(
          `BLOCK: ${dep.name}@${dep.version} has install/postinstall script but is NOT in allowBuilds (pnpm-workspace.yaml). Add it to the allowlist before committing.`,
        );
      }
    }
  }

  return { blocked: blocks.length > 0, warnings, blocks };
}

/* ------------------------------------------------------------------ */
/*  CLI execution                                                      */
/* ------------------------------------------------------------------ */

if (isMainModule(import.meta.url, process.argv[1])) {
  const { readFileSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');

  const rawPaths = String(
    execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
      encoding: 'utf8',
    }),
  );

  // Collect staged package.json files
  const stagedPaths = rawPaths
    .split('\n')
    .filter(Boolean)
    .filter((p) => p.endsWith('package.json'));

  if (stagedPaths.length === 0) {
    process.exit(0);
  }

  const { head: headManifests, staged: stagedManifestsParsed } = readAllManifestPairs(
    execFileSync,
    stagedPaths,
    (msg) => console.error(`WARN: ${msg}`),
  );

  // Parse allowBuilds from pnpm-workspace.yaml
  const workspaceContent = readPnpmWorkspace(readFileSync, 'pnpm-workspace.yaml');
  const onlyBuiltDeps = parseAllowBuilds(workspaceContent);

  if (onlyBuiltDeps === null) {
    console.error(
      'FATAL: allowBuilds key is missing from pnpm-workspace.yaml — the supply-chain gate cannot run without it. ' +
        'Add `allowBuilds:` with at least one approved package (or `allowBuilds: {}` for an empty allowlist) before committing.',
    );
    process.exit(1);
  }

  const result = await checkBuildScriptsAllowlist({
    stagedManifests: stagedPaths,
    headManifests,
    stagedManifestsParsed,
    onlyBuiltDeps,
    queryRegistryFn: queryRegistry,
    timeoutMs: 5000,
  });

  for (const w of result.warnings) {
    console.error(JSON.stringify({ type: 'warning', message: w }));
  }
  for (const b of result.blocks) {
    console.error(b);
  }

  process.exit(result.blocked ? 1 : 0);
}

/* ------------------------------------------------------------------ */
/*  Exports for testing                                                */
/* ------------------------------------------------------------------ */

export {
  checkBuildScriptsAllowlist,
  collectChangedDependencies,
  extractAliasPackage,
  isMainModule,
  parseAllowBuilds,
  queryRegistry,
};
