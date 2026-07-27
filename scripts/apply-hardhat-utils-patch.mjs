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
 * Recursively find @nomicfoundation/hardat-utils under a node_modules tree.
 */
function findInDir(dir, callback) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }

  for (const e of entries) {
    const full = join(dir, e.name);

    // Check if this is @nomicfoundation/hardat-utils
    if (e.name.startsWith('@')) {
      const pkgPath = join(full, '@nomicfoundation', 'hardat-utils', 'package.json');
      if (fs.existsSync(pkgPath)) {
        callback(join(full, '@nomicfoundation', 'hardat-utils'));
      }
    } else if (e.name === 'hardat-utils') {
      const pkgPath = join(full, 'package.json');
      if (fs.existsSync(pkgPath)) {
        callback(full);
      }
    }

    // Recurse: go into ALL directories, including unscoped packages
    // (we don't recurse into node_modules here to avoid double-scanning)
    if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.pnpm') {
      findInDir(full, callback);
    }
  }
}

// Scan all node_modules trees
const nmRoots = [
  join(ROOT, 'node_modules'),
  join(ROOT, 'contracts', 'node_modules'),
  join(ROOT, 'apps', 'web', 'node_modules'),
  join(ROOT, 'apps', 'worker', 'node_modules'),
];

const found = new Set();
for (const nmRoot of nmRoots) {
  if (!fs.existsSync(nmRoot)) continue;
  findInDir(nmRoot, (pkgDir) => found.add(pkgDir));
}

for (const pkgDir of found) {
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