/**
 * Pure TypeScript ECVRF prover (secp256k1) — Chainlink VRF draft-irtf-cfrg-vrf-05.
 *
 * Produces VRF.Proof structs consumable by VRFCoordinator.fulfillRandomSeed().
 * The verifier is the exact VRF.sol shipped on Ronin (byte-identical to
 * smartcontractkit/chainlink VRF.sol v2.0.0).
 *
 * No I/O, no env, no side-effects. A self-contained math module.
 *
 * @module vrf/prover
 */

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 as nobleKeccak256 } from '@noble/hashes/sha3';
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils';
import { concat } from 'viem';

// ── Curve constants — exactly VRF.sol (FIELD_SIZE / GROUP_ORDER) ──────────

const P: bigint = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N: bigint = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

// ── Domain-separation prefixes (VRF.sol internal constants) ──────────────

const HASH_TO_CURVE_HASH_PREFIX: bigint = 1n;
const SCALAR_FROM_CURVE_POINTS_HASH_PREFIX: bigint = 2n;
const VRF_RANDOM_OUTPUT_HASH_PREFIX: bigint = 3n;

/**
 * Bound for the proof-nonce search in `prove()`. Each attempt is an independent
 * ~50%-at-worst trial (equal x of c·gamma and s·H); 256 attempts make exhaustion
 * astronomically unlikely and turn a hang into a detectable error.
 */
export const MAX_PROOF_NONCE_ATTEMPTS = 256n;

// ── Helper: pad bigint to 32-byte BE (Solidity uint256 encoding) ──────────

function pad32(value: bigint): Uint8Array {
  const hex = value.toString(16).padStart(64, '0');
  return hexToBytes(hex);
}

// ── Field (mod P) arithmetic ─────────────────────────────────────────────

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}

function fAdd(a: bigint, b: bigint): bigint {
  return mod(a + b, P);
}
function fSub(a: bigint, b: bigint): bigint {
  return mod(a - b, P);
}
function fMul(a: bigint, b: bigint): bigint {
  return mod(a * b, P);
}
function fInv(a: bigint): bigint {
  let base = mod(a, P);
  let exp = P - 2n;
  let result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = fMul(result, base);
    base = fMul(base, base);
    exp >>= 1n;
  }
  return result;
}

// ── VRF.sol: hashToCurve ─────────────────────────────────────────────────
// fieldHash → newCandidateSecp256k1Point → hashToCurve (retry loop)
// ─────────────────────────────────────────────────────────────────────────

/**
 * fieldHash: uniform hash into [0, FIELD_SIZE).
 * VRF.sol: while (x_ >= FIELD_SIZE) { x_ = uint256(keccak256(abi.encodePacked(x_))); }
 */
function fieldHash(b: Uint8Array): bigint {
  let x = BigInt(`0x${bytesToHex(nobleKeccak256(b))}`);
  while (x >= P) {
    x = BigInt(`0x${bytesToHex(nobleKeccak256(pad32(x)))}`);
  }
  return x;
}

/**
 * newCandidateSecp256k1Point: hash to x, compute y = sqrt(x³+7), even-y.
 * VRF.sol sqRoot = bigModExp(x, (P+1)/4) — works because P ≡ 3 (mod 4).
 */
function newCandidatePoint(b: Uint8Array): [bigint, bigint] {
  const x = fieldHash(b);
  // y² = x³ + 7 mod P
  const y2 = fAdd(fMul(fMul(x, x), x), 7n);
  // sqrt via Fermat: y = y2^((P+1)/4) mod P  (P ≡ 3 mod 4)
  let base = y2;
  let exp = (P + 1n) >> 2n;
  let result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = fMul(result, base);
    base = fMul(base, base);
    exp >>= 1n;
  }
  const y = result;

  // Make y even (VRF.sol: if (p[1] % 2 == 1) p[1] = FIELD_SIZE - p[1])
  if (mod(y, 2n) === 1n) {
    return [x, fSub(P, y)];
  }
  return [x, y];
}

/**
 * isOnCurve: y² == x³ + 7 mod P, with ordinate bounds.
 */
function isOnCurve(p: [bigint, bigint]): boolean {
  if (p[0] >= P || p[1] >= P) return false;
  return fAdd(fMul(fMul(p[0], p[0]), p[0]), 7n) === fMul(p[1], p[1]);
}

/**
 * hashToCurve: domain-separated hash to curve, retry on off-curve.
 * VRF.sol:
 *   rv = newCandidateSecp256k1Point(abi.encodePacked(prefix, pk, input))
 *   while (!isOnCurve(rv)) { rv = newCandidateSecp256k1Point(abi.encodePacked(rv[0])) }
 */
function hashToCurve(pk: [bigint, bigint], input: bigint): [bigint, bigint] {
  let rv = newCandidatePoint(
    concatBytes(pad32(HASH_TO_CURVE_HASH_PREFIX), pad32(pk[0]), pad32(pk[1]), pad32(input)),
  );

  while (!isOnCurve(rv)) {
    rv = newCandidatePoint(pad32(rv[0]));
  }
  return rv;
}

// ── VRF.sol: projectiveECAdd (verbatim port of lines 347–410) ────────────
//
// Returns projective coordinates of [px,py,1] + [qx,qy,1] on secp256k1,
// in P²(𝔽ₙ).  The returned z is the PROJECTIVE denominator (affine = x/z, y/z).
// This matches the on-chain verifier's convention exactly.

interface ProjAdd {
  sx: bigint;
  sy: bigint;
  sz: bigint;
}

function projectiveECAdd(px: bigint, py: bigint, qx: bigint, qy: bigint): ProjAdd {
  // (px,py,1) and (qx,qy,1) in projective
  const z1 = 1n;
  const z2 = 1n;

  // lx = qy - py, lz = qx - px  (mod P)
  const lx = fAdd(qy, fSub(P, py));
  const lz = fAdd(qx, fSub(P, px));

  // sx/lz ← ((qy-py)/(qx-px))² = (lx/lz)²
  let sx = fMul(lx, lx);
  let dx = fMul(lz, lz);

  // sx = sx - px·z1 (= px)
  sx = fAdd(sx, fSub(P, fMul(px, fMul(z1, dx))));
  // dx = dx · z1 (= dx)
  dx = fMul(dx, z1);

  // sx = sx - qx·dx
  sx = fAdd(sx, fSub(P, fMul(qx, dx)));
  dx = fMul(dx, z2);

  // sy: (px - sx) in projective, then * (lx/lz), then - py
  {
    // projectiveSub(px, z1, sx, dx) → sy/dy = (px·dx, (P-sx)·z1) over z1·dx
    let sy = fAdd(fMul(dx, px), fMul(fSub(P, sx), z1));
    let dy = fMul(z1, dx);

    // projectiveMul(sy, dy, lx, lz) → sy·lx, dy·lz
    sy = fMul(sy, lx);
    dy = fMul(dy, lz);

    // projectiveSub(sy, dy, py, z1)
    sy = fAdd(fMul(z1, sy), fMul(fSub(P, py), dy));
    dy = fMul(dy, z1);

    if (dx !== dy) {
      sx = fMul(sx, dy);
      sy = fMul(sy, dx);
      const sz = fMul(dx, dy);
      return { sx, sy, sz };
    }
    return { sx, sy, sz: dx };
  }
}

// ── VRF.sol: scalarFromCurvePoints (computes challenge c) ────────────────

function scalarFromCurvePoints(
  hash: [bigint, bigint],
  pk: [bigint, bigint],
  gamma: [bigint, bigint],
  v: [bigint, bigint],
  uWitness: string,
): bigint {
  // keccak256(abi.encodePacked(2, hash, pk, gamma, v, uWitness))
  const uWitnessBytes = hexToBytes(uWitness.slice(2));
  return BigInt(
    `0x${bytesToHex(
      nobleKeccak256(
        concatBytes(
          pad32(SCALAR_FROM_CURVE_POINTS_HASH_PREFIX),
          pad32(hash[0]),
          pad32(hash[1]),
          pad32(pk[0]),
          pad32(pk[1]),
          pad32(gamma[0]),
          pad32(gamma[1]),
          pad32(v[0]),
          pad32(v[1]),
          uWitnessBytes,
        ),
      ),
    )}`,
  );
}

// ── uWitness: address(uint160(keccak256(abi.encodePacked(u)))) ──────────

function uToWitness(point: { x: bigint; y: bigint }): string {
  const hashBytes = nobleKeccak256(concat([pad32(point.x), pad32(point.y)]));
  const hashHex = bytesToHex(hashBytes);
  // Lower 20 bytes (160 bits) → bytes 12..31 of the 32-byte hash
  return `0x${hashHex.slice(24, 64)}`;
}

// ── ECVRF Proof struct (VRF.sol) ─────────────────────────────────────────

export interface Proof {
  pk: [bigint, bigint];
  gamma: [bigint, bigint];
  c: bigint;
  s: bigint;
  seed: bigint;
  uWitness: string;
  cGammaWitness: [bigint, bigint];
  sHashWitness: [bigint, bigint];
  zInv: bigint;
}

/**
 * Scalar multiply via @noble/curves, returning affine {x, y}.
 * Wraps the ProjectivePoint API consistently across the prover.
 */
function pointMul(px: bigint, py: bigint, scalarK: bigint): { x: bigint; y: bigint } {
  const k = mod(scalarK, N);
  if (k === 0n) return { x: 0n, y: 0n };
  // (0,0) is not a valid secp256k1 point; treat as infinity.
  if (px === 0n && py === 0n) return { x: 0n, y: 0n };
  const pt = new secp256k1.ProjectivePoint(px, py, 1n);
  const result = pt.multiplyUnsafe(k);
  return { x: result.x as bigint, y: result.y as bigint };
}

/**
 * Generate a valid ECVRF proof for (seedInput, privateKey).
 *
 * @param seedInput  — uint256(reqHash), the ECVRF input per S3.
 * @param privateKey — 32-byte secp256k1 secret key as `0x...`.
 * @returns Proof consumable by VRFCoordinator.fulfillRandomSeed().
 */
export function prove(seedInput: bigint, privateKey: `0x${string}`): Proof {
  const sk = mod(BigInt(`0x${privateKey.slice(2)}`), N);

  // 1. pk = sk * G (generator point)
  const Gx = secp256k1.ProjectivePoint.BASE.x as bigint;
  const Gy = secp256k1.ProjectivePoint.BASE.y as bigint;
  const pk = pointMul(Gx, Gy, sk);

  // 2. H = hashToCurve(pk, seedInput) — VRF.sol's hashToCurve, not @noble's
  const h = hashToCurve([pk.x, pk.y], seedInput);

  // 3. gamma = sk * H
  const gammaPt = pointMul(h[0], h[1], sk); // {x, y} from @noble
  const gamma: [bigint, bigint] = [gammaPt.x, gammaPt.y];

  // 4. Find nonce s.t. c*gamma and s*H have different x (verifier rejects equal x)
  for (let nonce = 1n; nonce <= MAX_PROOF_NONCE_ATTEMPTS; nonce++) {
    // u = nonce * G
    const uPoint = pointMul(Gx, Gy, nonce);
    const uWitness = uToWitness(uPoint);

    // v = nonce * H
    const vPoint = pointMul(h[0], h[1], nonce);
    const v: [bigint, bigint] = [vPoint.x, vPoint.y];

    // c = scalarFromCurvePoints(H, pk, gamma, v, uWitness)
    // Matches Solidity: keccak256(abi.encodePacked(2, hash, pk, gamma, v, uWitness))
    const c = scalarFromCurvePoints(h, [pk.x, pk.y], gamma, v, uWitness);

    // s = (nonce - sk*c) mod N
    const s = mod(nonce - mod(sk * c, N), N);

    // cGammaWitness = c * gamma
    const cGammaPoint = pointMul(gamma[0], gamma[1], c);

    // sHashWitness = s * H
    const sHashPoint = pointMul(h[0], h[1], s);

    // Reject equal x (verifier's require in linearCombination)
    if (cGammaPoint.x !== sHashPoint.x) {
      const proj = projectiveECAdd(cGammaPoint.x, cGammaPoint.y, sHashPoint.x, sHashPoint.y);
      const zInv = fInv(proj.sz);

      return {
        pk: [pk.x, pk.y],
        gamma,
        c,
        s,
        seed: seedInput,
        uWitness,
        cGammaWitness: [cGammaPoint.x, cGammaPoint.y],
        sHashWitness: [sHashPoint.x, sHashPoint.y],
        zInv,
      };
    }
  }

  throw new Error('vrf: proof nonce search exhausted after 256 attempts');
}

/**
 * Derive the VRF output (random seed) from a proof's gamma.
 * VRF.sol: output = uint256(keccak256(abi.encode(VRF_RANDOM_OUTPUT_HASH_PREFIX, gamma)))
 */
export function deriveOutput(gamma: [bigint, bigint]): bigint {
  return BigInt(
    `0x${bytesToHex(
      nobleKeccak256(
        concat([pad32(VRF_RANDOM_OUTPUT_HASH_PREFIX), pad32(gamma[0]), pad32(gamma[1])]),
      ),
    )}`,
  );
}
