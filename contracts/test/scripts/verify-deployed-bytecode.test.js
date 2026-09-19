/**
 * Tests for `verifyDeployedBytecodeWithImmutables` helper.
 *
 * Background (engram #1633): Solidity inlines `immutable` variable values into
 * the deployed bytecode at construction time. The artifact's `deployedBytecode`
 * has zero-byte placeholders for those slots. Naive `keccak256(artifact.deployedBytecode)
 * === keccak256(liveCode)` always fails when the contract has any immutable.
 *
 * The helper masks the immutable byte ranges (per `artifact.immutableReferences`)
 * before hashing, producing a stable code fingerprint independent of immutable
 * values inlined at deploy time.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { verifyDeployedBytecodeWithImmutables, } from '../../scripts/lib/verify-deployed-bytecode.js';
// Small fixture: 20 bytes of dummy opcodes. (Real bytecode is much larger;
// structure matters more than size for these tests.)
const MOCK_CODE = ('0x' + '60'.repeat(20));
function hex(body) {
    return ('0x' + body);
}
function buildArtifact(opts) {
    return {
        deployedBytecode: opts.deployedBytecode,
        immutableReferences: opts.immutableReferences ?? {},
    };
}
describe('verifyDeployedBytecodeWithImmutables', () => {
    it('happy path — no immutables, identical code → match true', () => {
        const artifact = buildArtifact({ deployedBytecode: MOCK_CODE });
        const result = verifyDeployedBytecodeWithImmutables(MOCK_CODE, artifact);
        assert.equal(result.match, true);
        assert.equal(result.maskedBytes, 0);
        assert.equal(result.expectedHash, result.actualHash);
    });
    it('happy path — with immutables, on-chain code has real value, artifact has zeros → masking makes them match', () => {
        // Bytes 4..7 (4 bytes) is the "immutable slot".
        // Artifact has 0x00000000 there; live code has 0xaabbccdd inlined.
        const artifactCode = hex('60'.repeat(4) + '00000000' + '60'.repeat(12)); // 20 bytes
        const liveCode = hex('60'.repeat(4) + 'aabbccdd' + '60'.repeat(12));
        const artifact = buildArtifact({
            deployedBytecode: artifactCode,
            immutableReferences: { '42': [{ start: 4, length: 4 }] },
        });
        const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
        assert.equal(result.match, true, 'masking should make codes match');
        assert.equal(result.maskedBytes, 4);
    });
    it('mismatch — code differs in a non-immutable byte → match false', () => {
        const liveCode = hex('60'.repeat(19) + 'ff'); // last byte differs
        const artifact = buildArtifact({ deployedBytecode: MOCK_CODE });
        const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
        assert.equal(result.match, false);
    });
    it('length mismatch — throws clear error (catches corrupted compile or wrong artifact)', () => {
        const shorterLive = hex('60'.repeat(10));
        const artifact = buildArtifact({ deployedBytecode: MOCK_CODE });
        assert.throws(() => verifyDeployedBytecodeWithImmutables(shorterLive, artifact), /length mismatch/i);
    });
    it('multiple immutable references — all masked correctly', () => {
        // 2 immutable slots: bytes 2-3 and bytes 10-11.
        const artifactCode = hex('60'.repeat(2) + '0000' + '60'.repeat(6) + '0000' + '60'.repeat(8));
        const liveCode = hex('60'.repeat(2) + 'aabb' + '60'.repeat(6) + 'ccdd' + '60'.repeat(8));
        const artifact = buildArtifact({
            deployedBytecode: artifactCode,
            immutableReferences: {
                '1': [{ start: 2, length: 2 }],
                '2': [{ start: 10, length: 2 }],
            },
        });
        const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
        assert.equal(result.match, true);
        assert.equal(result.maskedBytes, 4);
    });
    it('same astId with multiple ranges (immutable used in multiple places) — all masked', () => {
        // Same astId 5039 used at byte 2 AND byte 12 (length 2 each).
        const artifactCode = hex('60'.repeat(2) + '0000' + '60'.repeat(8) + '0000' + '60'.repeat(6));
        const liveCode = hex('60'.repeat(2) + 'aabb' + '60'.repeat(8) + 'aabb' + '60'.repeat(6));
        const artifact = buildArtifact({
            deployedBytecode: artifactCode,
            immutableReferences: {
                '5039': [
                    { start: 2, length: 2 },
                    { start: 12, length: 2 },
                ],
            },
        });
        const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
        assert.equal(result.match, true);
        assert.equal(result.maskedBytes, 4);
    });
    it('mismatch outside the immutable range — match false even when immutables align', () => {
        // immutable at bytes 4-7. Codes match THERE, differ elsewhere (byte 15).
        const artifactCode = hex('60'.repeat(4) + '00000000' + '60'.repeat(15));
        const liveCode = hex('60'.repeat(4) + 'aabbccdd' + '60'.repeat(14) + 'ff');
        const artifact = buildArtifact({
            deployedBytecode: artifactCode,
            immutableReferences: { '1': [{ start: 4, length: 4 }] },
        });
        const result = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
        assert.equal(result.match, false, 'differences outside masked range must still trip the check');
    });
    it('artifact without immutableReferences field — graceful comparison, no masking', () => {
        // biome-ignore lint/suspicious/noExplicitAny: testing the fallback path
        const artifact = { deployedBytecode: MOCK_CODE };
        const result = verifyDeployedBytecodeWithImmutables(MOCK_CODE, artifact);
        assert.equal(result.match, true);
        assert.equal(result.maskedBytes, 0);
    });
});
//# sourceMappingURL=verify-deployed-bytecode.test.js.map