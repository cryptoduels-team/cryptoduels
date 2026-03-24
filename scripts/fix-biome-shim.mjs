/**
 * fix-biome-shim.mjs
 *
 * Workaround for pnpm + Windows: Node.js cannot follow pnpm's symlinks
 * for @biomejs/cli-win32-x64 (realpathSync fails with UNKNOWN error).
 *
 * This script:
 * 1. Replaces the broken symlink inside biome's virtual store with a real copy
 * 2. Creates .bin/biome shims if missing
 *
 * Runs as postinstall. Safe to run on non-Windows (exits early).
 */

import {
  existsSync,
  cpSync,
  rmSync,
  lstatSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
} from 'node:fs';
import { resolve, join } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PNPM_STORE = join(ROOT, 'node_modules', '.pnpm');
const BIOME_PKG = '@biomejs+biome';
const CLI_PKG = '@biomejs+cli-win32-x64';

if (process.platform !== 'win32') {
  process.exit(0);
}

// Find the installed biome version dynamically
const biomeDir = findVersionedDir(BIOME_PKG);
const cliDir = findVersionedDir(CLI_PKG);

if (!biomeDir || !cliDir) {
  // Biome not installed yet or platform binary missing — skip silently
  process.exit(0);
}

const symlinkTarget = join(biomeDir, 'node_modules', '@biomejs', 'cli-win32-x64');
const cliSource = join(cliDir, 'node_modules', '@biomejs', 'cli-win32-x64');

// Step 1: Fix the symlink inside biome's virtual store
if (existsSync(symlinkTarget)) {
  try {
    const stat = lstatSync(symlinkTarget);
    if (stat.isSymbolicLink()) {
      rmSync(symlinkTarget, { recursive: true, force: true });
      cpSync(cliSource, symlinkTarget, { recursive: true });
      console.log('[fix-biome-shim] Replaced broken symlink with copy');
    }
  } catch {
    // Already a directory (previous fix applied) — nothing to do
  }
}

// Step 2: Ensure .bin/biome shims exist
const binDir = join(ROOT, 'node_modules', '.bin');
const biomeBin = join(biomeDir, 'node_modules', '@biomejs', 'biome', 'bin', 'biome');
mkdirSync(binDir, { recursive: true });

if (!existsSync(join(binDir, 'biome')) || !existsSync(join(binDir, 'biome.CMD'))) {
  const shContent = `#!/bin/sh\nexec node "${biomeBin.replace(/\\/g, '/')}" "$@"\n`;
  const cmdContent = `@ECHO off\r\nnode "${biomeBin}" %*\r\n`;

  writeFileSync(join(binDir, 'biome'), shContent, { mode: 0o755 });
  writeFileSync(join(binDir, 'biome.CMD'), cmdContent);
  console.log('[fix-biome-shim] Created .bin/biome shims');
}

function findVersionedDir(pkgPrefix) {
  if (!existsSync(PNPM_STORE)) return null;
  const entries = readdirSync(PNPM_STORE);
  const match = entries.find((e) => e.startsWith(pkgPrefix + '@'));
  return match ? join(PNPM_STORE, match) : null;
}
