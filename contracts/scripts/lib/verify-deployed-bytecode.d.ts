/**
 * Verify deployed bytecode against artifact, masking immutable byte ranges.
 *
 * Engram #1633: Solidity inlines `immutable` variable values into the deployed
 * bytecode at construction time. The artifact's `deployedBytecode` field has
 * zero-byte placeholders for those slots; the on-chain code has the real values.
 * A naive `keccak256(artifact.deployedBytecode) === keccak256(liveCode)` check
 * always fails when the contract declares any immutable.
 *
 * This helper masks the immutable byte ranges (from `artifact.immutableReferences`)
 * in both buffers before hashing, producing a stable fingerprint that compares
 * the COMPILED logic — not the inlined values.
 *
 * Usage:
 *   const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
 *   if (!result.match) throw new Error(`Stale artifact? Live=${result.actualHash} Expected=${result.expectedHash}`);
 */
import { type Hex } from 'viem';
/**
 * Subset of the Hardhat artifact JSON that this helper needs.
 *
 * `immutableReferences` is keyed by Solidity AST id (as string) and lists every
 * byte range in `deployedBytecode` where that immutable's value gets inlined.
 * The field may be absent if the contract declares no immutables.
 */
export type ArtifactWithImmutables = {
    deployedBytecode: `0x${string}` | string;
    immutableReferences?: Record<string, {
        start: number;
        length: number;
    }[]>;
};
/**
 * Full artifact shape consumed by the upgrade scripts. Centralised here so V8, V9,
 * and future upgrade scripts share one declaration instead of duplicating it.
 */
export type LoadedArtifact = {
    bytecode: Hex;
    abi: readonly unknown[];
    deployedBytecode: string;
    immutableReferences: Record<string, {
        start: number;
        length: number;
    }[]>;
};
export type VerifyResult = {
    match: boolean;
    maskedBytes: number;
    expectedHash: `0x${string}`;
    actualHash: `0x${string}`;
};
/**
 * Compare on-chain runtime code to the artifact's `deployedBytecode`, ignoring
 * any byte ranges occupied by inlined immutable values.
 *
 * @throws if the two buffers have different lengths — this catches corrupted
 *         compiles and accidentally wrong artifacts, where masking would otherwise
 *         silently align mismatched code.
 */
export declare function verifyDeployedBytecodeWithImmutables(liveCode: `0x${string}` | string, artifact: ArtifactWithImmutables): VerifyResult;
//# sourceMappingURL=verify-deployed-bytecode.d.ts.map