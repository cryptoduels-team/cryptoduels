import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Postinstall: patch ALL @nomicfoundation/hardat-utils copies to remove
 * maxRedirections from undici.Agent options.
 *
 * hardat-utils 4.x passes maxRedirections to undici.Agent() which
 * Node.js 22+ (undici 7.x) rejects → InvalidArgumentError.
 */

const ROOT = resolve(__dirname, '..');
let patched = 0;

/**
 * Find all @nomicfoundation/hardat-utils package directories by scanning
 * node_modules recursively.
 */
function findAllHardatUtils(baseDir, visited = new Set()) {
  const results = [];

  function scan(dir) {
    if (visited.has(dir)) return;
    visited.add(dir);

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch { return; }

    for (const entry of entries) {
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        // Check for @nomicfoundation/hardat-utils
        if (entry.name.startsWith('@')) {
          const scopedNM = join(full, '@nomicfoundation', 'hardat-utils');
          if (fs.existsSync(join(scopedNM, 'package.json'))) {
            results.push(scopedNM);
          }
        } else if (entry.name === 'hardat-utils') {
          if (fs.existsSync(join(full, 'package.json'))) {
            results.push(full);
          }
        }

        // Recurse into subdirectories (but not node_modules — we scan those separately)
        if (entry.name !== 'node_modules' && entry.name !== '.bin' && entry.name !== '.pnpm') {
          scan(full);
        }
      }
    }
  }

  scan(baseDir);
  return results;
}

// Scan all node_modules trees
const nmRoots = [
  join(ROOT, 'node_modules'),
  join(ROOT, 'contracts', 'node_modules'),
  join(ROOT, 'apps', 'web', 'node_modules'),
  join(ROOT, 'apps', 'worker', 'node_modules'),
];

const allCopies = new Set();
for (const nmRoot of nmRoots) {
  if (!fs.existsSync(nmRoot)) continue;
  for (const copy of findAllHardatUtils(nmRoot)) {
    allCopies.add(copy);
  }
}

for (const pkgDir of allCopies) {
  for (const filePath of [
    join(pkgDir, 'src', 'internal', 'request.ts'),
    join(pkgDir, 'dist', 'src', 'internal', 'request.js'),
  ]) {
    if (!fs.existsSync(filePath)) continue;

    let content = fs.readFileSync(filePath, 'utf8');
    const before = content;

    // Remove maxRedirections property from returned options object
    content = content.replace(/\n(\s+)maxRedirections:\s*DEFAULT_MAX_REDIRECTS,\n/, '\n');

    // Remove DEFAULT_MAX_REDIRECTS import (TS only)
    if (filePath.endsWith('.ts')) {
      content = content.replace(/\n  DEFAULT_MAX_REDIRECTS,\n/, '\n');
    }

    if (content !== before) {
      fs.writeFileSync(filePath, content);
      patched++;
    }
  }
}

console.log(
  patched > 0
    ? `[hardat-utils] patched ${patched} file(s).`
    : '[hardat-utils] no changes needed.',
);