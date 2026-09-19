/**
 * Pure functions para extracción y comparación de storage layouts.
 *
 * Filosofía: estas funciones son **puras** (sin I/O, sin filesystem) para
 * que sean trivialmente testables. Toda I/O (read build-info, write baseline)
 * vive en `cli.ts`.
 *
 * Por qué propio en vez de `hardhat-storage-layout-changes`:
 *   - Plugin externo: 13 commits totales, 0 releases, sin update Hardhat 3.
 *   - Nuestro custom: 80 líneas, controlado, alineado con el __gap pattern
 *     UUPS de OpenZeppelin que CryptoDuels usa.
 *
 * Cubre `INV-StorageLayoutStability` (implícito): el orden + slots + tipos
 * del struct storage NUNCA cambian entre upgrades, salvo:
 *   - Append nuevos campos AL FINAL (antes del __gap)
 *   - Reducir __gap en N para acomodar N nuevos campos
 */
/**
 * Una entrada del storage layout, tal como solc la emite en el build-info.
 * `slot` es string porque puede contener números >2^53 (mappings con keys grandes).
 */
export type StorageEntry = {
    label: string;
    slot: string;
    offset: number;
    type: string;
};
/**
 * Storage layout completo de un contrato.
 * Snapshot lo opaco para `types` — solo comparamos `type` por string en `storage[]`.
 */
export type StorageLayout = {
    storage: StorageEntry[];
    types: Record<string, unknown>;
};
/**
 * Un cambio individual entre baseline y current.
 * `severity = 'UNSAFE'` rompe upgrades; `'SAFE'` es appendable / gap-resize válido.
 */
export type Diff = {
    kind: 'ADDED';
    field: string;
    severity: 'SAFE' | 'UNSAFE';
    reason: string;
} | {
    kind: 'REMOVED';
    field: string;
    severity: 'UNSAFE';
    reason: string;
} | {
    kind: 'TYPE_CHANGED';
    field: string;
    severity: 'UNSAFE';
    from: string;
    to: string;
} | {
    kind: 'SLOT_MOVED';
    field: string;
    severity: 'UNSAFE';
    from: string;
    to: string;
} | {
    kind: 'GAP_RESIZED';
    from: string;
    to: string;
    severity: 'SAFE' | 'UNSAFE';
};
export type CompareResult = {
    safe: boolean;
    diffs: Diff[];
};
/**
 * Removes solc-assigned AST node IDs from a type string, preserving the
 * structural shape (`t_contract(IERC20)`, `t_struct(Duel)_storage`, etc.).
 *
 * Idempotent: an already-canonical input round-trips unchanged because the
 * regex requires `\d+` to match and stripped strings no longer have digits
 * in those positions.
 *
 * @example
 *   canonicalizeType('t_contract(IERC20)1632') === 't_contract(IERC20)'
 *   canonicalizeType('t_struct(Duel)3001_storage') === 't_struct(Duel)_storage'
 *   canonicalizeType('t_mapping(t_uint256,t_struct(Duel)3001_storage)')
 *     === 't_mapping(t_uint256,t_struct(Duel)_storage)'
 *   canonicalizeType('t_address') === 't_address'  // primitives untouched
 */
export declare function canonicalizeType(type: string): string;
/**
 * Valida que `parsed` es un `StorageLayout` con shape mínimo (storage es
 * array, cada entry tiene label/slot/offset/type del tipo correcto).
 *
 * Sin esto, un baseline corrupto (merge conflict mal resuelto, edición a
 * mano, encoding inválido) se propaga a `compareLayouts` y produce errores
 * opacos como `Cannot read property 'test' of undefined`. Con esto, el
 * mensaje de error apunta al archivo y al entry concreto.
 *
 * `types` puede ser null en baselines de contratos stateless legacy → se
 * normaliza a `{}` para satisfacer el tipo `Record<string, unknown>`.
 */
export declare function validateLayoutShape(parsed: unknown, contextPath: string): StorageLayout;
/**
 * Extrae el storage layout de un contrato concreto del build-info JSON.
 *
 * El build-info de Hardhat tiene la forma:
 * {
 *   output: {
 *     contracts: {
 *       'contracts/CryptoDuelsVault.sol': {
 *         CryptoDuelsVault: { storageLayout: { storage: [...], types: {...} }, ... }
 *       }
 *     }
 *   }
 * }
 *
 * Lanza error claro si:
 *   - El sourceFile no está en el build-info (contrato no compilado)
 *   - El contractName no está en el sourceFile
 *   - storageLayout falta (outputSelection mal configurado)
 */
export declare function extractLayoutFromBuildInfo(buildInfo: unknown, sourceFile: string, contractName: string): StorageLayout;
/**
 * Compara dos storage layouts y devuelve la lista de diffs + flag safe.
 *
 * Reglas de severidad (UUPS __gap pattern):
 *   - REMOVED: siempre UNSAFE (rompe alineamiento de slots)
 *   - TYPE_CHANGED en mismo slot: siempre UNSAFE (reinterpreta bytes existentes)
 *   - SLOT_MOVED: UNSAFE excepto si es __gap (puede shrinkear). También se
 *     evalúa OFFSET — un cambio de offset en el mismo slot rompe struct packing
 *   - ADDED: SAFE solo si está APPENDED al final (después del último campo
 *     baseline pre-gap) y compensa con __gap shrinkage equivalente
 *   - GAP_RESIZED: SAFE si shrinkage compensa exactamente N nuevos campos
 *     APPENDED safe; UNSAFE si crece, si gap-base type cambia, si shrinkage
 *     no balancea con ADDED safe count (incluido el caso "0 shrinkage + 1+ ADDED")
 *
 * Lanza error si el tipo del `__gap` no encaja con `t_array(BASE)N_storage`.
 */
export declare function compareLayouts(baseline: StorageLayout, current: StorageLayout): CompareResult;
//# sourceMappingURL=lib.d.ts.map