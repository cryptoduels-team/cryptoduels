// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {VRF} from "../../contracts/vendor/VRF.sol";

/**
 * @title ProofBuilder
 * @notice Test-only ECVRF proof generator. Matches verifyVRFProof exactly:
 *         the verifier checks u = c*pk + s*B (witnessed by uWitness), recomputes
 *         H = hashToCurve(pk, seedInput), derives v = c*gamma + s*H, and requires
 *         c == keccak(2, H, pk, gamma, v, uWitness). With s = nonce - sk*c,
 *         u = nonce*B and v = nonce*H satisfy both equations for any c, so the
 *         proof is constructed in that order.
 * @dev Scalar arithmetic (s, nonce) is mod N — the group order; point
 *      coordinates are mod P — the field prime. Mixing them is the classic
 *      secp256k1 test bug and makes every derived point leave the curve.
 */
contract ProofBuilder is VRF {
    uint256 private constant GX = 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798;
    uint256 private constant GY = 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8;
    uint256 private constant N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
    uint256 private constant P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F;

    function buildPk(uint256 sk) external pure returns (uint256[2] memory) {
        return _mul([GX, GY], sk);
    }

    function build(uint256 sk, uint256 seedInput) external view returns (VRF.Proof memory p) {
        uint256[2] memory pk = _mul([GX, GY], sk);
        uint256[2] memory h = hashToCurve(pk, seedInput);
        p.pk = pk;
        p.gamma = _mul(h, sk);
        p.seed = seedInput;
        for (uint256 nonce = 1; nonce < 8; nonce++) {
            uint256[2] memory u = _mul([GX, GY], nonce);
            p.uWitness = address(uint160(uint256(keccak256(abi.encodePacked(u)))));
            uint256[2] memory v = _mul(h, nonce);
            p.c = uint256(
                keccak256(abi.encodePacked(SCALAR_FROM_CURVE_POINTS_HASH_PREFIX, h, pk, p.gamma, v, p.uWitness))
            );
            p.s = addmod(nonce, N - mulmod(sk, p.c, N), N);
            // Witnesses must be verified EC multiples with distinct x (the
            // verifier rejects equal x-coordinates) — otherwise retry.
            p.cGammaWitness = _mul(p.gamma, p.c);
            p.sHashWitness = _mul(h, p.s);
            if (p.cGammaWitness[0] != p.sHashWitness[0]) {
                // Take z from the verifier's own projectiveECAdd — its z is a
                // projective denominator (affine = x/z, y/z), NOT the jacobian
                // one this file's internal arithmetic uses. Mixing conventions
                // makes the verifier reject invZ.
                (,, uint256 sz) =
                    projectiveECAdd(p.cGammaWitness[0], p.cGammaWitness[1], p.sHashWitness[0], p.sHashWitness[1]);
                p.zInv = _inv(sz);
                return p;
            }
        }
        revert("no usable nonce");
    }

    function expectedOutput(uint256 sk, uint256 seedInput) external view returns (uint256) {
        uint256[2] memory gamma = _mul(hashToCurve(_mul([GX, GY], sk), seedInput), sk);
        return uint256(keccak256(abi.encode(VRF_RANDOM_OUTPUT_HASH_PREFIX, gamma)));
    }

    // ── secp256k1 arithmetic — jacobian double-and-add, mod P (test-only) ──

    function _mul(uint256[2] memory p, uint256 k) private pure returns (uint256[2] memory) {
        uint256[3] memory r; // jacobian identity
        uint256[3] memory q = [p[0], p[1], uint256(1)];
        while (k != 0) {
            if (k & 1 == 1) r = _jAdd(r, q);
            q = _jDouble(q);
            k >>= 1;
        }
        if (r[2] == 0) return [uint256(0), uint256(0)];
        uint256 zInv = _inv(r[2]);
        uint256 zInvSq = mulmod(zInv, zInv, P);
        return [mulmod(r[0], zInvSq, P), mulmod(r[1], mulmod(zInvSq, zInv, P), P)];
    }

    function _jAdd(uint256[3] memory a, uint256[3] memory b) private pure returns (uint256[3] memory) {
        if (a[2] == 0) return b;
        if (b[2] == 0) return a;
        uint256 z1z1 = mulmod(a[2], a[2], P);
        uint256 z2z2 = mulmod(b[2], b[2], P);
        uint256 u1 = mulmod(a[0], z2z2, P);
        uint256 u2 = mulmod(b[0], z1z1, P);
        uint256 s1 = mulmod(a[1], mulmod(z2z2, b[2], P), P);
        uint256 s2 = mulmod(b[1], mulmod(z1z1, a[2], P), P);
        if (u1 == u2) {
            if (s1 != s2) return [uint256(0), uint256(0), uint256(0)];
            return _jDouble(a);
        }
        uint256 h = addmod(u2, P - u1, P);
        uint256 i = mulmod(addmod(h, h, P), addmod(h, h, P), P);
        uint256 j = mulmod(h, i, P);
        uint256 r2 = addmod(addmod(s2, P - s1, P), addmod(s2, P - s1, P), P);
        uint256 v = mulmod(u1, i, P);
        uint256 x3 = addmod(mulmod(r2, r2, P), P - addmod(j, mulmod(v, 2, P), P), P);
        uint256 y3 = mulmod(r2, addmod(v, P - x3, P), P);
        y3 = addmod(y3, P - mulmod(s1, mulmod(j, 2, P), P), P);
        // Renes–Costello (add-2007-bl): with r = 2(S2−S1), Z3 pairs as
        // ((Z1+Z2)² − Z1² − Z2²)·H = 2·Z1·Z2·H. Dropping the 2 descales the
        // projective point and the affine conversion lands off-curve.
        uint256 z3 = mulmod(mulmod(mulmod(2, a[2], P), b[2], P), h, P);
        return [x3, y3, z3];
    }

    function _jDouble(uint256[3] memory a) private pure returns (uint256[3] memory) {
        if (a[2] == 0 || a[1] == 0) return [uint256(0), uint256(0), uint256(0)];
        uint256 ySq = mulmod(a[1], a[1], P);
        uint256 s = mulmod(mulmod(4, a[0], P), ySq, P);
        uint256 zSq = mulmod(a[2], a[2], P);
        // secp256k1 has a = 0: M = 3X². The a = -3 shortcut (adding Z⁴) is
        // wrong on this curve and silently produces off-curve points.
        uint256 m = mulmod(3, mulmod(a[0], a[0], P), P);
        uint256 x3 = addmod(mulmod(m, m, P), P - addmod(s, s, P), P);
        uint256 y3 = addmod(mulmod(m, addmod(s, P - x3, P), P), P - mulmod(mulmod(8, ySq, P), ySq, P), P);
        uint256 z3 = mulmod(mulmod(2, a[1], P), a[2], P);
        return [x3, y3, z3];
    }

    /// Field inverse mod P (Fermat: a^(P-2)).
    function _inv(uint256 a) private pure returns (uint256) {
        uint256 r = 1;
        uint256 b = a;
        uint256 e = P - 2;
        while (e != 0) {
            if (e & 1 == 1) r = mulmod(r, b, P);
            b = mulmod(b, b, P);
            e >>= 1;
        }
        return r;
    }
}
