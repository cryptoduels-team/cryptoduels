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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { BASELINE_DIR, loadLatestBuildInfoFor, TRACKED_CONTRACTS, } from './build-info.js';
import { canonicalizeType, compareLayouts, extractLayoutFromBuildInfo, validateLayoutShape, } from './lib.js';
// ─── Helpers ────────────────────────────────────────────────────────────
function baselinePath(contractName) {
    return join(BASELINE_DIR, `${contractName}.baseline.json`);
}
/**
 * Carga el layout actual desde el build-info más reciente, asegurando que
 * el `.sol` no fue modificado después del último compile (assertNotStale).
 */
function loadCurrentLayout(contract) {
    const buildInfo = loadLatestBuildInfoFor(contract, { assertNotStale: true });
    return extractLayoutFromBuildInfo(buildInfo, contract.sourceFile, contract.contractName);
}
function loadBaseline(contractName) {
    const path = baselinePath(contractName);
    if (!existsSync(path))
        return null;
    let raw;
    try {
        raw = readFileSync(path, 'utf8');
    }
    catch (e) {
        throw new Error(`Failed to read baseline at ${path}: ${e.message}`);
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch (e) {
        throw new Error(`Failed to parse baseline JSON at ${path}: ${e.message}. ` +
            `If this is a merge conflict, resolve it. Otherwise re-run 'storage:update'.`);
    }
    return validateLayoutShape(parsed, path);
}
function saveBaseline(contractName, layout) {
    if (!existsSync(BASELINE_DIR))
        mkdirSync(BASELINE_DIR, { recursive: true });
    // Canonicalize the persisted `type` strings so that baselines do not carry
    // solc-assigned AST node IDs across compiles. `compareLayouts` already
    // canonicalizes at compare time (retrocompatible with pre-existing
    // baselines), but persisting canonical forms lets old baselines drift back
    // to clean shape the next time `storage:update` runs — no forced migration
    // and no in-flight PR breaks. Closes tech-debt engram #2214.
    const canonicalLayout = {
        ...layout,
        storage: layout.storage.map((entry) => ({
            ...entry,
            type: canonicalizeType(entry.type),
        })),
    };
    writeFileSync(baselinePath(contractName), `${JSON.stringify(canonicalLayout, null, 2)}\n`, 'utf8');
}
function formatDiff(d) {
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
async function confirm(question) {
    // En non-TTY (CI, pipe) abortamos en lugar de colgar el proceso esperando
    // input que nunca llegará. Better fail-fast que deadlock silencioso.
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        console.error('Non-interactive stdin/stdout — storage:update requires a TTY. Run manually in a terminal.');
        return false;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
        const answer = (await rl.question(`${question} (y/N): `)).trim().toLowerCase();
        return answer === 'y' || answer === 'yes';
    }
    finally {
        rl.close();
    }
}
// ─── Commands ───────────────────────────────────────────────────────────
function checkContract(contract) {
    const current = loadCurrentLayout(contract);
    const baseline = loadBaseline(contract.contractName);
    if (!baseline)
        return { status: 'missing-baseline', diffs: [] };
    const result = compareLayouts(baseline, current);
    if (result.diffs.length === 0)
        return { status: 'matches', diffs: [] };
    if (!result.safe)
        return { status: 'unsafe', diffs: result.diffs };
    return { status: 'safe-pending-update', diffs: result.diffs };
}
async function check() {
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
            console.error(`❌ ${name}: no baseline found at ${baselinePath(name)}\n` +
                `   Run 'pnpm --filter contracts storage:update' to create it.`);
            missingBaselineCount++;
            continue;
        }
        if (status === 'safe-pending-update') {
            console.error(`⚠ ${name}: SAFE diffs detected but baseline NOT updated. ` +
                `Run 'storage:update' and commit the new baseline before merging.`);
            for (const d of diffs)
                console.error(formatDiff(d));
            pendingUpdateCount++;
            continue;
        }
        console.error(`❌ ${name}: UNSAFE storage layout changes:`);
        for (const d of diffs)
            console.error(formatDiff(d));
        console.error(`   These changes BREAK upgrade compatibility. Revert or restructure.`);
        unsafeCount++;
    }
    if (missingBaselineCount > 0)
        return 2;
    if (unsafeCount > 0 || pendingUpdateCount > 0)
        return 1;
    return 0;
}
async function update() {
    for (const contract of TRACKED_CONTRACTS) {
        const current = loadCurrentLayout(contract);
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
        for (const d of result.diffs)
            console.log(formatDiff(d));
        const prompt = unsafeCount > 0
            ? `⚠ ${unsafeCount} UNSAFE change(s) will be baselined as the new starting point. ` +
                `This LEGITIMIZES these changes for future upgrades — only confirm if the change is correct on-chain. Confirm?`
            : `Are these changes INTENTIONAL upgrades you want to baseline?`;
        const confirmed = await confirm(prompt);
        if (confirmed) {
            saveBaseline(name, current);
            console.log(`✓ ${name}: baseline updated`);
        }
        else {
            console.log(`✗ ${name}: skipped (baseline unchanged)`);
        }
    }
    return 0;
}
// ─── Entry ──────────────────────────────────────────────────────────────
async function main() {
    const arg = process.argv[2];
    if (arg === '--check') {
        process.exit(await check());
    }
    else if (arg === '--update') {
        process.exit(await update());
    }
    else {
        console.error('Usage: storage-layout-cli (--check | --update)');
        process.exit(2);
    }
}
main().catch((err) => {
    console.error('Fatal:', err instanceof Error ? err.message : err);
    process.exit(2);
});
//# sourceMappingURL=cli.js.map