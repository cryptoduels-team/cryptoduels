#!/usr/bin/env -S node --import tsx
/**
 * CLI para storage-layout gate.
 *
 * Uso:
 *   pnpm --filter contracts storage:check    # exit 1 si UNSAFE diff
 *   pnpm --filter contracts storage:update   # regenera baseline (interactivo)
 *
 * Filosofía:
 *   - Toda la lógica de comparación vive en lib.ts (puro, testeado)
 *   - Esta CLI solo hace I/O: leer build-info, leer/escribir baseline,
 *     dispatch a lib.ts, format output.
 *   - `--update` requiere confirmación explícita ("¿Es INTENCIONAL? y/N")
 *     para evitar que el gate se convierta en teatro.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import {
  extractLayoutFromBuildInfo,
  compareLayouts,
  type Diff,
  type StorageLayout,
} from './lib.ts';

// ─── Config ─────────────────────────────────────────────────────────────

const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRACTS_ROOT = join(HERE, '..', '..');
const BUILD_INFO_DIR = join(CONTRACTS_ROOT, 'artifacts', 'build-info');
const BASELINE_DIR = join(CONTRACTS_ROOT, 'storage-layouts');

/**
 * Contratos bajo gate. Source-of-truth: si un contrato es proxy upgradeable
 * que custodia fondos o estado crítico, pertenece aquí.
 */
// Hardhat 3 prefija paths con `project/` (cambio respecto a Hardhat 2).
// Source-of-truth: keys de `output.contracts` en `artifacts/build-info/*.output.json`.
const TRACKED_CONTRACTS = [
  {
    sourceFile: 'project/contracts/CryptoDuelsVault.sol',
    contractName: 'CryptoDuelsVault',
  },
  {
    sourceFile: 'project/contracts/GameResolver.sol',
    contractName: 'GameResolver',
  },
] as const;

// ─── Helpers ────────────────────────────────────────────────────────────

/**
 * Lee TODOS los build-info `*.output.json` de la carpeta y devuelve el más
 * reciente que contenga el contrato pedido. Hardhat puede generar varios
 * build-info si compila en chunks distintos.
 */
function loadBuildInfoFor(sourceFile: string, contractName: string): unknown {
  if (!existsSync(BUILD_INFO_DIR)) {
    throw new Error(
      `Build-info directory not found at ${BUILD_INFO_DIR}. Run 'pnpm --filter contracts compile' first.`,
    );
  }

  const candidates = readdirSync(BUILD_INFO_DIR)
    .filter((f) => f.endsWith('.output.json'))
    .map((f) => join(BUILD_INFO_DIR, f));

  for (const path of candidates) {
    const json = JSON.parse(readFileSync(path, 'utf8')) as {
      output?: { contracts?: Record<string, Record<string, unknown>> };
    };
    const fileContracts = json.output?.contracts?.[sourceFile];
    if (fileContracts && fileContracts[contractName]) {
      return json;
    }
  }

  throw new Error(
    `No build-info found containing ${contractName} at ${sourceFile}. Compile first.`,
  );
}

function baselinePath(contractName: string): string {
  return join(BASELINE_DIR, `${contractName}.baseline.json`);
}

function loadBaseline(contractName: string): StorageLayout | null {
  const path = baselinePath(contractName);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as StorageLayout;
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
      return `  ${tag} SLOT_MOVED  ${d.field}: slot ${d.from} → ${d.to}`;
    case 'GAP_RESIZED':
      return `  ${tag} GAP_RESIZED ${d.from} → ${d.to}`;
  }
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`${question} (y/N): `)).trim().toLowerCase();
    return answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }
}

// ─── Commands ───────────────────────────────────────────────────────────

async function check(): Promise<number> {
  let unsafeCount = 0;
  let missingBaselineCount = 0;

  for (const { sourceFile, contractName } of TRACKED_CONTRACTS) {
    const buildInfo = loadBuildInfoFor(sourceFile, contractName);
    const current = extractLayoutFromBuildInfo(buildInfo, sourceFile, contractName);
    const baseline = loadBaseline(contractName);

    if (!baseline) {
      console.error(
        `❌ ${contractName}: no baseline found at ${baselinePath(contractName)}`,
      );
      console.error(`   Run 'pnpm --filter contracts storage:update' to create it.`);
      missingBaselineCount++;
      continue;
    }

    const result = compareLayouts(baseline, current);

    if (result.safe && result.diffs.length === 0) {
      console.log(`✓ ${contractName}: storage layout matches baseline`);
      continue;
    }

    if (result.safe) {
      console.log(`✓ ${contractName}: SAFE diffs detected (appendable):`);
      for (const d of result.diffs) console.log(formatDiff(d));
      console.log(
        `   → Run 'storage:update' if these changes are INTENTIONAL upgrades.`,
      );
      continue;
    }

    console.error(`❌ ${contractName}: UNSAFE storage layout changes:`);
    for (const d of result.diffs) console.error(formatDiff(d));
    console.error(
      `   These changes BREAK upgrade compatibility. Revert or restructure.`,
    );
    unsafeCount++;
  }

  if (missingBaselineCount > 0) return 2;
  if (unsafeCount > 0) return 1;
  return 0;
}

async function update(): Promise<number> {
  for (const { sourceFile, contractName } of TRACKED_CONTRACTS) {
    const buildInfo = loadBuildInfoFor(sourceFile, contractName);
    const current = extractLayoutFromBuildInfo(buildInfo, sourceFile, contractName);
    const baseline = loadBaseline(contractName);

    if (!baseline) {
      console.log(`📝 ${contractName}: creating new baseline`);
      saveBaseline(contractName, current);
      continue;
    }

    const result = compareLayouts(baseline, current);

    if (result.diffs.length === 0) {
      console.log(`✓ ${contractName}: no changes`);
      continue;
    }

    console.log(`🔍 ${contractName}: changes detected:`);
    for (const d of result.diffs) console.log(formatDiff(d));

    const confirmed = await confirm(
      `Are these changes INTENTIONAL upgrades you want to baseline?`,
    );
    if (confirmed) {
      saveBaseline(contractName, current);
      console.log(`✓ ${contractName}: baseline updated`);
    } else {
      console.log(`✗ ${contractName}: skipped (baseline unchanged)`);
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
