/**
 * Cross-validation: TS prover ≡ Solidity verifier (end-to-end).
 *
 * Proves that proofs produced by the TypeScript ECVRF prover match
 * the on-chain VRFCoordinator verifier (VRF.sol).
 *
 * Due to tsconfig boundaries, the prover is inlined from
 * apps/worker/src/vrf/prover.ts (canonical source).
 *
 * Run: pnpm --filter contracts test -- VRFCoordinatorProver
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { network } from 'hardhat';
import { encodeEventTopics, getContract, parseUnits } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  MockConsumer as Artifact_MockConsumer,
  VRFCoordinator as Artifact_VRFCoordinator,
} from '../generated/artifacts/index.js';

// ── Curve constants — VRF.sol ───────────────────────────────────────────────

const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const HASH_TO_CURVE_HASH_PREFIX = 1n;
const SCALAR_FROM_CURVE_POINTS_HASH_PREFIX = 2n;
const VRF_RANDOM_OUTPUT_HASH_PREFIX = 3n;

// ── Field arithmetic (mod P) ─────────────────────────────────────────────

function mod(a: bigint, m: bigint): bigint {
  return ((a % m) + m) % m;
}

function fAdd(a: bigint, b: bigint): bigint {
  return (a + b) % P;
}
function fSub(a: bigint, b: bigint): bigint {
  return (a - b + P) % P;
}
function fMul(a: bigint, b: bigint): bigint {
  return (a * b) % P;
}
function fInv(a: bigint): bigint {
  let base = a % P,
    exp = P - 2n,
    r = 1n;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % P;
    base = (base * base) % P;
    exp >>= 1n;
  }
  return r;
}

function pad32(v: bigint): Uint8Array {
  return hexToBytes(v.toString(16).padStart(64, '0'));
}

// ── VRF.sol: hashToCurve ──────────────────────────────────────────────────

function fieldHash(b: Uint8Array): bigint {
  let x = BigInt(`0x${bytesToHex(keccak_256(b))}`);
  while (x >= P) x = BigInt(`0x${bytesToHex(keccak_256(pad32(x)))}`);
  return x;
}

function newCandidatePoint(b: Uint8Array): [bigint, bigint] {
  const x = fieldHash(b);
  const y2 = fAdd(fMul(fMul(x, x), x), 7n);
  let base = y2,
    exp = (P + 1n) >> 2n,
    result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = fMul(result, base);
    base = fMul(base, base);
    exp >>= 1n;
  }
  const y = result;
  if (mod(y, 2n) === 1n) return [x, fSub(P, y)];
  return [x, y];
}

function isOnCurve(p: [bigint, bigint]): boolean {
  if (p[0] >= P || p[1] >= P) return false;
  return fAdd(fMul(fMul(p[0], p[0]), p[0]), 7n) === fMul(p[1], p[1]);
}

function hashToCurve(pk: [bigint, bigint], input: bigint): [bigint, bigint] {
  let rv = newCandidatePoint(
    concatBytes([pad32(HASH_TO_CURVE_HASH_PREFIX), pad32(pk[0]), pad32(pk[1]), pad32(input)]),
  );
  while (!isOnCurve(rv)) rv = newCandidatePoint(pad32(rv[0]));
  return rv;
}

// ── VRF.sol: projectiveECAdd (lines 347–410) ──────────────────────────────

interface ProjAdd {
  sx: bigint;
  sy: bigint;
  sz: bigint;
}

function projectiveECAdd(px: bigint, py: bigint, qx: bigint, qy: bigint): ProjAdd {
  const z1 = 1n,
    z2 = 1n;
  const lx = fAdd(qy, fSub(P, py)),
    lz = fAdd(qx, fSub(P, px));
  let sx = fMul(lx, lx),
    dx = fMul(lz, lz);
  sx = fAdd(sx, fSub(P, fMul(px, fMul(z1, dx))));
  dx = fMul(dx, z1);
  sx = fAdd(sx, fSub(P, fMul(qx, dx)));
  dx = fMul(dx, z2);
  {
    let sy = fAdd(fMul(dx, px), fMul(fSub(P, sx), z1));
    let dy = fMul(z1, dx);
    sy = fMul(sy, lx);
    dy = fMul(dy, lz);
    sy = fAdd(fMul(z1, sy), fMul(fSub(P, py), dy));
    dy = fMul(dy, z1);
    if (dx !== dy) {
      sx = fMul(sx, dy);
      sy = fMul(sy, dx);
      return { sx, sy, sz: fMul(dx, dy) };
    }
    return { sx, sy, sz: dx };
  }
}

// ── VRF.sol: scalarFromCurvePoints ────────────────────────────────────────

function scalarFromCurvePoints(
  hash: [bigint, bigint],
  pk: [bigint, bigint],
  gamma: [bigint, bigint],
  v: [bigint, bigint],
  uWitness: string,
): bigint {
  return BigInt(
    `0x${bytesToHex(
      keccak_256(
        concatBytes([
          pad32(SCALAR_FROM_CURVE_POINTS_HASH_PREFIX),
          pad32(hash[0]),
          pad32(hash[1]),
          pad32(pk[0]),
          pad32(pk[1]),
          pad32(gamma[0]),
          pad32(gamma[1]),
          pad32(v[0]),
          pad32(v[1]),
          hexToBytes(uWitness.slice(2)),
        ]),
      ),
    )}`,
  );
}

// ── secp256k1 scalar multiplication (double-and-add, Jacobian → affine) ──

function geMul(px: bigint, py: bigint, scalarK: bigint): { x: bigint; y: bigint } {
  const k = mod(scalarK, N);
  if (k === 0n) return { x: 0n, y: 0n };
  if (px === 0n && py === 0n) return { x: 0n, y: 0n };

  // @noble/curves secp256k1 — imported at module top (ESM).
  const pt = new secp256k1.ProjectivePoint(px, py, 1n);
  const r = pt.multiplyUnsafe(k);
  return { x: r.x as bigint, y: r.y as bigint };
}

// ── uWitness helper ───────────────────────────────────────────────────────

function uToWitness(x: bigint, y: bigint): string {
  const h = bytesToHex(keccak_256(concatBytes([pad32(x), pad32(y)])));
  return `0x${h.slice(24, 64)}`;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function concatBytes(arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

// ── ECVRF Prover (mirrors apps/worker/src/vrf/prover.ts) ─────────────────

interface Proof {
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

function prove(seedInput: bigint, privateKey: `0x${string}`): Proof {
  const sk = mod(BigInt(`0x${privateKey.slice(2)}`), N);

  const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
  const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

  // pk = sk * G
  const pk = geMul(GX, GY, sk);

  // H = hashToCurve(pk, seedInput)
  const h = hashToCurve([pk.x, pk.y], seedInput);

  // gamma = sk * H
  const gammaPt = geMul(h[0], h[1], sk);
  const gamma: [bigint, bigint] = [gammaPt.x, gammaPt.y];

  // Find nonce: cGammaWitness.x ≠ sHashWitness.x
  for (let nonce = 1n; ; nonce++) {
    const u = geMul(GX, GY, nonce);
    const uWitness = uToWitness(u.x, u.y);
    const vPt = geMul(h[0], h[1], nonce);
    const v: [bigint, bigint] = [vPt.x, vPt.y];

    const c = scalarFromCurvePoints(h, [pk.x, pk.y], gamma, v, uWitness);
    const s = mod(nonce - mod(sk * c, N), N);

    const cGPt = geMul(gamma[0], gamma[1], c);
    const sHPt = geMul(h[0], h[1], s);

    if (cGPt.x !== sHPt.x) {
      const proj = projectiveECAdd(cGPt.x, cGPt.y, sHPt.x, sHPt.y);
      const zInv = fInv(proj.sz);
      return {
        pk: [pk.x, pk.y],
        gamma,
        c,
        s,
        seed: seedInput,
        uWitness,
        cGammaWitness: [cGPt.x, cGPt.y],
        sHashWitness: [sHPt.x, sHPt.y],
        zInv,
      };
    }
  }
}

function deriveOutput(gamma: [bigint, bigint]): bigint {
  return BigInt(
    `0x${bytesToHex(
      keccak_256(
        concatBytes([pad32(VRF_RANDOM_OUTPUT_HASH_PREFIX), pad32(gamma[0]), pad32(gamma[1])]),
      ),
    )}`,
  );
}

// ── End-to-end test ────────────────────────────────────────────────────────

describe('TS prover ≡ Solidity verifier (end-to-end)', () => {
  it('fulfillRandomSeed accepts a TS-prover proof and delivers keccak(3, gamma)', async () => {
    const { viem } = await network.create();
    const publicClient = await viem.getPublicClient();
    const _testClient = await viem.getTestClient();
    const [owner, fulfiller] = await viem.getWalletClients();

    // Deploy VRFCoordinator
    const coordDeploy = await viem.deployContract('VRFCoordinator', [owner.account.address]);
    const coordinator = getContract({
      abi: Artifact_VRFCoordinator.abi,
      address: coordDeploy.address,
      client: { public: publicClient, wallet: owner },
    });

    // Generate oracle keypair with viem
    const sk = generatePrivateKey();
    const account = privateKeyToAccount(sk);
    const pkX = BigInt(`0x${account.publicKey.slice(4, 68)}`);
    const pkY = BigInt(`0x${account.publicKey.slice(68, 132)}`);
    await owner.writeContract({
      address: coordinator.address,
      abi: Artifact_VRFCoordinator.abi,
      functionName: 'setOracleKey',
      args: [[pkX, pkY]],
    });

    // Deploy MockConsumer
    const consDeploy = await viem.deployContract('MockConsumer');
    const consumer = getContract({
      abi: Artifact_MockConsumer.abi,
      address: consDeploy.address,
      client: { public: publicClient, wallet: owner },
    });
    await owner.writeContract({
      address: consumer.address,
      abi: Artifact_MockConsumer.abi,
      functionName: 'setCoordinator',
      args: [coordinator.address],
    });

    // Fund consumer for fee
    const fee = parseUnits('0.02', 18);
    // Fund consumer: send RON from the deployer wallet to the consumer contract
    const [deployer] = await viem.getWalletClients();
    await deployer.sendTransaction({
      to: consDeploy.address,
      value: fee,
    });

    // Request randomness
    const rssTx = await consumer.write.requestRandomSeed(
      [200_000n, 1n, consumer.address, owner.account.address],
      { value: fee },
    );
    const rssReceipt = await publicClient.waitForTransactionReceipt({ hash: rssTx });

    // Extract reqHash from event
    const rssTopic = encodeEventTopics({
      abi: Artifact_VRFCoordinator.abi,
      eventName: 'RandomSeedRequested',
    });
    const rssLog = rssReceipt.logs.find(
      (l) => (l as { topics?: string[] })?.topics?.[0] === rssTopic[0],
    ) as { topics: string[] };
    const reqHash = rssLog.topics[1] as `0x${string}`;

    // Produce proof with TS prover
    const proof = prove(BigInt(reqHash), sk);

    // Fulfill
    const fulfillTx = await fulfiller.writeContract({
      address: coordinator.address,
      abi: Artifact_VRFCoordinator.abi,
      functionName: 'fulfillRandomSeed',
      args: [
        {
          pk: proof.pk,
          gamma: proof.gamma,
          c: proof.c,
          s: proof.s,
          seed: proof.seed,
          uWitness: proof.uWitness as `0x${string}`,
          cGammaWitness: proof.cGammaWitness,
          sHashWitness: proof.sHashWitness,
          zInv: proof.zInv,
        },
        reqHash,
      ],
    });

    const fulfillReceipt = await publicClient.waitForTransactionReceipt({ hash: fulfillTx });

    // Verify: on-chain seed = keccak(3, gamma)
    const expectedSeed = deriveOutput(proof.gamma);
    const stored = await coordinator.read.getRequest([reqHash]);

    assert.equal(
      stored.seed.toString(),
      expectedSeed.toString(),
      'on-chain seed must equal keccak(3, gamma) from TS prover',
    );

    // Verify: RandomSeedFulfilled event emitted
    const rsfTopic = encodeEventTopics({
      abi: Artifact_VRFCoordinator.abi,
      eventName: 'RandomSeedFulfilled',
    });
    assert.ok(
      fulfillReceipt.logs.some((l) => (l as { topics?: string[] })?.topics?.[0] === rsfTopic[0]),
      'RandomSeedFulfilled event must be present',
    );

    // Verify: consumer received the seed
    const lHash = (await consumer.read.latestReqHash()) as string;
    const lSeed = (await consumer.read.latestSeed()) as bigint;
    assert.equal(lHash, reqHash, 'consumer received correct reqHash');
    assert.equal(lSeed.toString(), expectedSeed.toString(), 'consumer received correct seed');

    console.log(
      JSON.stringify({
        event: 'TS prover ≡ Solidity verifier',
        coordinator: coordinator.address,
        reqHash,
        seed: stored.seed.toString(16),
        expectedSeed: expectedSeed.toString(16),
      }),
    );
  });
});
