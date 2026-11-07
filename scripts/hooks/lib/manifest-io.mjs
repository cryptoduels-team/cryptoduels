/**
 * Manifest helpers shared by the two dependency gates.
 *
 * `check-build-scripts-allowlist.mjs` and `check-new-deps.mjs` each carried a
 * private copy of all four functions below. Both gates guard the supply chain,
 * so a fix to the path-injection guard or to the "what counts as changed"
 * rule had to be made twice — and a gate that is only fixed in one of its two
 * copies is a gate with a hole.
 *
 * Every function takes its I/O as a parameter so it can be tested without a
 * repository.
 */

import { pathToFileURL } from 'node:url';

/**
 * Compare `import.meta.url` against the CLI path, normalising Windows separators.
 * A gate that mis-detects "am I the entry point?" either does nothing or runs twice.
 */
export function isMainModule(importMetaUrl, argvPath) {
  if (!argvPath) return false;
  return importMetaUrl === pathToFileURL(argvPath.replace(/\\/g, '/')).href;
}

/**
 * Parse a package.json object into an array of `{ name, version }` for one
 * dependency-type key.
 */
export function extractDeps(pkgJson, depKey) {
  const deps = pkgJson[depKey] || {};
  return Object.entries(deps).map(([name, version]) => ({ name, version }));
}

/**
 * Entries that are newly added or whose version string changed between `head`
 * and `staged`, compared per dependency-type key.
 *
 * Comparing per key is deliberate: a dependency that moves from `dependencies`
 * to `devDependencies` has no counterpart under its new key, so it counts as
 * changed. The resolved tree and the lockfile both change, and the
 * supply-chain gates must look at it.
 *
 * Returns an array rather than a Map because both callers iterate it directly.
 */
export function collectChangedDependencies(staged, head) {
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
 * Read and parse a manifest through a caller-supplied `git show` function.
 *
 * A missing blob, unparsable JSON and a failing git call all read as `null`:
 * the callers treat "cannot read" as "nothing to compare", and a gate must
 * never crash on a manifest it cannot parse.
 */
export function readManifest(gitShow) {
  try {
    const blob = gitShow();
    if (!blob) return null;
    return JSON.parse(blob);
  } catch {
    return null;
  }
}

/** Read a file, returning an empty string when it does not exist. */
export function readPnpmWorkspace(readFileFn, path) {
  try {
    return readFileFn(path, 'utf8');
  } catch {
    return '';
  }
}

/**
 * True when `path` is a package.json safe to hand to a shell.
 *
 * Both gates ran the same inline regex. A hostile path such as
 * `a$(touch pwn)/package.json` must never reach `execFileSync`, and a path that
 * is not a manifest must never be parsed as one.
 *
 * Additionally, any `..` segment (directory traversal) is rejected so paths
 * like `../package.json` or `a/../../package.json` never reach a shell even
 * when they match the character class.
 */
export function isSafeManifestPath(path) {
  if (path.split('/').includes('..')) return false;
  return /^[A-Za-z0-9_@./-]*package\.json$/.test(path);
}

/**
 * For npm alias specs (`"npm:pkg@range"`), extract the real package name so the
 * registry query and the exception list use the underlying dependency instead
 * of the literal alias.
 *
 * Returns null for every non-alias spec. Callers write
 * `extractAliasPackage(dep.version) || dep.name`, so returning the version
 * string here would make `"^4.0.0"` hijack both the registry query and the
 * exception match — silently bypassing the freshness gate for every ordinary
 * dependency (findings R3-001, R3-002, R4-alias-passthrough-gate-bypass).
 */
export function extractAliasPackage(versionSpec) {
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
 * The version portion of an `npm:` alias spec, for resolving it against the
 * registry. `npm:lodash@^4.0.0` → `^4.0.0`, `npm:@babel/core@7.0.0` → `7.0.0`.
 *
 * Returns `null` when the spec is not an alias, and `''` when it is an alias with
 * no version pin — the two need different handling, so they must not collapse
 * into the same value.
 *
 * Why this exists: `npm:` is in the unresolvable-prefix lists, so passing the raw
 * alias spec to the resolver made every alias look unresolvable and skip the
 * freshness and install-script checks with only a warning. The registry query
 * already used the real package name, so the gate knew what it was looking at and
 * declined to check it anyway (judgment-day JD-A-001, JD-A-002).
 */
export function extractAliasVersionSpec(versionSpec) {
  const name = extractAliasPackage(versionSpec);
  if (name === null) return null;
  const withoutVersion = versionSpec.slice('npm:'.length).slice(name.length);
  return withoutVersion.replace(/^@/, '');
}

/**
 * Read a manifest at HEAD and in the index, using the caller's `execFile`.
 *
 * Returns `null` on either side when git cannot produce the blob, so a gate
 * reports "nothing to compare" instead of crashing on a manifest it cannot read.
 */
export function readManifestPair(execFile, path) {
  return {
    head: readManifest(
      () => String(execFile('git', ['show', `HEAD:${path}`], { encoding: 'utf8' })) || null,
    ),
    // Close over `path` rather than expecting readManifest to pass it: the
    // callback takes no arguments, and a `(p) => ...` shape silently produced
    // `git show :undefined` until MP.1 caught it.
    staged: readManifest(
      () => String(execFile('git', ['show', `:${path}`], { encoding: 'utf8' })) || null,
    ),
  };
}

/**
 * Read HEAD and staged manifests for every path, rejecting unsafe paths.
 *
 * Returns `{ head, staged }` maps keyed by path. A path that fails the safety
 * check, or whose read throws, warns and is skipped rather than aborting the
 * gate: one unreadable manifest must not stop the others from being checked.
 */
export function readAllManifestPairs(execFile, paths, warn) {
  const head = {};
  const staged = {};
  for (const path of paths) {
    if (!isSafeManifestPath(path)) {
      warn(`${path} — rejected by path safety check`);
      continue;
    }
    // No try/catch: `readManifest` absorbs every read failure and returns null,
    // so a pair can never throw. A catch here would be unreachable code that
    // reads as if unreadable manifests were reported — they are not.
    const pair = readManifestPair(execFile, path);
    head[path] = pair.head;
    staged[path] = pair.staged;
  }
  return { head, staged };
}
