/**
 * Helpers para localizar y validar build-info de Hardhat 3.
 *
 * Source-of-truth única de:
 *   - `TRACKED_CONTRACTS` (compartido entre `cli.ts` y `storage-layout.sentinel.test.ts`)
 *   - `loadLatestBuildInfoFor` con orden por mtime DESC + check de staleness
 *
 * Hardhat 3 prefija paths con `project/` (cambio respecto a Hardhat 2).
 * Source-of-truth: keys de `output.contracts` en `artifacts/build-info/*.output.json`.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const CONTRACTS_ROOT = join(HERE, '..', '..');
export const BUILD_INFO_DIR = join(CONTRACTS_ROOT, 'artifacts', 'build-info');
export const BASELINE_DIR = join(CONTRACTS_ROOT, 'storage-layouts');

/**
 * Contratos bajo gate. Si un contrato es proxy upgradeable que custodia
 * fondos o estado crítico, pertenece aquí.
 *
 * `solSourcePath`: ruta relativa a `CONTRACTS_ROOT` del archivo `.sol` real
 * en disco (para staleness check). `sourceFile` es la key bajo
 * `output.contracts` del build-info de Hardhat 3.
 */
export const TRACKED_CONTRACTS = [
  {
    sourceFile: 'project/contracts/CryptoDuelsVault.sol',
    contractName: 'CryptoDuelsVault',
    solSourcePath: 'contracts/CryptoDuelsVault.sol',
  },
  {
    sourceFile: 'project/contracts/GameResolver.sol',
    contractName: 'GameResolver',
    solSourcePath: 'contracts/GameResolver.sol',
  },
] as const satisfies ReadonlyArray<{
  sourceFile: string;
  contractName: string;
  solSourcePath: string;
}>;

export type TrackedContract = (typeof TRACKED_CONTRACTS)[number];

/**
 * Wrapper de `JSON.parse` con error contextualizado. Sin él, un baseline
 * corrupto o un build-info malformado tira un `SyntaxError` opaco que cuesta
 * 5-15 minutos depurar.
 */
function readJson<T>(path: string, label: string): T {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    throw new Error(
      `Failed to read ${label} at ${path}: ${(e as Error).message}`,
    );
  }
  try {
    return JSON.parse(raw) as T;
  } catch (e) {
    throw new Error(
      `Failed to parse ${label} as JSON at ${path}: ${(e as Error).message}`,
    );
  }
}

/**
 * Carga el build-info MÁS RECIENTE (orden por `mtimeMs` DESC) que contenga
 * `contractName` bajo `sourceFile`. Lanza error si:
 *   - El directorio no existe
 *   - Ningún build-info contiene el contrato
 *   - `assertNotStale` activa Y el build-info más reciente es ANTERIOR al
 *     mtime del `.sol` real (= dev modificó .sol pero no recompiló)
 *
 * El staleness check es la diferencia entre "el gate ve el layout actual"
 * vs "el gate ve un layout antiguo y deja pasar un upgrade incompatible".
 * Sin él, el sentinel test puede pasar mientras el .sol está modificado.
 */
export function loadLatestBuildInfoFor(
  contract: TrackedContract,
  opts: { assertNotStale?: boolean } = {},
): unknown {
  if (!existsSync(BUILD_INFO_DIR)) {
    throw new Error(
      `Build-info directory not found at ${BUILD_INFO_DIR}. Run 'pnpm --filter contracts compile' first.`,
    );
  }

  // Ordenar por mtime DESC para garantizar que iteramos del más reciente
  // al más viejo. `readdirSync` en Windows es alfabético; en POSIX no es
  // determinista. Ninguno está correlacionado con timestamp.
  const candidates = readdirSync(BUILD_INFO_DIR)
    .filter((f) => f.endsWith('.output.json'))
    .map((f) => {
      const path = join(BUILD_INFO_DIR, f);
      return { path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const { path, mtimeMs: buildInfoMtime } of candidates) {
    const json = readJson<{
      output?: { contracts?: Record<string, Record<string, unknown>> };
    }>(path, 'build-info');

    const contractEntry = json.output?.contracts?.[contract.sourceFile]?.[contract.contractName];
    if (!contractEntry) continue;

    if (opts.assertNotStale) {
      const solPath = join(CONTRACTS_ROOT, contract.solSourcePath);
      if (!existsSync(solPath)) {
        throw new Error(
          `Tracked contract source not found at ${solPath} — check TRACKED_CONTRACTS solSourcePath`,
        );
      }
      const solMtime = statSync(solPath).mtimeMs;
      if (buildInfoMtime < solMtime) {
        throw new Error(
          `Stale build-info for ${contract.contractName}: ${contract.solSourcePath} ` +
            `was modified after the latest build-info. Run 'pnpm --filter contracts compile' before checking layout.`,
        );
      }
    }

    return json;
  }

  throw new Error(
    `No build-info found containing ${contract.contractName} at ${contract.sourceFile}. Compile first.`,
  );
}
