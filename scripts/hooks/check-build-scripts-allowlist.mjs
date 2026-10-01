/**
 * Supply-chain gate: block commits that add or bump dependencies with
 * install/postinstall lifecycle scripts unless they are listed in
 * `pnpm-workspace.yaml > onlyBuiltDependencies` (pnpm 10.6+ / 12+).
 *
 * Exit 0 = allow, exit 1 = block (lifecycle script without allowlist entry).
 *
 * Designed for testability:
 *   - collectChangedDependencies(staged, head)  -> pure
 *   - parseOnlyBuiltDependencies(content)       -> pure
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

import { pathToFileURL } from 'node:url';

/* ------------------------------------------------------------------ */
/*  Pure helpers                                                       */
/* ------------------------------------------------------------------ */

/**
 * Parse a package.json object into an array of { name, version } for a
 * given dependency type key.
 */
function extractDeps(pkgJson, depKey) {
  const deps = pkgJson[depKey] || {};
  const entries = [];
  for (const [name, version] of Object.entries(deps)) {
    entries.push({ name, version });
  }
  return entries;
}

/**
 * Return changed deps between head and staged manifests.
 */
function collectChangedDependencies(staged, head) {
  const depKeys = ['dependencies', 'devDependencies', 'optionalDependencies'];
  const changed = new Map();

  for (const depKey of depKeys) {
    const stagedDeps = extractDeps(staged, depKey);
    const headDeps = extractDeps(head, depKey);
    const headMap = new Map(headDeps.map((d) => [d.name, d]));

    for (const dep of stagedDeps) {
      const headVersion = headMap.get(dep.name);
      if (!headVersion || headVersion.version !== dep.version) {
        changed.set(dep.name, {
          name: dep.name,
          version: dep.version,
          manifestPath: '(staged manifest)',
        });
      }
    }
  }

  return [...changed.values()];
}

/**
 * Parse the onlyBuiltDependencies section from pnpm-workspace.yaml content.
 * Supports both inline (`key: [a, b, c]`) and multi-line array format.
 */
function parseOnlyBuiltDependencies(content) {
  const text = String(content ?? '');

  // Multi-line array: onlyBuiltDependencies: [...]
  // or: onlyBuiltDependencies:  (followed by `- item` lines)
  // First try multi-line block format
  const blockMatch = text.match(/onlyBuiltDependencies\s*:\s*\n([\s\S]*?)(?=\n[a-zA-Z]|$)/);
  if (blockMatch) {
    const block = blockMatch[1];
    const items = [];
    for (const line of block.split('\n')) {
      const m = line.trim().match(/^-\s*['"]?([^'"]+)['"]?/);
      if (m) items.push(m[1]);
    }
    if (items.length > 0) return items;
  }

  // Inline array: onlyBuiltDependencies: [item1, item2]
  const inlineMatch = text.match(/onlyBuiltDependencies\s*:\s*\[([^\]]+)\]/);
  if (inlineMatch) {
    return inlineMatch[1]
      .split(',')
      .map((s) => s.trim().replace(/['"]/g, ''))
      .filter(Boolean);
  }

  return [];
}

/**
 * For npm alias specs ("npm:pkg@range"), extract the real package name.
 */
function extractAliasPackage(versionSpec) {
  if (typeof versionSpec !== 'string' || !versionSpec.startsWith('npm:')) return null;
  const afterPrefix = versionSpec.slice(4);
  if (!afterPrefix) return null;
  if (afterPrefix.startsWith('@')) {
    const lastAt = afterPrefix.lastIndexOf('@');
    if (lastAt > 0 && lastAt < afterPrefix.length - 1) {
      return afterPrefix.substring(0, lastAt);
    }
    return afterPrefix;
  }
  const atIdx = afterPrefix.indexOf('@');
  if (atIdx > 0) return afterPrefix.substring(0, atIdx);
  return afterPrefix;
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

function readStagedManifest(gitShowStaged, path) {
  try {
    const blob = gitShowStaged(path);
    if (!blob) return null;
    return JSON.parse(blob);
  } catch {
    return null;
  }
}

function readHeadManifest(gitShowHead, path) {
  try {
    const blob = gitShowHead(path);
    if (!blob) return null;
    return JSON.parse(blob);
  } catch {
    return null;
  }
}

function readPnpmWorkspace(readFileFn, path) {
  try {
    return readFileFn(path, 'utf8');
  } catch {
    return '';
  }
}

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
      // Skip unresolvable specs (workspace:, file:, etc.)
      if (isUnresolvableSpec(dep.version)) {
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
          `WARNING: ${dep.name}@${dep.version} — ${path} (has install script, already in onlyBuiltDependencies allowlist)`,
        );
      } else {
        blocks.push(
          `BLOCK: ${dep.name}@${dep.version} has install/postinstall script but is NOT in onlyBuiltDependencies (pnpm-workspace.yaml). Add it to the allowlist before committing.`,
        );
      }
    }
  }

  return { blocked: blocks.length > 0, warnings, blocks };
}

/* ------------------------------------------------------------------ */
/*  CLI execution                                                      */
/* ------------------------------------------------------------------ */

function isMainModule(importMetaUrl, argvPath) {
  if (!argvPath) return false;
  return importMetaUrl === pathToFileURL(argvPath.replace(/\\/g, '/')).href;
}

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

  const headManifests = {};
  const stagedManifestsParsed = {};

  for (const path of stagedPaths) {
    if (!/^[A-Za-z0-9_@./-]*package\.json$/.test(path)) {
      console.error(`WARN: ${path} — rejected by path safety check`);
      continue;
    }

    try {
      headManifests[path] = readHeadManifest(
        () => String(execFileSync('git', ['show', `HEAD:${path}`], { encoding: 'utf8' })) || null,
        path,
      );
      stagedManifestsParsed[path] = readStagedManifest(
        (p) => String(execFileSync('git', ['show', `:${p}`], { encoding: 'utf8' })) || null,
        path,
      );
    } catch (err) {
      console.error(`WARN: could not read manifest ${path}: ${err.message}`);
    }
  }

  // Parse onlyBuiltDependencies from pnpm-workspace.yaml
  const workspaceContent = readPnpmWorkspace(readFileSync, 'pnpm-workspace.yaml');
  const onlyBuiltDeps = parseOnlyBuiltDependencies(workspaceContent);

  if (onlyBuiltDeps.length === 0) {
    console.error(
      'WARN: onlyBuiltDependencies not found in pnpm-workspace.yaml — allowlist check skipped',
    );
    process.exit(0);
  }

  const result = await checkBuildScriptsAllowlist({
    stagedManifests: stagedPaths,
    headManifests,
    stagedManifestsParsed,
    onlyBuiltDeps,
    queryRegistryFn: (name, timeoutMs) => queryRegistry(name, timeoutMs),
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
  parseOnlyBuiltDependencies,
  queryRegistry,
};
