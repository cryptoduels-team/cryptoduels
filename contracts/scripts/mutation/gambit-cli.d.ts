/**
 * L1 — Gambit CLI wrapper.
 *
 * Single responsibility: spawn `gambit mutate --json <config>`, parse the output
 * directory, return a typed Mutant[]. Knows nothing about test execution.
 */
import { type Mutant } from './types.js';
export interface GenerateMutantsOptions {
    configPath: string;
    workingDir: string;
    binary?: string;
    outputDir?: string;
}
export declare function generateMutants(opts: GenerateMutantsOptions): Promise<Mutant[]>;
/**
 * Resolve the solc binary path used by Gambit without hardcoding a machine path.
 * Order: GAMBIT_SOLC env override → `solc` on PATH → hardhat's cache under the
 * user profile (mirrors where hardhat downloads compilers). Returns undefined
 * when nothing resolvable is found; Gambit can then fall back to its own lookup.
 */
export declare function resolveSolc(): Promise<string | undefined>;
//# sourceMappingURL=gambit-cli.d.ts.map