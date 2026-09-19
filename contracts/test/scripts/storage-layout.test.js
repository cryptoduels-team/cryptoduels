import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canonicalizeType, compareLayouts, extractLayoutFromBuildInfo, } from '../../scripts/storage-layout/lib.js';
/**
 * Tests para el storage-layout gate (P1.1.c).
 *
 * Stack: node:test runner (NO Vitest) — el workspace `contracts/` usa
 * `@nomicfoundation/hardhat-node-test-runner`.
 *
 * Filosofía: estos son tests sobre **funciones puras** que no requieren
 * compilar Solidity. Las fixtures JSON son inline para evitar dependencia
 * del build-info real (que es timestamp-driven).
 *
 * El test E2E "compila el contrato real y compara contra baseline" vive
 * aparte como check manual del comando `pnpm storage:check`.
 */
// ─── Fixtures ───────────────────────────────────────────────────────────
/**
 * Layout simulado de un contrato proxy upgradeable con __gap.
 * Refleja la estructura real de `CryptoDuelsVault`:
 * - mappings de balances + accumulatedFees
 * - duels mapping
 * - inDuel mapping
 * - __gap[N] al final (UUPS pattern)
 */
const BASELINE = {
    storage: [
        { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'accumulatedFees', slot: '1', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'duels', slot: '2', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
        { label: 'inDuel', slot: '3', offset: 0, type: 't_mapping(t_address,t_bool)' },
        { label: '__gap', slot: '4', offset: 0, type: 't_array(t_uint256)46_storage' },
    ],
    types: {},
};
const SAFE_FIELD_APPENDED_AND_GAP_REDUCED = {
    storage: [
        { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'accumulatedFees', slot: '1', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'duels', slot: '2', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
        { label: 'inDuel', slot: '3', offset: 0, type: 't_mapping(t_address,t_bool)' },
        { label: 'newField', slot: '4', offset: 0, type: 't_uint256' },
        { label: '__gap', slot: '5', offset: 0, type: 't_array(t_uint256)45_storage' },
    ],
    types: {},
};
const UNSAFE_FIELD_INSERTED_IN_MIDDLE = {
    storage: [
        { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'newFieldInjected', slot: '1', offset: 0, type: 't_uint256' },
        { label: 'accumulatedFees', slot: '2', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'duels', slot: '3', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
        { label: 'inDuel', slot: '4', offset: 0, type: 't_mapping(t_address,t_bool)' },
        { label: '__gap', slot: '5', offset: 0, type: 't_array(t_uint256)45_storage' },
    ],
    types: {},
};
const UNSAFE_FIELD_REMOVED = {
    storage: [
        { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'duels', slot: '1', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
        { label: 'inDuel', slot: '2', offset: 0, type: 't_mapping(t_address,t_bool)' },
        { label: '__gap', slot: '3', offset: 0, type: 't_array(t_uint256)47_storage' },
    ],
    types: {},
};
const UNSAFE_TYPE_CHANGED = {
    storage: [
        { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint128)' },
        { label: 'accumulatedFees', slot: '1', offset: 0, type: 't_mapping(t_address,t_uint256)' },
        { label: 'duels', slot: '2', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
        { label: 'inDuel', slot: '3', offset: 0, type: 't_mapping(t_address,t_bool)' },
        { label: '__gap', slot: '4', offset: 0, type: 't_array(t_uint256)46_storage' },
    ],
    types: {},
};
// ─── extractLayoutFromBuildInfo ─────────────────────────────────────────
describe('extractLayoutFromBuildInfo', () => {
    it('extrae el layout de un build-info válido', () => {
        const buildInfo = {
            output: {
                contracts: {
                    'contracts/CryptoDuelsVault.sol': {
                        CryptoDuelsVault: {
                            storageLayout: BASELINE,
                        },
                    },
                },
            },
        };
        const result = extractLayoutFromBuildInfo(buildInfo, 'contracts/CryptoDuelsVault.sol', 'CryptoDuelsVault');
        assert.deepEqual(result, BASELINE);
    });
    it('lanza error claro si storageLayout falta (outputSelection mal configurado)', () => {
        const buildInfo = {
            output: {
                contracts: {
                    'contracts/CryptoDuelsVault.sol': {
                        CryptoDuelsVault: {
                        // sin storageLayout
                        },
                    },
                },
            },
        };
        assert.throws(() => extractLayoutFromBuildInfo(buildInfo, 'contracts/CryptoDuelsVault.sol', 'CryptoDuelsVault'), /storageLayout missing.*outputSelection/i);
    });
    it('lanza error si el contrato pedido no está en el build-info', () => {
        const buildInfo = {
            output: {
                contracts: {
                    'contracts/Other.sol': { Other: { storageLayout: BASELINE } },
                },
            },
        };
        assert.throws(() => extractLayoutFromBuildInfo(buildInfo, 'contracts/CryptoDuelsVault.sol', 'CryptoDuelsVault'), /not found in build-info/i);
    });
});
// ─── compareLayouts ─────────────────────────────────────────────────────
describe('compareLayouts', () => {
    it('SAFE: baseline === current → ningún diff', () => {
        const result = compareLayouts(BASELINE, BASELINE);
        assert.equal(result.safe, true);
        assert.equal(result.diffs.length, 0);
    });
    it('SAFE: campo añadido al final + __gap reducido en 1 → ningún diff unsafe', () => {
        const result = compareLayouts(BASELINE, SAFE_FIELD_APPENDED_AND_GAP_REDUCED);
        assert.equal(result.safe, true);
        // Debe documentar el cambio aunque sea seguro (auditable).
        assert.ok(result.diffs.length > 0, 'debe registrar cambios incluso si son safe');
        assert.ok(result.diffs.every((d) => d.severity !== 'UNSAFE'), 'todos los diffs deben ser SAFE');
    });
    it('UNSAFE: campo insertado entre existentes → diff con severity UNSAFE', () => {
        const result = compareLayouts(BASELINE, UNSAFE_FIELD_INSERTED_IN_MIDDLE);
        assert.equal(result.safe, false);
        assert.ok(result.diffs.some((d) => d.severity === 'UNSAFE'), 'debe haber al menos un diff UNSAFE');
    });
    it('UNSAFE: campo eliminado del baseline → diff UNSAFE', () => {
        const result = compareLayouts(BASELINE, UNSAFE_FIELD_REMOVED);
        assert.equal(result.safe, false);
        assert.ok(result.diffs.some((d) => d.severity === 'UNSAFE' && d.kind === 'REMOVED'), 'debe identificar el campo eliminado');
    });
    it('UNSAFE: tipo del mismo slot cambiado → diff UNSAFE', () => {
        const result = compareLayouts(BASELINE, UNSAFE_TYPE_CHANGED);
        assert.equal(result.safe, false);
        assert.ok(result.diffs.some((d) => d.severity === 'UNSAFE' && d.kind === 'TYPE_CHANGED'), 'debe identificar el cambio de tipo');
    });
    it('UNSAFE: campo APPENDED sin __gap shrinkage compensatorio (CRITICAL #2)', () => {
        // Escenario fund-loss: dev añade un campo al final del struct PERO
        // olvida reducir __gap proporcionalmente. El total de slots ocupados
        // crece sin el mecanismo compensador → futuros upgrades shippearán
        // con menos capacidad de la declarada y eventualmente romperán layout.
        const APPENDED_WITHOUT_GAP_SHRINKAGE = {
            storage: [
                { label: 'balances', slot: '0', offset: 0, type: 't_mapping(t_address,t_uint256)' },
                { label: 'accumulatedFees', slot: '1', offset: 0, type: 't_mapping(t_address,t_uint256)' },
                { label: 'duels', slot: '2', offset: 0, type: 't_mapping(t_uint256,t_struct(Duel))' },
                { label: 'inDuel', slot: '3', offset: 0, type: 't_mapping(t_address,t_bool)' },
                { label: 'newField', slot: '4', offset: 0, type: 't_uint256' },
                { label: '__gap', slot: '5', offset: 0, type: 't_array(t_uint256)46_storage' }, // gap mismo tamaño
            ],
            types: {},
        };
        const result = compareLayouts(BASELINE, APPENDED_WITHOUT_GAP_SHRINKAGE);
        assert.equal(result.safe, false, 'append sin shrinkage del gap debe ser UNSAFE (capacidad de upgrade silenciosamente menor)');
    });
    it('UNSAFE: offset cambiado en mismo slot (CRITICAL #1 — struct packing roto)', () => {
        // Solidity empaca uint8/uint16 en el mismo slot. Si dos campos packed
        // intercambian su offset, los bytes existentes se reinterpretan = corrupt.
        const PACKED_BASELINE = {
            storage: [
                { label: 'a', slot: '0', offset: 0, type: 't_uint8' },
                { label: 'b', slot: '0', offset: 1, type: 't_uint8' },
            ],
            types: {},
        };
        const PACKED_OFFSETS_SWAPPED = {
            storage: [
                { label: 'a', slot: '0', offset: 1, type: 't_uint8' }, // movido a offset 1
                { label: 'b', slot: '0', offset: 0, type: 't_uint8' }, // movido a offset 0
            ],
            types: {},
        };
        const result = compareLayouts(PACKED_BASELINE, PACKED_OFFSETS_SWAPPED);
        assert.equal(result.safe, false, 'cambio de offset en packing es UNSAFE');
    });
    it('SAFE: contrato stateless → primer storage añadido en upgrade es SAFE', () => {
        // Edge case: GameResolver es stateless en v1. Si una v2 añade su primer
        // field, ese campo ocupa slot 0 (libre antes) — NO rompe nada porque no
        // había bytes que reinterpretar. El gate debería marcarlo SAFE, no UNSAFE.
        const STATELESS_BASELINE = { storage: [], types: {} };
        const STATEFUL_CURRENT = {
            storage: [{ label: 'newField', slot: '0', offset: 0, type: 't_uint256' }],
            types: {},
        };
        const result = compareLayouts(STATELESS_BASELINE, STATEFUL_CURRENT);
        assert.equal(result.safe, true, 'añadir primer storage a contrato stateless debe ser SAFE');
        assert.ok(result.diffs.some((d) => d.kind === 'ADDED' && d.severity === 'SAFE'), 'debe registrar el ADDED como SAFE');
    });
});
// ─── canonicalizeType — AST ID stripping ──────────────────────────────────
/**
 * Closes tech-debt engram #2214.
 *
 * solc emits internal AST node IDs inside type strings like
 * `t_contract(IERC20)1632`, `t_struct(Duel)3001_storage`. Those numbers are
 * NOT canonical — they change across compiles depending on import order,
 * file count, or compiler version, even when the contract source is
 * untouched and the on-chain storage layout is binary-identical.
 *
 * Without canonicalization, the sentinel sees `1632 → 2383` as a UNSAFE
 * type change and trips on every recompile. The comparator's real job
 * (detecting actual slot moves and reinterpretations) gets buried in noise.
 *
 * These tests pin the contract: AST IDs are stripped before comparison,
 * primitive types stay untouched, and the sentinel still detects real
 * type changes and slot moves.
 */
describe('canonicalizeType — strips non-deterministic solc AST IDs', () => {
    it('C1: strips contract AST IDs', () => {
        assert.equal(canonicalizeType('t_contract(IERC20)1632'), 't_contract(IERC20)');
        assert.equal(canonicalizeType('t_contract(IERC20)2383'), 't_contract(IERC20)');
    });
    it('C2: strips struct AST IDs while preserving the _storage suffix', () => {
        assert.equal(canonicalizeType('t_struct(Duel)3001_storage'), 't_struct(Duel)_storage');
        assert.equal(canonicalizeType('t_struct(TierConfig)2983_storage'), 't_struct(TierConfig)_storage');
    });
    it('C3: strips enum AST IDs', () => {
        assert.equal(canonicalizeType('t_enum(DuelStatus)2976'), 't_enum(DuelStatus)');
    });
    it('C4: strips AST IDs nested inside mapping value types', () => {
        assert.equal(canonicalizeType('t_mapping(t_uint256,t_struct(Duel)3001_storage)'), 't_mapping(t_uint256,t_struct(Duel)_storage)');
        assert.equal(canonicalizeType('t_mapping(t_uint8,t_struct(TierConfig)2983_storage)'), 't_mapping(t_uint8,t_struct(TierConfig)_storage)');
    });
    it('C5: leaves primitive types untouched', () => {
        assert.equal(canonicalizeType('t_address'), 't_address');
        assert.equal(canonicalizeType('t_uint256'), 't_uint256');
        assert.equal(canonicalizeType('t_bool'), 't_bool');
        assert.equal(canonicalizeType('t_bytes32'), 't_bytes32');
        assert.equal(canonicalizeType('t_mapping(t_address,t_uint256)'), 't_mapping(t_address,t_uint256)');
    });
    it('C6: is idempotent (already-canonical input round-trips)', () => {
        const once = canonicalizeType('t_mapping(t_uint256,t_struct(Duel)3001_storage)');
        const twice = canonicalizeType(once);
        assert.equal(twice, once);
    });
});
describe('compareLayouts — AST ID resilience (regression barrier for engram #2214)', () => {
    it('AST1: pure AST ID drift on a contract type is NOT reported as a diff', () => {
        const BASELINE_WITH_OLD_AST = {
            storage: [{ label: 'usdc', slot: '0', offset: 0, type: 't_contract(IERC20)1632' }],
            types: {},
        };
        const CURRENT_WITH_NEW_AST = {
            storage: [{ label: 'usdc', slot: '0', offset: 0, type: 't_contract(IERC20)2383' }],
            types: {},
        };
        const result = compareLayouts(BASELINE_WITH_OLD_AST, CURRENT_WITH_NEW_AST);
        assert.equal(result.safe, true, 'AST-only drift must NOT trip the sentinel');
        assert.equal(result.diffs.length, 0, 'no diffs expected when only AST IDs changed');
    });
    it('AST2: AST ID drift nested inside a mapping value type is also ignored', () => {
        const BASELINE = {
            storage: [
                {
                    label: 'duels',
                    slot: '0',
                    offset: 0,
                    type: 't_mapping(t_uint256,t_struct(Duel)3001_storage)',
                },
            ],
            types: {},
        };
        const CURRENT = {
            storage: [
                {
                    label: 'duels',
                    slot: '0',
                    offset: 0,
                    type: 't_mapping(t_uint256,t_struct(Duel)3808_storage)',
                },
            ],
            types: {},
        };
        const result = compareLayouts(BASELINE, CURRENT);
        assert.equal(result.safe, true);
        assert.equal(result.diffs.length, 0);
    });
    it('AST3: a REAL type change (different base type) is still detected as UNSAFE', () => {
        // Regression barrier: canonicalization must not blunt the sentinel's
        // actual job. If a developer accidentally changes `usdc` from IERC20 to
        // IERC721, the sentinel must catch it.
        const BASELINE = {
            storage: [{ label: 'usdc', slot: '0', offset: 0, type: 't_contract(IERC20)1632' }],
            types: {},
        };
        const CURRENT_WITH_TYPE_CHANGE = {
            storage: [{ label: 'usdc', slot: '0', offset: 0, type: 't_contract(IERC721)9999' }],
            types: {},
        };
        const result = compareLayouts(BASELINE, CURRENT_WITH_TYPE_CHANGE);
        assert.equal(result.safe, false);
        assert.ok(result.diffs.some((d) => d.kind === 'TYPE_CHANGED' && d.field === 'usdc'));
    });
    it('AST4: a REAL slot swap is still detected as UNSAFE even with AST drift', () => {
        // End-to-end regression barrier per engram #2214's explicit requirement:
        // "Verify the new comparator catches an actual slot move."
        const BASELINE = {
            storage: [
                { label: 'usdc', slot: '0', offset: 0, type: 't_contract(IERC20)1632' },
                { label: 'feeReceiver', slot: '1', offset: 0, type: 't_address' },
            ],
            types: {},
        };
        const CURRENT_WITH_SWAPPED_SLOTS = {
            storage: [
                // AST ID drift PLUS real slot swap — canonicalization must not hide the swap.
                { label: 'feeReceiver', slot: '0', offset: 0, type: 't_address' },
                { label: 'usdc', slot: '1', offset: 0, type: 't_contract(IERC20)2383' },
            ],
            types: {},
        };
        const result = compareLayouts(BASELINE, CURRENT_WITH_SWAPPED_SLOTS);
        assert.equal(result.safe, false, 'real slot swap must be caught even with AST drift around it');
        assert.ok(result.diffs.some((d) => d.kind === 'SLOT_MOVED'), 'must report SLOT_MOVED for at least one swapped field');
    });
});
//# sourceMappingURL=storage-layout.test.js.map