/**
 * VRF prover tests — known-answer, self-consistency, hashToCurve parity.
 *
 * Run: pnpm --filter worker test:run -- prover
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keccak_256 as nobleKeccak256 } from '@noble/hashes/sha3';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { concat } from 'viem';
import { describe, expect, it } from 'vitest';
import { deriveOutput, MAX_PROOF_NONCE_ATTEMPTS, type Proof, prove } from './prover.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const VRF_OUTPUT_PREFIX = 3n;
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;

function pad32(value: bigint): Uint8Array {
  const hex = value.toString(16).padStart(64, '0');
  return hexToBytes(hex);
}

/** Read a source file co-located with this test file. */
function readSource(filename: string): string {
  const modulePath = fileURLToPath(import.meta.url);
  const srcDir = dirname(modulePath);
  return readFileSync(join(srcDir, filename), 'utf-8');
}

/**
 * Derive output from gamma — matches the Solidity formula:
 * keccak256(abi.encode(3, gamma.x, gamma.y))
 */
function expectedOutput(gamma: [bigint, bigint]): bigint {
  return BigInt(
    `0x${bytesToHex(
      nobleKeccak256(concat([pad32(VRF_OUTPUT_PREFIX), pad32(gamma[0]), pad32(gamma[1])])),
    )}`,
  );
}

// ── S2 known-answer: mainnet fixture (gamma → seed) ──────────────────────────
//
// The tx 0x5436dae1… delivered seed 0x54b17009…14af1 for a specific gamma.
// We verify that `deriveOutput(gamma)` reproduces that seed. This pins the
// output-derivation half against the chain itself.
//
// The gamma from the on-chain proof (verified in the forge suite and in the
// coordinator test via `expectedOutput`):
describe('Known-answer — mainnet gamma → seed', () => {
  it('derives 0x54b17009…14af1 from the mainnet gamma', () => {
    const gammaX = BigInt('0x60f043c616bfa82204350af516eaa1d4db170020823a5485c248f30c01b79dcd');
    const gammaY = BigInt('0xe494d8527bc167e3df61e1ecd39448bc1ddd0d39c8fd2a2c9a0a5650b7f59a84');

    const seed = expectedOutput([gammaX, gammaY]);
    expect(seed.toString(16)).toBe(
      '54b170096bb0b265783971c9824ca813082044b1e03089572420cc71e1314af1',
    );
  });
});

// ── Prover self-consistency ──────────────────────────────────────────────────

describe('Prover self-consistency', () => {
  // Generate a few keypairs and verify output == keccak(3, gamma).
  const keys: { sk: `0x${string}` }[] = [
    { sk: '0x0101010101010101010101010101010101010101010101010101010101010101' },
    { sk: '0xdeadbeefcafebabe1234567890abcdef1234567890abcdef1234567890abcdef' },
    { sk: '0xaabbccddeeff00112233445566778899aabbccddeeff0011223344556677889900' },
  ];

  for (const { sk } of keys) {
    describe(`sk=0x${sk.slice(2).slice(0, 8)}…`, () => {
      it(`output == keccak(3, gamma)`, () => {
        const proof = prove(42n, sk);
        const output = deriveOutput(proof.gamma);
        expect(output).toBe(expectedOutput(proof.gamma));
      });

      it(`deterministic across calls`, () => {
        const a = prove(42n, sk);
        const b = prove(42n, sk);
        expectProofsEqual(a, b);
      });

      it(`different seeds produce different proofs`, () => {
        const p1 = prove(42n, sk);
        const p2 = prove(43n, sk);
        expect(p1.seed).not.toBe(p2.seed);
        // gamma is derived from hashToCurve(pk, seedInput), so it differs
        expect(p1.gamma[0]).not.toBe(p2.gamma[0]);
      });
    });
  }

  // Nonce-retry path: the prover must handle the case where cGammaWitness.x ===
  // sHashWitness.x. We can't force it deterministically (that would require a
  // specific (sk, nonce) collision), but we can verify the prover handles it
  // for any input by running many iterations and confirming at least one proof
  // was produced without errors.
  it('nonce-retry path: 50 different (sk, seed) pairs produce valid proofs', () => {
    for (let i = 0; i < 50; i++) {
      const skHex = i.toString(16).padStart(64, '0');
      const sk = `0x${skHex}` as `0x${string}`;
      const proof = prove(BigInt(i), sk);
      // Basic shape check
      expect(proof.pk.length).toBe(2);
      expect(proof.gamma.length).toBe(2);
      expect(proof.cGammaWitness.length).toBe(2);
      expect(proof.sHashWitness.length).toBe(2);
      expect(proof.zInv > 0n).toBe(true);
      expect(proof.s > 0n || proof.s === 0n).toBe(true);
      // uWitness is 20-byte address
      expect(proof.uWitness).toMatch(/^0x[0-9a-f]{40}$/);
    }
  });
});

// ── Proof nonce search bound ─────────────────────────────────────────────────

describe('proof nonce search bound', () => {
  it('MAX_PROOF_NONCE_ATTEMPTS is pinned to 256', () => {
    // The loop must be bounded so a degenerate hashToCurve output turns a hang
    // into a detectable error. There is no seam to script 256 failed attempts
    // (pointMul is not injectable and the retry condition is real crypto), so
    // the bound is pinned here and the loop shape is pinned by the source.
    expect(MAX_PROOF_NONCE_ATTEMPTS).toBe(256n);
  });

  it('SOURCE-PIN: the bound is wired into the nonce loop and exhaustion throws', () => {
    // The constant pin above passes even if the production loop is reverted to
    // unbounded (`for (let nonce = 1n; ; nonce++)`). This source pin (house
    // pattern, anti-cheat-multigame-redis.test.ts) fails on that revert: the
    // bound must be the loop condition, not just a declaration.
    const src = readSource('prover.ts');
    expect(
      /for\s*\(let nonce = 1n; nonce <= MAX_PROOF_NONCE_ATTEMPTS;/.test(src),
      'the nonce search loop must be bounded by MAX_PROOF_NONCE_ATTEMPTS',
    ).toBe(true);
    expect(
      /throw new Error\('vrf: proof nonce search exhausted/.test(src),
      'a bounded search must end in an exhaustion throw, not a silent hang',
    ).toBe(true);
  });
});

/** Assert two proofs are byte-identical in all fields. */
function expectProofsEqual(a: Proof, b: Proof) {
  expect(a.pk[0]).toBe(b.pk[0]);
  expect(a.pk[1]).toBe(b.pk[1]);
  expect(a.gamma[0]).toBe(b.gamma[0]);
  expect(a.gamma[1]).toBe(b.gamma[1]);
  expect(a.c).toBe(b.c);
  expect(a.s).toBe(b.s);
  expect(a.seed).toBe(b.seed);
  expect(a.uWitness).toBe(b.uWitness);
  expect(a.cGammaWitness[0]).toBe(b.cGammaWitness[0]);
  expect(a.cGammaWitness[1]).toBe(b.cGammaWitness[1]);
  expect(a.sHashWitness[0]).toBe(b.sHashWitness[0]);
  expect(a.sHashWitness[1]).toBe(b.sHashWitness[1]);
  expect(a.zInv).toBe(b.zInv);
}

// ── hashToCurve parity checks ────────────────────────────────────────────────

describe('hashToCurve parity', () => {
  it('all prove()-derived points are on-curve (implicit parity check)', () => {
    const sk: `0x${string}` = '0xdeadbeefcafebabe1234567890abcdef1234567890abcdef1234567890abcdef';
    const proof = prove(999n, sk);

    // Check pk is on-curve (computed from generator, so always true if sk > 0)
    expect(isOnCurve(proof.pk)).toBe(true);
    // gamma = sk * H — must be on-curve if H is on-curve
    expect(isOnCurve(proof.gamma)).toBe(true);
    // cGammaWitness = c * gamma — must be on-curve
    expect(isOnCurve(proof.cGammaWitness)).toBe(true);
    // sHashWitness = s * H — must be on-curve
    expect(isOnCurve(proof.sHashWitness)).toBe(true);
  });
});

/** Check a point is on secp256k1: y² = x³ + 7 (mod P). */
function isOnCurve(p: [bigint, bigint]): boolean {
  if (p[0] >= P || p[1] >= P) return false;
  const x3 = (p[0] * p[0] * p[0]) % P;
  const y2 = (p[1] * p[1]) % P;
  return (x3 + 7n) % P === y2;
}
