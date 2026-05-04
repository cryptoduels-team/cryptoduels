import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractLayoutFromBuildInfo,
  compareLayouts,
  type StorageLayout,
} from '../../scripts/storage-layout/lib.js';

/**
 * Sentinel E2E: valida en cada `pnpm test` que el storage layout actual
 * coincide con el baseline committed. Defense-in-depth para `pnpm storage:check` —
 * atrapa drift incluso cuando el dev olvida correr el gate manualmente.
 *
 * Si este test falla:
 *   1. ¿El cambio del .sol es INTENCIONAL? → `pnpm storage:update` y commit
 *      del baseline actualizado junto al .sol change.
 *   2. ¿Cambio NO intencional? → revierte el cambio al .sol (estás rompiendo
 *      compatibilidad de upgrade).
 *
 * Cubre `INV-StorageLayoutStability` — invariante implícito que sostiene la
 * propiedad principal del vault: los slots de storage no se reinterpretan
 * entre upgrades, por lo que las balances/duels/inDuel mappings persisten.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRACTS_ROOT = join(HERE, '..', '..');
const BUILD_INFO_DIR = join(CONTRACTS_ROOT, 'artifacts', 'build-info');
const BASELINE_DIR = join(CONTRACTS_ROOT, 'storage-layouts');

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

function loadLatestBuildInfoFor(sourceFile: string, contractName: string): unknown {
  const candidates = readdirSync(BUILD_INFO_DIR)
    .filter((f) => f.endsWith('.output.json'))
    .map((f) => join(BUILD_INFO_DIR, f));

  for (const path of candidates) {
    const json = JSON.parse(readFileSync(path, 'utf8')) as {
      output?: { contracts?: Record<string, Record<string, unknown>> };
    };
    if (json.output?.contracts?.[sourceFile]?.[contractName]) return json;
  }
  throw new Error(`No build-info found for ${contractName} — compile first.`);
}

describe('INV-StorageLayoutStability (sentinel): baseline ↔ compiled storage layout', () => {
  for (const { sourceFile, contractName } of TRACKED_CONTRACTS) {
    it(`${contractName}: layout actual coincide con storage-layouts/${contractName}.baseline.json`, () => {
      const baselinePath = join(BASELINE_DIR, `${contractName}.baseline.json`);
      assert.ok(
        existsSync(baselinePath),
        `Missing baseline: ${baselinePath}. Run 'pnpm storage:update' to create.`,
      );

      const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as StorageLayout;
      const buildInfo = loadLatestBuildInfoFor(sourceFile, contractName);
      const current = extractLayoutFromBuildInfo(buildInfo, sourceFile, contractName);

      const result = compareLayouts(baseline, current);

      assert.equal(
        result.safe,
        true,
        `Storage layout drift detected for ${contractName}.\n` +
          `Diffs:\n${result.diffs.map((d) => `  - ${JSON.stringify(d)}`).join('\n')}\n` +
          `If INTENTIONAL: run 'pnpm --filter contracts storage:update' and commit baseline.\n` +
          `If NOT INTENTIONAL: revert your .sol change — it breaks upgrade compatibility.`,
      );
    });
  }
});
