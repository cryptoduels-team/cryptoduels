import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { BASELINE_DIR, loadLatestBuildInfoFor, TRACKED_CONTRACTS, } from '../../scripts/storage-layout/build-info.js';
import { compareLayouts, extractLayoutFromBuildInfo, validateLayoutShape, } from '../../scripts/storage-layout/lib.js';
/**
 * Sentinel E2E: valida en cada `pnpm test` que el storage layout actual
 * coincide con el baseline committed. Defense-in-depth para `pnpm storage:check` —
 * atrapa drift incluso cuando el dev olvida correr el gate manualmente.
 *
 * `assertNotStale: true` fuerza que el build-info más reciente sea posterior
 * al `.sol` real. Sin esto, el sentinel podía pasar contra un build-info
 * antiguo mientras el `.sol` ya estaba modificado — silent failure crítico.
 *
 * Si este test falla:
 *   1. ¿El cambio del .sol es INTENCIONAL? → `pnpm storage:update` y commit
 *      del baseline actualizado junto al .sol change.
 *   2. ¿Cambio NO intencional? → revierte el cambio al .sol (estás rompiendo
 *      compatibilidad de upgrade).
 *   3. ¿Mensaje "Stale build-info"? → corre `pnpm --filter contracts compile`
 *      antes del test.
 *
 * Cubre `INV-StorageLayoutStability` — invariante implícito que sostiene la
 * propiedad principal del vault: los slots de storage no se reinterpretan
 * entre upgrades, por lo que las balances/duels/inDuel mappings persisten.
 */
describe('INV-StorageLayoutStability (sentinel): baseline ↔ compiled storage layout', () => {
    for (const contract of TRACKED_CONTRACTS) {
        const { sourceFile, contractName } = contract;
        it(`${contractName}: layout actual coincide con storage-layouts/${contractName}.baseline.json`, () => {
            const baselinePath = join(BASELINE_DIR, `${contractName}.baseline.json`);
            assert.ok(existsSync(baselinePath), `Missing baseline: ${baselinePath}. Run 'pnpm storage:update' to create.`);
            const baseline = validateLayoutShape(JSON.parse(readFileSync(baselinePath, 'utf8')), baselinePath);
            const buildInfo = loadLatestBuildInfoFor(contract, { assertNotStale: true });
            const current = extractLayoutFromBuildInfo(buildInfo, sourceFile, contractName);
            const result = compareLayouts(baseline, current);
            assert.equal(result.safe, true, `Storage layout drift detected for ${contractName}.\n` +
                `Diffs:\n${result.diffs.map((d) => `  - ${JSON.stringify(d)}`).join('\n')}\n` +
                `If INTENTIONAL: run 'pnpm --filter contracts storage:update' and commit baseline.\n` +
                `If NOT INTENTIONAL: revert your .sol change — it breaks upgrade compatibility.`);
        });
    }
});
//# sourceMappingURL=storage-layout.sentinel.test.js.map