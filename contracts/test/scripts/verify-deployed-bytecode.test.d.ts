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
export {};
//# sourceMappingURL=verify-deployed-bytecode.test.d.ts.map