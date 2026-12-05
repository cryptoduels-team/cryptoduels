// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {VRF} from "../../contracts/vendor/VRF.sol";

/**
 * @title Ronin mainnet VRF proof — gating test for ADR-0034
 * @notice Proves that the vendored ECVRF verifier accepts a REAL proof produced by
 *         Ronin's production oracle network, and derives the seed the network
 *         actually delivered. Without this, a self-operated coordinator would be
 *         built on an unverified assumption.
 *
 * Fixture, captured 2026-11-12 from mainnet:
 *   tx        0x5436dae15cb3c96aa7d5126157c15dcb075c348ef593fad2daec80f0c8528eda
 *   coordinator 0x16a62a921e7fec5bf867ff5c805b662db757b778 (proxy)
 *   impl        RoninVRFCoordinator 0x655264a20a23da85b616278e884a058cd164e277
 *   event      RandomSeedFulfilled → randomSeed 0x54b17009…14af1
 *
 * The proof fields are the first 13 words of that transaction's calldata
 * (`fulfillRandomSeed(Proof, RandomRequest)`), which is the exact tuple this
 * contract takes. Nothing here is recomputed or adjusted: the assertion is
 * "the deployed verifier, given the deployed oracle's proof, returns the seed
 * the chain delivered".
 */
contract RoninMainnetProofTest is Test, VRF {
    // Proof as published on mainnet — verbatim.
    uint256 private constant PK_X = 0x140e7a6e1c671bffd298f2dd27a8d3cdb6678264f9eb8b6ea3e9b4523a7635aa;
    uint256 private constant PK_Y = 0x784bc8995b6301a6be22909e2a14d65301f5d421efc1fb8bc38d7bad8d5d1735;
    uint256 private constant GAMMA_X = 0x60f043c616bfa82204350af516eaa1d4db170020823a5485c248f30c01b79dcd;
    uint256 private constant GAMMA_Y = 0xe494d8527bc167e3df61e1ecd39448bc1ddd0d39c8fd2a2c9a0a5650b7f59a84;
    uint256 private constant C = 0x483a2bb3e7b569e679b457ded698df7484298dc754eaca5c09180a7e87a5fe6d;
    uint256 private constant S = 0xd41087da7aa354a18a41624f5224b385a637b7132c6e9d7c5cbf892429d17b42;
    uint256 private constant SEED_INPUT = 0x9b719552ab5d959928fd2e53a9b1f280abdc9ec1880e6c18f820b65bd11cd6b6;
    address private constant U_WITNESS = 0x4EDC3107e817fDcac644E16EDd7333F383140430;
    uint256 private constant CGAMMA_X = 0x42bc549e1fd2707e6b422f4eea873a6926aaf064d7ea4bdd41bf864566b1b8bb;
    uint256 private constant CGAMMA_Y = 0xfa8d833215603c54e8a9e12668d7c69dae91106e5e5aac46a25ab59b6a49012c;
    uint256 private constant SHASH_X = 0x4b5f01024fd1788cf59bfc06868d1f98243e31fe5db6f147acfda459d0fe38f7;
    uint256 private constant SHASH_Y = 0x8884af237cbe61ef2963b95ee48ce5551c5f0976110609317b1a9ecfc63c7e6a;
    uint256 private constant Z_INV = 0xc7d3e517fe74fc8a534213e0aa05e5480a0babf0fd671dc418841b081ca070d0;

    /// @dev What the mainnet coordinator delivered for that request.
    uint256 private constant EXPECTED_SEED = 0x54b170096bb0b265783971c9824ca813082044b1e03089572420cc71e1314af1;

    function _proof() private pure returns (VRF.Proof memory p) {
        p.pk = [PK_X, PK_Y];
        p.gamma = [GAMMA_X, GAMMA_Y];
        p.c = C;
        p.s = S;
        p.seed = SEED_INPUT;
        p.uWitness = U_WITNESS;
        p.cGammaWitness = [CGAMMA_X, CGAMMA_Y];
        p.sHashWitness = [SHASH_X, SHASH_Y];
        p.zInv = Z_INV;
    }

    /// @notice The gating assertion: a real mainnet proof verifies and yields the
    ///         exact seed the production network delivered.
    function test_mainnetProof_verifiesAndYieldsDeliveredSeed() public view {
        uint256 seed = VRF.randomValueFromVRFProof(_proof(), SEED_INPUT);
        assertEq(seed, EXPECTED_SEED, "seed mismatch: the vendored verifier is not the one Ronin runs");
    }

    /// @notice Determinism: verification is pure, so the same proof cannot yield two
    ///         different seeds — the property a coordinator's idempotency relies on.
    function test_mainnetProof_isDeterministic() public view {
        uint256 first = VRF.randomValueFromVRFProof(_proof(), SEED_INPUT);
        uint256 second = VRF.randomValueFromVRFProof(_proof(), SEED_INPUT);
        assertEq(first, second, "verifier must be deterministic");
    }

    /// @notice Tampering with the delivered seed's inputs must fail closed: a
    ///         coordinator that accepted an altered proof would hand out an
    ///         attacker-chosen outcome.
    function test_tamperedProof_reverts() public {
        VRF.Proof memory p = _proof();
        p.gamma[0] = p.gamma[0] ^ 1;
        vm.expectRevert();
        VRF.randomValueFromVRFProof(p, SEED_INPUT);
    }

    /// @notice A different input seed with the same proof must also fail: the proof
    ///         commits to the request it answered, so it cannot be replayed onto a
    ///         different request (per-request anti-replay at the verifier level).
    function test_replayedOntoDifferentInput_reverts() public {
        vm.expectRevert();
        VRF.randomValueFromVRFProof(_proof(), SEED_INPUT + 1);
    }
}
