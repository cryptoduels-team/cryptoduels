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
