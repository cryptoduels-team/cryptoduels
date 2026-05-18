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

import { type Hex, keccak256 } from 'viem';

/**
 * Subset of the Hardhat artifact JSON that this helper needs.
 *
 * `immutableReferences` is keyed by Solidity AST id (as string) and lists every
 * byte range in `deployedBytecode` where that immutable's value gets inlined.
 * The field may be absent if the contract declares no immutables.
 */
export type ArtifactWithImmutables = {
  deployedBytecode: `0x${string}` | string;
  immutableReferences?: Record<string, { start: number; length: number }[]>;
};

/**
 * Full artifact shape consumed by the upgrade scripts. Centralised here so V8, V9,
 * and future upgrade scripts share one declaration instead of duplicating it.
 */
export type LoadedArtifact = {
  bytecode: Hex;
  abi: readonly unknown[];
  deployedBytecode: string;
  immutableReferences: Record<string, { start: number; length: number }[]>;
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
export function verifyDeployedBytecodeWithImmutables(
  liveCode: `0x${string}` | string,
  artifact: ArtifactWithImmutables,
): VerifyResult {
  const liveBytes = hexToBuffer(liveCode);
  const expectedBytes = hexToBuffer(artifact.deployedBytecode);

  if (liveBytes.length !== expectedBytes.length) {
    throw new Error(
      `Deployed bytecode length mismatch: live=${liveBytes.length} bytes vs ` +
        `artifact.deployedBytecode=${expectedBytes.length} bytes. ` +
        `Most likely cause: stale artifact (run 'pnpm --filter contracts compile') ` +
        `or wrong artifact file targeted.`,
    );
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

  const expectedHash = keccak256(`0x${expectedBytes.toString('hex')}` as `0x${string}`);
  const actualHash = keccak256(`0x${liveBytes.toString('hex')}` as `0x${string}`);

  return {
    match: expectedHash === actualHash,
    maskedBytes,
    expectedHash,
    actualHash,
  };
}

function hexToBuffer(hex: string): Buffer {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  return Buffer.from(clean, 'hex');
}
