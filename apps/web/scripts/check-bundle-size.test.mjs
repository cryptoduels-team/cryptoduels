/**
 * Tests for the bundle size budget checker.
 *
 * The checker's contract is observable through three things only: its exit code,
 * the JSON it prints with --json, and the baseline file it writes. Every test
 * builds a throwaway `.next` fixture, so no real build is required.
 *
 * Regression this suite pins: the previous implementation matched "initial"
 * chunks by filename prefix, so Turbopack's hashed chunk names never matched and
 * the gate reported 0 KB / PASS on a build that shipped megabytes of JavaScript.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { after, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./check-bundle-size.mjs', import.meta.url));
const scratchDirs = [];

after(() => {
  // Nothing to clean: temp dirs live under the OS temp root and are per-run unique.
  scratchDirs.length = 0;
});

/** Builds a throwaway project with one `.next` tree and optional baseline. */
function makeProject({ routes, chunks, baseline }) {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-check-'));
  scratchDirs.push(dir);

  const chunksDir = join(dir, '.next', 'static', 'chunks');
  const diagnosticsDir = join(dir, '.next', 'diagnostics');
  mkdirSync(chunksDir, { recursive: true });
  mkdirSync(diagnosticsDir, { recursive: true });

  for (const [name, bytes] of Object.entries(chunks)) {
    writeFileSync(join(chunksDir, name), bytes);
  }

  writeFileSync(
    join(diagnosticsDir, 'route-bundle-stats.json'),
    JSON.stringify(
      routes.map((route) => ({
        route,
        firstLoadUncompressedJsBytes: 0,
        // Windows-style separators, exactly as Turbopack writes them.
        firstLoadChunkPaths: Object.keys(chunks).map((name) => `.next\\static\\chunks\\${name}`),
      })),
    ),
  );

  if (baseline) {
    writeFileSync(join(dir, '.bundle-baseline.json'), JSON.stringify(baseline));
  }
  return dir;
}

/** Runs the checker in `cwd`; returns { code, json }. */
function run(cwd, args = ['--json']) {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    const stdout = err.stdout ?? '';
    return {
      code: err.status,
      json: stdout.trimStart().startsWith('{') ? JSON.parse(stdout) : null,
      stderr: err.stderr ?? '',
    };
  }
}

/**
 * A ~40 KB incompressible payload: its gzip size tracks its raw size, so the
 * measured KB is predictable and does not depend on how well a fixture compresses
 * (40 KB of repeated characters gzips to ~0 KB and would make the test vacuous).
 */
const PAYLOAD = randomBytes(40 * 1024);
const GZIP_KB = Math.round(gzipSync(PAYLOAD).length / 1024);

describe('check-bundle-size', () => {
  it('measures real per-route gzip instead of reporting zero', () => {
    // Pins the regression: Turbopack hashed chunk names are NOT "webpack*",
    // "_app" or "_pages", so the old prefix heuristic reported 0 KB and passed.
    const dir = makeProject({
      routes: ['/privacy'],
      chunks: { '0a-rekt06v0sv.js': PAYLOAD },
    });

    const { code, json } = run(dir, ['--json']);

    assert.equal(json.status, 'ok');
    assert.equal(json.routes.length, 1);
    assert.equal(json.routes[0].route, '/privacy');
    assert.ok(json.routes[0].gzipKB > 0, 'gzip must be a real measurement, not 0');
    assert.equal(json.routes[0].gzipKB, GZIP_KB);
    assert.equal(code, 0);
  });

  it('adds shared chunks once and attributes them to every route', () => {
    const dir = makeProject({
      routes: ['/a', '/b'],
      chunks: {
        'shared-chunk.js': PAYLOAD,
        'extra-b.js': randomBytes(40 * 1024),
      },
    });

    const { json } = run(dir, ['--json']);

    const a = json.routes.find((r) => r.route === '/a');
    const b = json.routes.find((r) => r.route === '/b');
    // Both fixture routes list both chunks, so both totals are 2 chunks.
    assert.equal(a.gzipKB, 2 * GZIP_KB);
    assert.equal(b.gzipKB, 2 * GZIP_KB);
  });

  it('fails with exit 1 when a route grows past its baseline', () => {
    const dir = makeProject({
      routes: ['/duel'],
      chunks: { '0a-rekt06v0sv.js': PAYLOAD },
      baseline: { routes: { '/duel': GZIP_KB - 10 }, chunks: {} },
    });

    const { code, json } = run(dir, ['--json']);

    assert.equal(code, 1);
    assert.equal(json.status, 'regression');
    assert.equal(json.routes[0].regressed, true);
    assert.equal(json.routes[0].budgetKB, GZIP_KB - 10);
  });

  it('allows a route to sit inside the baseline tolerance', () => {
    const dir = makeProject({
      routes: ['/duel'],
      chunks: { '0a-rekt06v0sv.js': PAYLOAD },
      baseline: { routes: { '/duel': GZIP_KB - 2 }, chunks: {} },
    });

    const { code, json } = run(dir, ['--json']);

    assert.equal(code, 0);
    assert.equal(json.status, 'ok');
  });

  it('holds an unmeasured route to the 300 KB target', () => {
    const big = randomBytes(400 * 1024);
    const dir = makeProject({
      routes: ['/brand-new-page'],
      chunks: { 'big-chunk.js': big },
    });

    const { code, json } = run(dir, ['--json']);

    assert.ok(json.routes[0].gzipKB > json.targetKBPerRoute);
    assert.equal(json.routes[0].budgetKB, json.targetKBPerRoute);
    assert.equal(code, 1);
  });

  it('writes the baseline only when asked', () => {
    const dir = makeProject({
      routes: ['/duel'],
      chunks: { '0a-rekt06v0sv.js': PAYLOAD },
    });

    run(dir, ['--json']);
    assert.throws(
      () => readFileSync(join(dir, '.bundle-baseline.json'), 'utf8'),
      'a plain run must not write the baseline',
    );

    run(dir, ['--update-baseline']);
    const written = JSON.parse(readFileSync(join(dir, '.bundle-baseline.json'), 'utf8'));
    assert.equal(written.routes['/duel'], GZIP_KB);
    assert.equal(written.chunks['0a-rekt06v0sv.js'], GZIP_KB);
  });

  it('exits 2 with a usable message when there is no build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-check-empty-'));
    scratchDirs.push(dir);

    const { code, stderr } = run(dir, ['--json']);
    // --json mode prints the reason as JSON on stdout and exits 2.
    assert.equal(code, 2);
    assert.match(String(stderr ?? '') + JSON.stringify(run(dir, ['--json']).json ?? {}), /build|diagnostics/i);
  });

  it('reports chunks above the per-chunk target', () => {
    const dir = makeProject({
      routes: ['/heavy'],
      chunks: { 'huge-chunk.js': randomBytes(200 * 1024) },
      baseline: { routes: { '/heavy': 500 }, chunks: {} },
    });

    const { code, json } = run(dir, ['--json']);

    assert.equal(code, 0, 'baseline is satisfied, so no regression');
    assert.equal(json.chunksOverTarget.length, 1);
    assert.equal(json.chunksOverTarget[0].name, 'huge-chunk.js');
  });
});
