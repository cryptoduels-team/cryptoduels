/**
 * Supply-chain gate: block commits that add or bump dependencies with
 * versions published less than 7 days ago, AND run `pnpm audit` when
 * pnpm-lock.yaml is staged (fail-open on network errors).
 *
 * Exit 0 = allow, exit 1 = block (freshness violation).
 *
 * This script is designed for testability:
 *   - collectChangedDependencies(staged, head)  -> pure
 *   - isTooFresh(publishedAt, now, limitDays)   -> pure
 *   - matchException(entry, exceptions)          -> pure
 *   - classifyAuditOutcome({stdout,stderr,message}) -> 'blocked'|'clean'|'unavailable'
 *   - checkNewDeps(opts) accepts injectable `queryRegistryFn` and
 *     `runAuditFn` so tests can exercise every branch without
 *     hitting the network or git.
 *
 * Fail-open rules (same as the freshness gate):
 *   - npm registry unreachable -> warn, allow
 *   - pnpm audit unreachable/crash -> warn, allow
 *   - A valid vulnerability finding -> block
 */

import { pathToFileURL } from 'node:url';

/* ------------------------------------------------------------------ */
/*  Pure helpers (testable without network / git)                      */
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
 * Return an array of { name, version, manifestPath } for dependencies
 * that are newly added or whose version string changed between the head
 * and staged versions.  Unchanged and removed entries are excluded.
 *
 * @param {{ [key: string]: any }} head   - parsed HEAD package.json
 * @param {{ [key: string]: any }} staged - parsed staged package.json
 * @returns {{ name: string, version: string, manifestPath: string }[]}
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
 * Check whether a published-at date is less than limitDays ago from now.
 *
 * @param {string} publishedAt - ISO 8601 date string from npm time
 * @param {number} now         - timestamp in ms
 * @param {number} limitDays   - e.g. 7
 * @returns {boolean} true if the version is TOO FRESH (should block)
 */
function isTooFresh(publishedAt, now, limitDays) {
  if (!publishedAt) return false;
  const pubMs = Date.parse(publishedAt);
  if (Number.isNaN(pubMs)) return false;
  const limitMs = limitDays * 24 * 60 * 60 * 1000;
  return now - pubMs < limitMs;
}

/**
 * Parse the exceptions file and return a list of { name, version? } entries.
 *
 * For scoped packages (@scope/name@version) the version separator is the
 * last '@' that is not at index 0 — this avoids treating '@babel/core@7.0.0'
 * as name='@babel/core@7.0.0' with no version.
 *
 * @param {string} content - file contents
 * @returns {{ name: string, version?: string }[]}
 */
function parseExceptions(content) {
  const result = [];
  for (const raw of String(content ?? '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('@')) {
      // Scoped package: '@scope/name' or '@scope/name@version'.
      // Find the last '@' that is not at index 0.
      const lastAt = line.lastIndexOf('@');
      if (lastAt > 0 && lastAt < line.length - 1) {
        result.push({ name: line.substring(0, lastAt), version: line.substring(lastAt + 1) });
      } else {
        result.push({ name: line, version: undefined });
      }
    } else {
      const atIdx = line.indexOf('@');
      if (atIdx > 0) {
        result.push({ name: line.substring(0, atIdx), version: line.substring(atIdx + 1) });
      } else {
        result.push({ name: line, version: undefined });
      }
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/*  Version resolution                                                 */
/* ------------------------------------------------------------------ */

/**
 * Non-registry spec markers that cannot be resolved against the npm
 * registry and must never silently pass the freshness check.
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
const UNRESOLVABLE_SPEC = 'unresolvable-registry-spec';

/**
 * Parse a version string into a [major, minor, patch] tuple.
 * Returns [NaN, NaN, NaN] on failure.
 */
function parseSemver(v) {
  if (!v) return [NaN, NaN, NaN];
  const clean = v.replace(/^v/, '');
  const parts = clean.split('.').map(Number);
  if (parts.some(Number.isNaN)) return [NaN, NaN, NaN];
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * Compare two semver tuples. Returns -1, 0, or 1.
 */
function semverCmp(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

/**
 * Check whether a resolved version satisfies a range spec.
 * Supports: ^ ~ >= > < = * x
 */
function satisfiesRange(versionStr, spec) {
  const specTrimmed = spec.trim();
  if (specTrimmed === '*' || specTrimmed === 'x') return true;
  if (specTrimmed === versionStr) return true;

  const ver = parseSemver(versionStr);
  if (Number.isNaN(ver[0])) return false;

  // ^range
  if (specTrimmed.startsWith('^')) {
    const base = parseSemver(specTrimmed.slice(1));
    if (base[0] === 0 && base[1] === 0) return ver[0] === 0 && ver[1] === 0 && ver[2] >= base[2];
    if (base[0] === 0) return ver[0] === 0 && ver[1] >= base[1];
    return ver[0] === base[0] && semverCmp(ver, base) >= 0;
  }
  // ~range
  if (specTrimmed.startsWith('~')) {
    const base = parseSemver(specTrimmed.slice(1));
    return ver[0] === base[0] && ver[1] === base[1] && ver[2] >= base[2];
  }
  // >= (check before > so "1.0.0" satisfies ">=1.0.0")
  if (specTrimmed.startsWith('>=')) {
    const base = parseSemver(specTrimmed.slice(2));
    return semverCmp(ver, base) >= 0;
  }
  // > (must come after >= so "1.0.0" does NOT satisfy ">1.0.0")
  if (specTrimmed.startsWith('>')) {
    const base = parseSemver(specTrimmed.slice(1));
    return semverCmp(ver, base) > 0;
  }
  // <= (check before < so "1.0.0" satisfies "<=1.0.0")
  if (specTrimmed.startsWith('<=')) {
    const base = parseSemver(specTrimmed.slice(2));
    return semverCmp(ver, base) <= 0;
  }
  // < (must come after <= so "1.0.0" does NOT satisfy "<1.0.0")
  if (specTrimmed.startsWith('<')) {
    const base = parseSemver(specTrimmed.slice(1));
    return semverCmp(ver, base) < 0;
  }
  // =
  if (specTrimmed.startsWith('=')) {
    return specTrimmed.slice(1).trim() === versionStr;
  }
  return false;
}

/**
 * Resolve a version spec against registry data.
 *
 * @param {string} spec - version string from package.json (e.g. '1.2.3', '^1.2.3', 'latest')
 * @param {{ versions: string[], 'dist-tags': { [k: string]: string }, time: { [k: string]: string } }} registryData
 * @returns {string} exact version string, or 'unresolvable-registry-spec'
 */
function resolveSpec(spec, registryData) {
  const trimmed = spec.trim();

  // Unresolvable non-registry specs
  for (const prefix of UNRESOLVABLE_PREFIXES) {
    if (trimmed.startsWith(prefix)) return UNRESOLVABLE_SPEC;
  }

  const { versions, 'dist-tags': distTags } = registryData;
  if (versions.length === 0) return UNRESOLVABLE_SPEC;

  // Exact pin (with or without 'v' prefix)
  if (versions.includes(trimmed)) return trimmed;
  const bare = trimmed.replace(/^v/, '');
  if (versions.includes(bare)) return bare;

  // Dist-tag
  if (distTags?.[trimmed]) return distTags[trimmed];

  // Range: find highest version satisfying the range
  let best = null;
  for (const v of versions) {
    if (satisfiesRange(v, trimmed)) {
      if (best === null || semverCmp(parseSemver(v), parseSemver(best)) > 0) {
        best = v;
      }
    }
  }
  if (best) return best;

  return UNRESOLVABLE_SPEC;
}
/**
 * For npm alias specs ("npm:pkg@range"), extract the real package name so the
 * registry query and the exception list use the underlying dep instead of the
 * literal alias.
 *
 * Returns null for every non-alias spec. Callers write
 * `extractAliasPackage(dep.version) || dep.name`, so returning the version
 * string here would make "^4.0.0" hijack both the registry query and the
 * exception match — silently bypassing the freshness gate for every ordinary
 * dependency (findings R3-001, R3-002, R4-alias-passthrough-gate-bypass).
 *
 * @param {string} versionSpec - the version field from package.json
 * @returns {string|null} the underlying package name, or null when not an alias
 */
function extractAliasPackage(versionSpec) {
  if (typeof versionSpec !== 'string' || !versionSpec.startsWith('npm:')) return null;
  const afterPrefix = versionSpec.slice(4);
  if (!afterPrefix) return null;
  // Scoped: '@scope/name@version' → '@scope/name'
  if (afterPrefix.startsWith('@')) {
    const lastAt = afterPrefix.lastIndexOf('@');
    if (lastAt > 0 && lastAt < afterPrefix.length - 1) {
      return afterPrefix.substring(0, lastAt);
    }
    return afterPrefix; // '@scope/name' with no version
  }
  // Unscoped: 'pkg@version' or 'pkg' with no version
  const atIdx = afterPrefix.indexOf('@');
  if (atIdx > 0) return afterPrefix.substring(0, atIdx);
  return afterPrefix; // bare name with no '@version' portion
}

/**
 * Check whether a dependency matches the exception list.
 *
 * @param {{ name: string, version?: string }} dep
 * @param {{ name: string, version?: string }[]} exceptions
 * @returns {boolean}
 */
function matchException(dep, exceptions) {
  for (const exc of exceptions) {
    if (exc.name !== dep.name) continue;
    if (exc.version !== undefined && dep.version !== exc.version) continue;
    return true;
  }
  return false;
}

/** Compare import.meta.url against the CLI path, handling Windows */
function isMainModule(importMetaUrl, argvPath) {
  if (!argvPath) return false;
  return importMetaUrl === pathToFileURL(argvPath.replace(/\\/g, '/')).href;
}

/* ------------------------------------------------------------------ */
/*  Git helpers (injected for testability)                             */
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

/* ------------------------------------------------------------------ */
/*  Registry helper                                                    */
/* ------------------------------------------------------------------ */

async function queryRegistry(packageName, timeoutMs) {
  const url = `https://registry.npmjs.org/${encodeURIComponent(packageName)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return { publishedAt: null, error: `HTTP ${resp.status}`, registryData: null };
    const json = await resp.json();
    const versionStripped = json.version || '';
    const publishedAt = json.time?.[versionStripped] || null;
    return {
      publishedAt,
      error: null,
      registryData: json.time
        ? {
            versions: Object.keys(json.versions || {}),
            'dist-tags': json['dist-tags'] || {},
            time: json.time,
          }
        : null,
    };
  } catch (err) {
    return { publishedAt: null, error: err.message || String(err), registryData: null };
  }
}

/* ------------------------------------------------------------------ */
/*  Manifest collection                                                */
/* ------------------------------------------------------------------ */

function collectStagedManifests(gitDiffFilter) {
  const output = gitDiffFilter();
  return output
    .split('\n')
    .filter(Boolean)
    .filter((p) => p.endsWith('package.json'));
}

function detectLockfileStaging(rawPaths) {
  return (
    rawPaths.includes('pnpm-lock.yaml') ||
    rawPaths.includes('yarn.lock') ||
    rawPaths.includes('package-lock.json')
  );
}

const EXCEPTION_FILE_PATH = 'scripts/hooks/dependency-exceptions.txt';

function readExceptionsFile(readFileFn, path) {
  try {
    return readFileFn(path, 'utf8');
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------------ */
/*  Classifier                                                         */
/* ------------------------------------------------------------------ */

/**
 * Classify the raw output of `pnpm audit --prod --audit-level high`.
 *
 * Return values:
 *   'blocked'  — pnpm reported vulnerabilities (stdout contains "vulnerabilit").
 *   'clean'    — pnpm reported no vulnerabilities ("found 0" / "No known").
 *   'unavailable' — pnpm could not run (stderr has errors, stdout is empty,
 *                   or any other non-vulnerability output).
 *
 * @param {object} input - the thrown child-process error object
 * @param {string} input.stdout - audit report (findings or "0 vulnerabilities")
 * @param {string} input.stderr - stderr (registry errors, ENOTFOUND etc.)
 * @param {string} input.message - execSync error message
 * @returns {'blocked' | 'clean' | 'unavailable'}
 */
function classifyAuditOutcome(input) {
  const { stdout } = input;

  // Explicitly clean — pass (checked BEFORE the vulnerability match so the
  // pattern runs first and avoids false-blocks below).
  // pnpm prints "No known vulnerabilities found" on a clean audit; older
  // code only matched "found 0 vulnerabilities" and misclassified clean
  // audits as findings, blocking the commit unnecessarily.
  if (/no known vulnerabilities|found\s*0\s*vulnerabilit/i.test(stdout)) {
    return 'clean';
  }
  // A report whose worst severity is below the requested level is not a block.
  // `pnpm audit --audit-level high` still PRINTS moderate and low findings and
  // only changes the exit code, so matching the bare word "vulnerability"
  // rejected trees the gate was never asked to reject — and blamed a fresh
  // dependency that did not exist. Observed on main: two pre-existing moderates
  // (minimatch, glob) blocked every commit while no high finding was reported.
  if (/vulnerabilit/i.test(stdout)) {
    const hasHighOrCritical = /\b(high|critical)\b/i.test(stdout);
    return hasHighOrCritical ? 'blocked' : 'clean';
  }
  // Everything else (empty stdout, ERR_PNPM_*, ENOTFOUND, timeouts) — fail open
  return 'unavailable';
}

/* ------------------------------------------------------------------ */
/*  Freshness check                                                    */
/* ------------------------------------------------------------------ */

async function checkNewDeps(opts) {
  const {
    stagedManifests,
    headManifests,
    stagedManifestsParsed,
    queryRegistryFn,
    timeoutMs,
    exceptions,
    limitDays,
    now,
    runAuditFn,
  } = opts;

  const blocks = [];
  const warnings = [];

  /* ------------------------------------------------------------------ */
  /*  pnpm audit pass                                                    */
  /* ------------------------------------------------------------------ */
  if (runAuditFn) {
    try {
      const auditResult = await runAuditFn();
      if (auditResult.blocked) {
        blocks.push(
          `BLOCK: ${auditResult.warnings?.join('; ') || 'pnpm audit found vulnerabilities'}`,
        );
      }
      for (const w of auditResult.warnings || []) {
        warnings.push(w);
      }
    } catch (err) {
      warnings.push(`NETWORK: pnpm audit failed (${err.message || err}) — allowing.`);
    }
  }

  for (const path of stagedManifests) {
    const staged = stagedManifestsParsed[path];
    const head = headManifests[path] || {};
    // Tolerate null/undefined manifests: unreadable or unparsable manifests
    // are a lint/format issue, not a freshness violation.
    if (!staged) {
      warnings.push(`WARNING: ${path} — manifest could not be read or parsed, skipping`);
      continue;
    }
    if (!head) {
      headManifests[path] = {};
    }
    const changed = collectChangedDependencies(staged, head);

    // Batch-registry: query all changed deps in parallel so latency does
    // not multiply with the number of dependencies (findings 1/12).
    const batchResults = await Promise.all(
      changed.map(async (d) => {
        const aliasPackageName = extractAliasPackage(d.version);
        const queryName = aliasPackageName || d.name;
        return { dep: d, queryName, result: await queryRegistryFn(queryName, timeoutMs) };
      }),
    );

    for (const { dep, queryName, result } of batchResults) {
      // For npm alias specs, match the underlying package name against
      // exceptions so the file can exempt the real dep even when the
      // manifest stores the alias form ("npm:lodash@^4.0.0").
      const excName = extractAliasPackage(dep.version) || dep.name;
      if (matchException({ name: excName, version: dep.version }, exceptions)) {
        warnings.push(
          `WARNING: ${dep.name}@${dep.version} — ${path} (exception, review in PR description)`,
        );
        continue;
      }

      const { error, registryData } = result;

      if (error) {
        warnings.push(
          `NETWORK: could not reach npm registry for ${queryName} (${error}) — allowing.`,
        );
        continue;
      }

      // Resolve the spec against registry data to find the exact version
      // whose publish date should be checked.  For unresolvable specs
      // (workspace:, file:, etc.) we warn and skip — the gate never
      // silently passes them.
      if (registryData) {
        const resolvedVersion = resolveSpec(dep.version, registryData);
        if (resolvedVersion === UNRESOLVABLE_SPEC) {
          warnings.push(
            `WARNING: ${dep.name}@${dep.version} — ${path} (unresolvable non-registry spec, cannot verify freshness)`,
          );
          continue;
        }
        const resolvedPublishedAt = registryData.time?.[resolvedVersion] || null;
        if (!resolvedPublishedAt) {
          warnings.push(
            `WARNING: ${dep.name}@${dep.version} — ${path} (time[${resolvedVersion}] missing, cannot verify freshness)`,
          );
        } else if (isTooFresh(resolvedPublishedAt, now, limitDays)) {
          blocks.push(
            `BLOCK: ${dep.name}@${dep.version} resolved to ${resolvedVersion}, published ${resolvedPublishedAt} (${path}) — versions must be ≥${limitDays} days old unless justified and added to dependency-exceptions.txt`,
          );
        }
      } else {
        // registryData is null: either fetch crashed or the response had no
        // "time" field.  Do NOT silently pass — always warn so the operator
        // knows freshness was not verified (findings 8/3).
        warnings.push(
          `WARNING: ${queryName} — registry returned no publish-time data, freshness check SKIPPED`,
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

  // Run git diff — args array avoids shell interpolation.
  const rawPaths = String(
    execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
      encoding: 'utf8',
    }),
  );
  const stagedPaths = collectStagedManifests(() => rawPaths);

  // A lockfile-only staged change stages no package.json, but it is exactly
  // when new transitive dependencies (and advisories) enter the tree: the
  // audit below must still run in that case.
  if (stagedPaths.length === 0 && !detectLockfileStaging(rawPaths.split('\n'))) {
    process.exit(0);
  }

  const headManifests = {};
  const stagedManifestsParsed = {};

  for (const path of stagedPaths) {
    // Path injection guard (R3): reject paths with shell metacharacters.
    // A hostile path like `a$(touch pwn)/package.json` must never reach
    // the shell. Skip with a warning instead.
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

  const exceptionsContent = readExceptionsFile(readFileSync, EXCEPTION_FILE_PATH);
  const exceptions = parseExceptions(exceptionsContent);

  // ---- pnpm audit pass ----
  // Check pnpm-lock.yaml for known vulnerabilities.
  // If the registry is unreachable or the command crashes we fail open.
  let runAuditFn = null;
  // Keyed off the RAW staged list: `stagedPaths` has already been reduced to
  // package.json entries by collectStagedManifests, so filtering it for the
  // lockfile could never match and the audit below stayed unreachable while
  // the header advertised it as live.
  if (detectLockfileStaging(rawPaths.split('\n'))) {
    runAuditFn = async () => {
      const { execSync } = await import('node:child_process');
      try {
        const stdout = execSync('pnpm audit --prod --audit-level high', {
          encoding: 'utf8',
          timeout: 30000,
        });
        const classification = classifyAuditOutcome({
          stdout,
          stderr: '',
          message: 'Command succeeded',
        });
        if (classification === 'clean' || classification === 'blocked') {
          return {
            blocked: classification === 'blocked',
            warnings: classification === 'blocked' ? [stdout] : [],
            blocks: [],
          };
        }
        return { blocked: false, warnings: [], blocks: [] };
      } catch (err) {
        const classification = classifyAuditOutcome({
          stdout: err.stdout || '',
          stderr: err.stderr || '',
          message: err.message || String(err),
        });
        if (classification === 'blocked') {
          return {
            blocked: true,
            warnings: [err.stdout || err.message],
            blocks: [],
          };
        }
        throw new Error(err.message || String(err));
      }
    };
  }

  const result = await checkNewDeps({
    stagedManifests: stagedPaths,
    headManifests,
    stagedManifestsParsed,
    queryRegistryFn: (name) => queryRegistry(name, 5000),
    runAuditFn,
    timeoutMs: 5000,
    exceptions,
    limitDays: 7,
    now: Date.now(),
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
  checkNewDeps,
  classifyAuditOutcome,
  collectChangedDependencies,
  collectStagedManifests,
  detectLockfileStaging,
  extractAliasPackage,
  isMainModule,
  isTooFresh,
  matchException,
  parseExceptions,
  parseSemver,
  resolveSpec,
  satisfiesRange,
  UNRESOLVABLE_SPEC,
};
