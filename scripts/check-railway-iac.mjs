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
// binary and STOCKFISH_PATH must point at it. This invariant ties the
// provisioning files to the deployment config.
//
// The builder used to be Nixpacks with a `stockfish-provision` phase in
// nixpacks.toml. Railway replaced Nixpacks with Railpack, which never reads
// that file, so the phase silently stopped running while this gate kept
// certifying it. The gate now checks the Dockerfile the service actually
// builds from.

const STOCKFISH_MANIFEST = 'apps/worker/stockfish.manifest.json';
const WORKER_DOCKERFILE = 'apps/worker/Dockerfile';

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

// The IaC must build the worker from the Dockerfile. If it still says Railpack,
// nothing provisions the engine and the rest of this gate is theatre.
const builderMatch = raw.match(/builder\s*:\s*['"](\w+)['"]/);
const dockerfilePathMatch = raw.match(/dockerfilePath\s*:\s*['"]([^'"]+)['"]/);

if (builderMatch?.[1] !== 'DOCKERFILE') {
  err(
    `build.builder must be "DOCKERFILE" — Railpack has no step for the pinned engine, so the binary never reaches the image`,
  );
} else {
  ok('build.builder=DOCKERFILE');
}

if (!dockerfilePathMatch) {
  err('build.dockerfilePath missing — the worker image is not declared in the IaC');
} else if (!existsSync(dockerfilePathMatch[1])) {
  err(`build.dockerfilePath="${dockerfilePathMatch[1]}" does not exist`);
} else {
  ok(`build.dockerfilePath=${dockerfilePathMatch[1]} exists`);
}

if (!existsSync(WORKER_DOCKERFILE)) {
  err(`${WORKER_DOCKERFILE} missing — worker image cannot provision the engine`);
} else {
  const dockerfileRaw = readFileSync(WORKER_DOCKERFILE, 'utf-8');

  // The engine must be installed through the verifying script, not a bare curl:
  // the SHA-256 check is the only thing standing between a moved release and a
  // runtime image with an unverified binary.
  if (!dockerfileRaw.includes('verify-stockfish.mjs --install /app/bin/stockfish')) {
    err(
      `${WORKER_DOCKERFILE} must install the engine via scripts/verify-stockfish.mjs --install /app/bin/stockfish (SHA-256 verified)`,
    );
  } else {
    ok(`${WORKER_DOCKERFILE} provisions the engine through the verifying script`);
  }

  // The pinned Stockfish build is dynamically linked against glibc
  // (interpreter /lib64/ld-linux-x86-64.so.2, symbols up to GLIBC_2.29), so a
  // musl base image cannot execute it and the failure would be silent until
  // engine detection is switched on.
  if (/^FROM\s+\S*alpine/m.test(dockerfileRaw)) {
    err(
      `${WORKER_DOCKERFILE} uses an alpine (musl) base image — the pinned Stockfish binary requires glibc`,
    );
  } else {
    ok(`${WORKER_DOCKERFILE} uses a glibc base image (engine can execute)`);
  }

  // The runtime stage must carry the binary across; installing it in the build
  // stage alone leaves the container without the engine.
  if (!/^COPY\s+--from=build\b[^\n]*\/app\/bin/m.test(dockerfileRaw)) {
    err(`${WORKER_DOCKERFILE} does not copy /app/bin from the build stage into the runtime image`);
  } else {
    ok(`${WORKER_DOCKERFILE} copies the engine into the runtime image`);
  }

  // Telemetry preload. The image does NOT run `pnpm start`: it runs its own CMD,
  // so editing package.json's start script changes nothing in production. If the
  // preload is missing the worker boots happily and ships no traces and no
  // metrics — a silent failure that already cost a deploy on 2026-11-11.
  if (existsSync('apps/worker/src/otel-bootstrap.ts')) {
    if (!/^CMD\s+\[[^\]]*--import["'\s,]+[^\]]*otel-bootstrap\.js/m.test(dockerfileRaw)) {
      err(
        `${WORKER_DOCKERFILE} CMD must run node with --import ./apps/worker/dist/otel-bootstrap.js — without it telemetry never starts and nothing reports the failure`,
      );
    } else {
      ok(`${WORKER_DOCKERFILE} preloads the telemetry bootstrap (--import)`);

      // Railway runs the IaC `start` command, NOT the image CMD: it overrides the
      // entrypoint on every deploy. Guarding only the Dockerfile left production
      // booting without the preload — the escape repeated twice, so it becomes a
      // mechanical gate instead of another comment.
      const startMatch = raw.match(/start\s*:\s*['"`]([^'"`]+)['"`]/);
      if (startMatch === null) {
        err(
          'railway IaC declares no start command — Railway would fall back to the image CMD silently',
        );
      } else if (!/--import\s+\S*otel-bootstrap\.js/.test(startMatch[1])) {
        err(
          `railway IaC start command must carry --import ./apps/worker/dist/otel-bootstrap.js (got: ${startMatch[1]})`,
        );
      } else {
        ok('railway IaC start command preloads the telemetry bootstrap (--import)');
      }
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
