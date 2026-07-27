import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Fix dirname for ESM on Windows (import.meta.url is file://...)
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Apply hardhat-utils undici maxRedirections patch to all installed copies.
 *
 * hardhat-utils 4.x injects `maxRedirections` into the undici Agent options.
 * undici 7.x (bundled with Node.js 22+) dropped support for that option →
 * InvalidArgumentError. This patch removes it from both the TS source and the
 * compiled JS output so the code works with undici 6.x and 7.x.
 */

const ROOT = resolve(__dirname, '..');
let patched = 0;

// Find ALL hardhat-utils copies (pnpm hoisted + nested + workspace-level)
function findHardhatUtils(rootDir, visited = new Set()) {
  const results = [];
  const searchDirs = [
    join(rootDir, 'node_modules', '@nomicfoundation'),
    join(rootDir, 'contracts', 'node_modules', '@nomicfoundation'),
  ];

  for (const dir of searchDirs) {
    if (visited.has(dir)) continue;
    visited.add(dir);

    if (!fs.existsSync(dir)) continue;

    const candidates = fs.readdirSync(dir).filter(f => f.startsWith('hardhat-utils'));
    for (const name of candidates) {
      const pkgPath = join(dir, name, 'package.json');
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
          if (pkg.name === '@nomicfoundation/hardhat-utils') {
            results.push(join(dir, name));
          }
        } catch { /* skip */ }
      }
    }
  }

  // Also search deeply nested node_modules (e.g. hardhat/node_modules/@nomic...)
  for (const baseNM of [
    join(rootDir, 'node_modules'),
    join(rootDir, 'contracts', 'node_modules'),
  ]) {
    if (!fs.existsSync(baseNM)) continue;
    const subDirs = fs.readdirSync(baseNM);
    for (const sub of subDirs) {
      if (sub.startsWith('hardhat')) {
        const nestedNM = join(baseNM, sub, 'node_modules', '@nomicfoundation', 'hardhat-utils');
        if (fs.existsSync(join(nestedNM, 'package.json'))) {
          results.push(nestedNM);
        }
      }
    }
  }

  // Deduplicate
  return [...new Set(results)];
}

for (const pkgDir of findHardhatUtils(ROOT)) {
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
    ? `[hardhat-utils] patched ${patched} file(s).`
    : '[hardhat-utils] no changes needed.',
);