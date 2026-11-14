/**
 * Proof fields as the Solidity `VRF.Proof` tuple expects, converted to
 * the types viem can ABI-encode for a `writeContract` call.
 */
import type { prove } from './prover.js';

export type ProofContractArgs = {
  pk: [bigint, bigint];
  gamma: [bigint, bigint];
  c: bigint;
  s: bigint;
  seed: bigint;
  uWitness: `0x${string}`;
  cGammaWitness: [bigint, bigint];
  sHashWitness: [bigint, bigint];
  zInv: bigint;
};

export function proofToContractArgs(proof: ReturnType<typeof prove>): ProofContractArgs {
  return {
    pk: [proof.pk[0], proof.pk[1]],
    gamma: [proof.gamma[0], proof.gamma[1]],
    c: proof.c,
    s: proof.s,
    seed: proof.seed,
    // Truncate the 32-byte hex uWitness to address (20 bytes / 40 hex chars).
    uWitness: `0x${proof.uWitness.slice(2, 40)}` as `0x${string}`,
    cGammaWitness: [proof.cGammaWitness[0], proof.cGammaWitness[1]],
    sHashWitness: [proof.sHashWitness[0], proof.sHashWitness[1]],
    zInv: proof.zInv,
  };
}
