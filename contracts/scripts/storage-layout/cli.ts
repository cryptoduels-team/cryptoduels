#!/usr/bin/env -S node --import tsx
/**
 * CLI para storage-layout gate.
 *
 * Uso:
 *   pnpm --filter contracts storage:check    # exit 1 si UNSAFE diff o si SAFE diffs sin baseline update
 *   pnpm --filter contracts storage:update   # regenera baseline (interactivo, requiere TTY)
 *
 * Filosofía:
 *   - Toda la lógica de comparación vive en lib.ts (puro, testeado)
 *   - Esta CLI solo hace I/O: leer build-info, leer/escribir baseline,
 *     dispatch a lib.ts, format output
 *   - `--update` requiere confirmación explícita ("¿Es INTENCIONAL? y/N")
 *     en TTY interactivo. En non-TTY (CI, pipe), aborta para evitar deadlock
 *   - `--check` con SAFE diffs sin actualizar baseline trata como UNSAFE
 *     (acumulación silenciosa de drift es peligrosa — fuerza al dev a commitear
 *     baseline tras un cambio antes de mergear)
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  extractLayoutFromBuildInfo,
  compareLayouts,
  type Diff,
  type StorageLayout,
} from './lib.js';
import {
  TRACKED_CONTRACTS,
  BASELINE_DIR,
  loadLatestBuildInfoFor,
  type TrackedContract,
} from './build-info.js';

// ─── Helpers ────────────────────────────────────────────────────────────

function baselinePath(contractName: string): string {
  return join(BASELINE_DIR, `${contractName}.baseline.json`);
}

function loadBaseline(contractName: string): StorageLayout | null {
  const path = baselinePath(contractName);
  if (!existsSync(path)) return null;
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    throw new Error(`Failed to read baseline at ${path}: ${(e as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(
      `Failed to parse baseline JSON at ${path}: ${(e as Error).message}. ` +
        `If this is a merge conflict, resolve it. Otherwise re-run 'storage:update'.`,
    );
  }
  return validateLayoutShape(parsed, path);
}

/**
 * Valida que `parsed` es un `StorageLayout` válido. Sin esto, un baseline
 * corrupto se propaga a `compareLayouts` y produce NaN en los slots.
 */
function validateLayoutShape(parsed: unknown, contextPath: string): StorageLayout {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(`Layout at ${contextPath} is not an object`);
  }
  const obj = parsed as { storage?: unknown; types?: unknown };
  if (!Array.isArray(obj.storage)) {
    throw new Error(`Layout at ${contextPath}: 'storage' is not an array`);
  }
  for (const entry of obj.storage as unknown[]) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      typeof (entry as { label?: unknown }).label !== 'string' ||
      typeof (entry as { slot?: unknown }).slot !== 'string' ||
      typeof (entry as { offset?: unknown }).offset !== 'number' ||
      typeof (entry as { type?: unknown }).type !== 'string'
    ) {
      throw new Error(
        `Layout at ${contextPath}: malformed storage entry: ${JSON.stringify(entry)}`,
      );
    }
  }
  // `types` puede ser null en baselines de contratos stateless (legacy).
  // Normalizamos a {} para satisfacer el tipo `Record<string, unknown>`.
  const types =
    obj.types === null || obj.types === undefined
      ? {}
      : (obj.types as Record<string, unknown>);
  return { storage: obj.storage as StorageLayout['storage'], types };
}

function saveBaseline(contractName: string, layout: StorageLayout): void {
  if (!existsSync(BASELINE_DIR)) mkdirSync(BASELINE_DIR, { recursive: true });
  writeFileSync(
    baselinePath(contractName),
    `${JSON.stringify(layout, null, 2)}\n`,
    'utf8',
  );
}

function formatDiff(d: Diff): string {
  const tag = d.severity === 'UNSAFE' ? '[UNSAFE]' : '[SAFE]';
  switch (d.kind) {
    case 'ADDED':
      return `  ${tag} ADDED       ${d.field} — ${d.reason}`;
    case 'REMOVED':
      return `  ${tag} REMOVED     ${d.field} — ${d.reason}`;
    case 'TYPE_CHANGED':
      return `  ${tag} TYPE        ${d.field}: ${d.from} → ${d.to}`;
    case 'SLOT_MOVED':
      return `  ${tag} SLOT_MOVED  ${d.field}: ${d.from} → ${d.to}`;
    case 'GAP_RESIZED':
      return `  ${tag} GAP_RESIZED ${d.from} → ${d.to}`;
  }
}

async function confirm(question: string): Promise<boolean> {
  // En non-TTY (CI, pipe) abortamos en lugar de colgar el proceso esperando
  // input que nunca llegará. Better fail-fast que deadlock silencioso.
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      'Non-interactive stdin/stdout — storage:update requires a TTY. Run manually in a terminal.',
    );
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`${question} (y/N): `)).trim().toLowerCase();
    return answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }
}

// ─── Commands ───────────────────────────────────────────────────────────

function checkContract(contract: TrackedContract): {
  status: 'matches' | 'safe-pending-update' | 'unsafe' | 'missing-baseline';
  diffs: Diff[];
} {
  const buildInfo = loadLatestBuildInfoFor(contract, { assertNotStale: true });
  const current = extractLayoutFromBuildInfo(
    buildInfo,
    contract.sourceFile,
    contract.contractName,
  );
  const baseline = loadBaseline(contract.contractName);
  if (!baseline) return { status: 'missing-baseline', diffs: [] };

  const result = compareLayouts(baseline, current);
  if (result.diffs.length === 0) return { status: 'matches', diffs: [] };
  if (!result.safe) return { status: 'unsafe', diffs: result.diffs };
  return { status: 'safe-pending-update', diffs: result.diffs };
}

async function check(): Promise<number> {
  let unsafeCount = 0;
  let missingBaselineCount = 0;
  let pendingUpdateCount = 0;

  for (const contract of TRACKED_CONTRACTS) {
    const { status, diffs } = checkContract(contract);
    const name = contract.contractName;

    if (status === 'matches') {
      console.log(`✓ ${name}: storage layout matches baseline`);
      continue;
    }

    if (status === 'missing-baseline') {
      console.error(
        `❌ ${name}: no baseline found at ${baselinePath(name)}\n` +
          `   Run 'pnpm --filter contracts storage:update' to create it.`,
      );
      missingBaselineCount++;
      continue;
    }

    if (status === 'safe-pending-update') {
      console.error(
        `⚠ ${name}: SAFE diffs detected but baseline NOT updated. ` +
          `Run 'storage:update' and commit the new baseline before merging.`,
      );
      for (const d of diffs) console.error(formatDiff(d));
      pendingUpdateCount++;
      continue;
    }

    console.error(`❌ ${name}: UNSAFE storage layout changes:`);
    for (const d of diffs) console.error(formatDiff(d));
    console.error(`   These changes BREAK upgrade compatibility. Revert or restructure.`);
    unsafeCount++;
  }

  if (missingBaselineCount > 0) return 2;
  if (unsafeCount > 0 || pendingUpdateCount > 0) return 1;
  return 0;
}

async function update(): Promise<number> {
  for (const contract of TRACKED_CONTRACTS) {
    const buildInfo = loadLatestBuildInfoFor(contract, { assertNotStale: true });
    const current = extractLayoutFromBuildInfo(
      buildInfo,
      contract.sourceFile,
      contract.contractName,
    );
    const baseline = loadBaseline(contract.contractName);
    const name = contract.contractName;

    if (!baseline) {
      console.log(`📝 ${name}: creating new baseline`);
      saveBaseline(name, current);
      continue;
    }

    const result = compareLayouts(baseline, current);
    if (result.diffs.length === 0) {
      console.log(`✓ ${name}: no changes`);
      continue;
    }

    const unsafeCount = result.diffs.filter((d) => d.severity === 'UNSAFE').length;
    console.log(`🔍 ${name}: ${result.diffs.length} change(s) (${unsafeCount} UNSAFE):`);
    for (const d of result.diffs) console.log(formatDiff(d));

    const prompt = unsafeCount > 0
      ? `⚠ ${unsafeCount} UNSAFE change(s) will be baselined as the new starting point. ` +
        `This LEGITIMIZES these changes for future upgrades — only confirm if the change is correct on-chain. Confirm?`
      : `Are these changes INTENTIONAL upgrades you want to baseline?`;

    const confirmed = await confirm(prompt);
    if (confirmed) {
      saveBaseline(name, current);
      console.log(`✓ ${name}: baseline updated`);
    } else {
      console.log(`✗ ${name}: skipped (baseline unchanged)`);
    }
  }
  return 0;
}

// ─── Entry ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const arg = process.argv[2];

  if (arg === '--check') {
    process.exit(await check());
  } else if (arg === '--update') {
    process.exit(await update());
  } else {
    console.error('Usage: storage-layout-cli (--check | --update)');
    process.exit(2);
  }
}

main().catch((err) => {
  console.error('Fatal:', err instanceof Error ? err.message : err);
  process.exit(2);
});
