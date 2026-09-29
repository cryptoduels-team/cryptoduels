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
 * @param {string} content - file contents
 * @returns {{ name: string, version?: string }[]}
 */
function parseExceptions(content) {
  const result = [];
  for (const raw of String(content ?? '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const atIdx = line.indexOf('@');
    if (atIdx > 0 && !line.startsWith('@')) {
      result.push({ name: line.substring(0, atIdx), version: line.substring(atIdx + 1) });
    } else if (line.startsWith('@')) {
      result.push({ name: line, version: undefined });
    } else {
      result.push({ name: line, version: undefined });
    }
  }
  return result;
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
    if (!resp.ok) return { publishedAt: null, error: `HTTP ${resp.status}` };
    const json = await resp.json();
    const versionStripped = json.version || '';
    const publishedAt = json.time?.[versionStripped] || null;
    return { publishedAt, error: null };
  } catch (err) {
    return { publishedAt: null, error: err.message || String(err) };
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
 * @param {object} input - the thrown child-process error object
 * @param {string} input.stdout - audit report (findings or "0 vulnerabilities")
 * @param {string} input.stderr - stderr (registry errors, ENOTFOUND etc.)
 * @param {string} input.message - execSync error message
 * @returns {'blocked' | 'clean' | 'unavailable'}
 */
function classifyAuditOutcome(input) {
  const { stdout } = input;

  // Explicitly clean — pass (check before the general "vulnerabilit" match).
  // pnpm prints "No known vulnerabilities found" on a clean audit; the older
  // pattern only matched "found 0 vulnerabilities" and therefore misclassified
  // a clean audit as a finding and blocked the commit.
  if (/no known vulnerabilities|found\s*0\s*vulnerabilit/i.test(stdout)) {
    return 'clean';
  }
  // Findings report on stdout — block
  if (/vulnerabilit/i.test(stdout) || /\bhigh\b/.test(stdout)) {
    return 'blocked';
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
    const changed = collectChangedDependencies(staged, head);

    for (const dep of changed) {
      if (matchException(dep, exceptions)) {
        warnings.push(
          `WARNING: ${dep.name}@${dep.version} — ${path} (exception, review in PR description)`,
        );
        continue;
      }

      const { publishedAt, error } = await queryRegistryFn(dep.name, timeoutMs);

      if (error) {
        warnings.push(
          `NETWORK: could not reach npm registry for ${dep.name} (${error}) — allowing.`,
        );
        continue;
      }

      if (isTooFresh(publishedAt, now, limitDays)) {
        blocks.push(
          `BLOCK: ${dep.name}@${dep.version} was published ${publishedAt} (${path}) — versions must be ≥${limitDays} days old unless justified and added to dependency-exceptions.txt`,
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

  const { execSync: rawExecSync } = await import('node:child_process');

  const rawPaths = rawExecSync('git diff --cached --name-only --diff-filter=ACMR', {
    encoding: 'utf8',
  });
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
    const gitShowHead = () => {
      try {
        return rawExecSync(`git show HEAD:${path}`, { encoding: 'utf8' }).toString() || null;
      } catch {
        return null;
      }
    };

    headManifests[path] = readHeadManifest(gitShowHead, path);
    stagedManifestsParsed[path] = readStagedManifest((p) => {
      try {
        return rawExecSync(`git show :${p}`, { encoding: 'utf8' }).toString() || null;
      } catch {
        return null;
      }
    }, path);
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
    console.log(w);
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
  isMainModule,
  isTooFresh,
  matchException,
  parseExceptions,
};
