#!/usr/bin/env node
// Patch hardat-utils maxRedirections bug caused by undici 7.x (Node.js 22+)
// Finds all @nomicfoundation/hardat-utils copies in node_modules and removes
// the maxRedirections property from undici.Agent() options.

const fs = require('fs');
const path = require('path');

function* findHardatCopyDirs(baseDir, depth = 0) {
  if (depth > 6) return;
  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    const fullPath = path.join(baseDir, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name === '.pnpm' || entry.name === '.git') continue;
    // Avoid re-scanning the root node_modules
    if (depth > 0 && entry.name === 'node_modules') {
      // Yield files inside this nested node_modules
      yield* findHardatCopyDirs(fullPath, depth + 1);
      continue;
    }
    const pkgPath = path.join(fullPath, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg.name && depth < 3) {
          process.stderr.write(`[depth=${depth}] pkg ${pkg.name} at ${fullPath}\n`);
        }
        if (pkg.name === '@nomicfoundation/hardat-utils' || pkg.name === 'hardat') {
          process.stderr.write(`[depth=${depth}] -> MATCH: ${pkg.name}\n`);
          yield fullPath;
        }
      } catch { /* skip */ }
    }
    yield* findHardatCopyDirs(fullPath, depth + 1);
  }
}

function patchFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  const before = content;
  // Remove lines containing 'maxRedirections'
  content = content.replace(/.*maxRedirections[^\n]*\n/g, '');
  // Remove lines containing 'DEFAULT_MAX_REDIRECTS'
  content = content.replace(/.*DEFAULT_MAX_REDIRECTS[^\n]*\n/g, '');
  if (content !== before) {
    fs.writeFileSync(filePath, content, 'utf8');
    return true;
  }
  return false;
}

const nodeModules = path.resolve(__dirname, '..', 'node_modules');
if (!fs.existsSync(nodeModules)) {
  process.stderr.write('node_modules not found\n');
  process.exit(1);
}

let patchedCount = 0;
let foundDirs = 0;
// Directories that contain hardat-utils or hardat package
for (const dir of findHardatCopyDirs(nodeModules)) {
  foundDirs++;
  process.stderr.write(`Found hardat dir: ${dir}\n`);
  // Look for request.ts and request.js inside
  for (const name of ['src', 'dist/src']) {
    const tsPath = path.join(dir, name, 'internal', 'request.ts');
    const jsPath = path.join(dir, name, 'internal', 'request.js');
    if (fs.existsSync(tsPath) && patchFile(tsPath)) {
      patchedCount++;
      process.stderr.write(`  patched TS: ${tsPath}\n`);
    }
    if (fs.existsSync(jsPath) && patchFile(jsPath)) {
      patchedCount++;
      process.stderr.write(`  patched JS: ${jsPath}\n`);
    }
  }
}
process.stderr.write(`Found ${foundDirs} hardat dirs, patched ${patchedCount} files\n`);

if (patchedCount === 0) {
  process.stderr.write('No hardat-utils files patched (may already be patched)\n');
} else {
  process.stderr.write(`Patched ${patchedCount} hardat-utils file(s)\n`);
}