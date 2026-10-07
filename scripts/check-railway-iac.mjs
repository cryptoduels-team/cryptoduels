#!/usr/bin/env node
// check-railway-iac.mjs — Lightweight drift guard for .railway/railway.ts
//
// Parses the Railway IaC file using targeted regex (no ts-node deps) and
// asserts invariants that keep production deploys safe.
//
// Invariants checked:
//   1. drainingSeconds >= 20
//   2. restartPolicyType === "ALWAYS"
//   3. healthcheckPath points at an existing route in apps/worker source
//   4. watchPatterns covers apps/worker
//   5. Engine detection build gate: stockfish manifest exists and
//      nixpacks.toml has the stockfish-provision phase
//
// Source: Railway Config-as-Code reference
// https://docs.railway.com/config-as-code/reference
// (Config as Code DEPRECATED in favour of Infrastructure as Code; legacy
//  railway.json files supported until 2026-12-01. This repo uses .railway/railway.ts.)

import { existsSync, readFileSync } from 'node:fs';

const ERRORS = [];

// ── Helpers ──────────────────────────────────────────────────────────

function ok(msg) {
  console.log(`✔ ${msg}`);
}

function err(msg) {
  ERRORS.push(msg);
  console.error(`✘ ${msg}`);
}

// ── Load the IaC file ────────────────────────────────────────────────

const IAC_PATH = process.env.RAILWAY_IAC_PATH || '.railway/railway.ts';

if (!existsSync(IAC_PATH)) {
  console.error(`FATAL: ${IAC_PATH} not found`);
  process.exit(1);
}

const raw = readFileSync(IAC_PATH, 'utf-8');

// ── 1. drainingSeconds >= 20 ─────────────────────────────────────────

const drainingMatch = raw.match(/drainingSeconds\s*:\s*(\d+)/);

if (!drainingMatch) {
  err('drainingSeconds: field missing in .railway/railway.ts');
} else {
  const val = parseInt(drainingMatch[1], 10);
  if (val < 20) {
    err(
      `drainingSeconds=${val} is below the 20-second minimum (WS graceful shutdown + nonce flush)`,
    );
  } else {
    ok(`drainingSeconds=${val} >= 20`);
  }
}

// ── 2. restartPolicyType === "ALWAYS" ────────────────────────────────

const restartMatch = raw.match(/restartPolicyType\s*:\s*"(\w+)"/);

if (!restartMatch) {
  err('restartPolicyType: field missing in .railway/railway.ts');
} else if (restartMatch[1] !== 'ALWAYS') {
  err(
    `restartPolicyType="${restartMatch[1]}" — expected "ALWAYS" (worker is a persistent WebSocket service)`,
  );
} else {
  ok(`restartPolicyType=ALWAYS`);
}

// ── 3. healthcheckPath resolves to an existing route ─────────────────

const healthMatch = raw.match(/healthcheck\s*:\s*"([^"]+)"/);

if (!healthMatch) {
  err(
    'healthcheck: field missing — the worker needs an HTTP health endpoint for Railway to verify readiness',
  );
} else {
  const healthPath = healthMatch[1];
  // The route is registered in apps/worker/src/health/server.ts via
  // createServer callback handling req.url === '/healthz'
  const healthSource = 'apps/worker/src/health/server.ts';
  if (!existsSync(healthSource)) {
    err(`healthcheckPath="${healthPath}" but ${healthSource} does not exist`);
  } else {
    const healthSrc = readFileSync(healthSource, 'utf-8');
    // Check that the health path is handled in the request handler
    const routePattern = new RegExp(
      String.raw`case\s+['"]${healthPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`,
    );
    if (!routePattern.test(healthSrc)) {
      // Also check for dynamic routing that handles this path
      const dynamicPattern = new RegExp(healthPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (!dynamicPattern.test(healthSrc)) {
        err(`healthcheckPath="${healthPath}" not handled in ${healthSource}`);
      } else {
        ok(`healthcheckPath="${healthPath}" → route exists in ${healthSource}`);
      }
    } else {
      ok(`healthcheckPath="${healthPath}" → route exists in ${healthSource}`);
    }
  }
}

// ── 4. watchPatterns covers apps/worker ──────────────────────────────

const watchPatternsMatch = raw.match(/watchPatterns\s*:\s*\[([^\]]+)\]/);

if (!watchPatternsMatch) {
  err('watchPatterns: field missing — frontend-only changes will trigger worker rebuilds');
} else {
  const patternsStr = watchPatternsMatch[1];
  // Check if any pattern covers apps/worker
  const hasWorkerPattern =
    /['"]apps\/worker\/|apps\/worker\/\*\*|\.\/apps\/worker|packages\/shared/.test(patternsStr);
  if (!hasWorkerPattern) {
    err(`watchPatterns does not cover apps/worker: [${patternsStr.trim()}]`);
  } else {
    ok(`watchPatterns covers apps/worker`);
  }
}

// ── 5. Engine detection build gate: stockfish artifact provisioned ─────

// When engine detection is enabled, the build must provision the pinned
// binary and STOCKFISH_PATH must point at it.  This invariant ties the
// provisioning files to the deployment config.

const STOCKFISH_MANIFEST = 'apps/worker/stockfish.manifest.json';
const STOCKFISH_NIXPACKS = 'nixpacks.toml';

if (!existsSync(STOCKFISH_MANIFEST)) {
  err(
    `${STOCKFISH_MANIFEST} missing — stockfish manifest required for engine detection build gate`,
  );
} else {
  const manifestRaw = readFileSync(STOCKFISH_MANIFEST, 'utf-8');
  let manifest;
  try {
    manifest = JSON.parse(manifestRaw);
  } catch {
    err(`${STOCKFISH_MANIFEST} is not valid JSON`);
    manifest = null;
  }

  if (manifest) {
    for (const field of ['version', 'tag', 'downloadUrl', 'sha256', 'assetName']) {
      if (!manifest[field]) {
        err(`${STOCKFISH_MANIFEST} missing required field: ${field}`);
      }
    }
    ok(`${STOCKFISH_MANIFEST} present and complete (version ${manifest.version})`);
  }
}

if (!existsSync(STOCKFISH_NIXPACKS)) {
  err(
    `${STOCKFISH_NIXPACKS} missing — nixpacks build phase required to provision stockfish binary`,
  );
} else {
  const nixpacksRaw = readFileSync(STOCKFISH_NIXPACKS, 'utf-8');
  if (!nixpacksRaw.includes('stockfish-provision')) {
    err(
      `${STOCKFISH_NIXPACKS} does not define a stockfish-provision phase — engine detection build gate is incomplete`,
    );
  } else {
    ok(`${STOCKFISH_NIXPACKS} defines stockfish-provision phase`);

    // Nixpacks copies only the application directory into the runtime image,
    // so an engine installed anywhere else (for example /usr/local/bin) never
    // reaches the container and detection would silently stay unusable.
    if (!/--install\s+\/app\//.test(nixpacksRaw)) {
      err(
        `${STOCKFISH_NIXPACKS} must install the engine under /app — a path outside the app directory does not survive into the runtime image`,
      );
    } else {
      ok(`${STOCKFISH_NIXPACKS} installs the engine under /app (reaches the runtime image)`);
    }
  }
}

// ── Unknown/supported fields note ────────────────────────────────────

// Railway IaC supports the following fields per the official reference:
// https://docs.railway.com/config-as-code/reference
// - build.buildCommand ✅ already present
// - build.watchPatterns ✅ checked above
// - deploy.drainingSeconds ✅ checked above
// - deploy.restartPolicyType ✅ checked above
// - healthcheck ✅ checked above
// - healthcheckTimeout ✅ already present (60s)
// - start ✅ already present
//
// Railway IaC does NOT support:
// - multiRegionConfig in defineRailway() shape (not yet documented in IaC reference)
//   — only available via dashboard/CLI per-region deploy strategy
//   Reference: https://docs.railway.com/config-as-code/reference
// - sleepApplication — explicitly not desired (persistent WebSocket worker)
// - numReplicas — worker is single-replica; multi-region via blue-green

// ── Exit ─────────────────────────────────────────────────────────────

if (ERRORS.length > 0) {
  console.error(`\n${ERRORS.length} invariant(s) failed.`);
  process.exit(1);
}

ok('All Railway IaC invariants passed.');
process.exit(0);
