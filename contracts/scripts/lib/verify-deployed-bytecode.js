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
import { keccak256 } from 'viem';
/**
 * Compare on-chain runtime code to the artifact's `deployedBytecode`, ignoring
 * any byte ranges occupied by inlined immutable values.
 *
 * @throws if the two buffers have different lengths — this catches corrupted
 *         compiles and accidentally wrong artifacts, where masking would otherwise
 *         silently align mismatched code.
 */
export function verifyDeployedBytecodeWithImmutables(liveCode, artifact) {
    const liveBytes = hexToBuffer(liveCode);
    const expectedBytes = hexToBuffer(artifact.deployedBytecode);
    if (liveBytes.length !== expectedBytes.length) {
        throw new Error(`Deployed bytecode length mismatch: live=${liveBytes.length} bytes vs ` +
            `artifact.deployedBytecode=${expectedBytes.length} bytes. ` +
            `Most likely cause: stale artifact (run 'pnpm --filter contracts compile') ` +
            `or wrong artifact file targeted.`);
    }
    const refs = artifact.immutableReferences ?? {};
    let maskedBytes = 0;
    for (const ranges of Object.values(refs)) {
        for (const { start, length } of ranges) {
            liveBytes.fill(0, start, start + length);
            expectedBytes.fill(0, start, start + length);
            maskedBytes += length;
        }
    }
    const expectedHash = keccak256(`0x${expectedBytes.toString('hex')}`);
    const actualHash = keccak256(`0x${liveBytes.toString('hex')}`);
    return {
        match: expectedHash === actualHash,
        maskedBytes,
        expectedHash,
        actualHash,
    };
}
function hexToBuffer(hex) {
    const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
    return Buffer.from(clean, 'hex');
}
//# sourceMappingURL=verify-deployed-bytecode.js.map