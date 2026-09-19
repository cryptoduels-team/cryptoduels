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
export declare const CONTRACTS_ROOT: string;
export declare const BUILD_INFO_DIR: string;
export declare const BASELINE_DIR: string;
/**
 * Contratos bajo gate. Si un contrato es proxy upgradeable que custodia
 * fondos o estado crítico, pertenece aquí.
 *
 * `solSourcePath`: ruta relativa a `CONTRACTS_ROOT` del archivo `.sol` real
 * en disco (para staleness check). `sourceFile` es la key bajo
 * `output.contracts` del build-info de Hardhat 3.
 */
export declare const TRACKED_CONTRACTS: readonly [{
    readonly sourceFile: "project/contracts/CryptoDuelsVault.sol";
    readonly contractName: "CryptoDuelsVault";
    readonly solSourcePath: "contracts/CryptoDuelsVault.sol";
}, {
    readonly sourceFile: "project/contracts/GameResolver.sol";
    readonly contractName: "GameResolver";
    readonly solSourcePath: "contracts/GameResolver.sol";
}];
export type TrackedContract = (typeof TRACKED_CONTRACTS)[number];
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
export declare function loadLatestBuildInfoFor(contract: TrackedContract, opts?: {
    assertNotStale?: boolean;
}): unknown;
//# sourceMappingURL=build-info.d.ts.map