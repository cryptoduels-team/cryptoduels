#!/usr/bin/env node

// verify-stockfish.mjs — Download, verify SHA-256, and install the pinned
// Stockfish binary.  Never falls back to an unverified binary.
//
// Exit codes:
//   0 — success (downloaded + verified + installed)
//   1 — manifest error (missing/broken manifest, bad hash, missing field)
//   2 — network / download error
//   3 — checksum mismatch
//   4 — extraction / install error
//
// Usage:
//   node verify-stockfish.mjs --install <destination-path>
//     Download, verify, and install the binary.
//   node verify-stockfish.mjs --dry-run
//     Validate the manifest and compute expected hash without downloading.
//     (No network.)
//
// SHA-256 source: GitHub release API (https://api.github.com/repos/official-stockfish/
// Stockfish/releases/latest) — field `assets[].digest` — verified by downloading
// and running sha256sum against a temporary copy.
//
// Official release page: https://github.com/official-stockfish/Stockfish/releases/tag/sf_19

import { execSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = join(__dirname, '..', 'apps', 'worker', 'stockfish.manifest.json');

// ── Helpers ──────────────────────────────────────────────────────────────

function die(msg, code = 1) {
  console.error(`FATAL: ${msg}`);
  process.exit(code);
}

function log(...args) {
  console.log(`[stockfish] ${args.join(' ')}`);
}

// ── Load manifest ──────────────────────────────────────────────────────

let manifest;
try {
  manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf-8'));
} catch {
  die(`Cannot read manifest: ${MANIFEST_PATH}`);
}

for (const field of ['version', 'tag', 'downloadUrl', 'sha256', 'assetName']) {
  if (!manifest[field]) {
    die(`Manifest missing required field: ${field}`);
  }
}

// ── Dry-run mode ───────────────────────────────────────────────────────

if (process.argv.includes('--dry-run')) {
  log('DRY RUN — manifest validated, no network');
  log(`  version : ${manifest.version} (${manifest.tag})`);
  log(`  asset   : ${manifest.assetName}`);
  log(`  sha256  : ${manifest.sha256}`);
  log(`  url     : ${manifest.downloadUrl}`);
  console.log('DRY RUN OK');
  process.exit(0);
}

// ── Install mode ───────────────────────────────────────────────────────

const installDest = (() => {
  const flag = process.argv.find((a) => a.startsWith('--install='));
  if (flag) return flag.split('=')[1];
  const idx = process.argv.indexOf('--install');
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return '';
})();

if (!installDest) {
  die('Usage: verify-stockfish.mjs --install <destination-path>');
}

const destDir = dirname(installDest);

// 1. Download the tarball to a temp file
const tmpDir = join(dirname(installDest), '.stockfish-tmp');
const tmpTarball = join(tmpDir, manifest.assetName);

// The temp directory must exist before curl writes into it.  Without this the
// download fails and, because the provisioning phase is mandatory, every build
// would fail instead of leaving engine detection off.
mkdirSync(tmpDir, { recursive: true });

log('downloading', manifest.downloadUrl);
try {
  execSync(`curl -sfL --max-time 120 -o "${tmpTarball}" "${manifest.downloadUrl}"`, {
    stdio: 'inherit',
  });
} catch (err) {
  die(`Download failed: ${err instanceof Error ? err.message : String(err)}`, 2);
}

// 2. Verify SHA-256
log('verifying SHA-256 ...');
// GNU coreutils prefixes the digest with a backslash when it escapes the file
// name, which some shells (Git Bash on Windows) trigger. Strip it and take the
// first whitespace-delimited token rather than assuming the output shape.
const actualHash = (execSync(`sha256sum "${tmpTarball}"`, { encoding: 'utf-8' }) || '')
  .trim()
  .replace(/^\\/, '')
  .split(/\s+/)[0]
  .toLowerCase();

if (actualHash !== manifest.sha256.toLowerCase()) {
  die(`SHA-256 mismatch: expected ${manifest.sha256}, got ${actualHash}`, 3);
}
log('SHA-256 verified ✓');

// 3. Extract and install
log('extracting and installing to', installDest);
try {
  // Ensure destination directory exists
  execSync(`mkdir -p "${destDir}"`);

  // Extract the binary.  The tarball contains stockfish/<binary_name>.
  const binaryInsideTarball = manifest.binaryPathInTarball;
  // `-C` is positional in tar: it only applies to the file arguments that
  // FOLLOW it. With `-C` last, tar extracts into the current working directory
  // and the copy below reads a path that was never written — which is exactly
  // how this build failed (exit 0 from tar, ENOENT from cp).
  execSync(`tar -xzf "${tmpTarball}" -C "${tmpDir}" "${binaryInsideTarball}"`);

  // Copy into place
  const extractedPath = join(tmpDir, binaryInsideTarball);
  if (!existsSync(extractedPath)) {
    die(`Extraction produced no binary at ${extractedPath} — tar reported success`, 4);
  }
  execSync(`cp "${extractedPath}" "${installDest}"`);
  chmodSync(installDest, 0o755);
  log('installed to', installDest);
} catch (err) {
  die(`Install failed: ${err instanceof Error ? err.message : String(err)}`, 4);
}

// 4. Cleanup
try {
  execSync(`rm -rf "${tmpDir}"`);
} catch {
  // best-effort cleanup
}

log('done ✓');
