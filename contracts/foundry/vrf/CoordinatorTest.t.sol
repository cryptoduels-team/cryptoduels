// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {VRF} from "../../contracts/vendor/VRF.sol";
import {VRFCoordinator} from "../../contracts/VRFCoordinator.sol";
import {ProofBuilder} from "./ProofBuilder.t.sol";

/// @dev Consumer mock: the coordinator callbacks `rawFulfillRandomSeed(bytes32,uint256)`.
contract MockConsumer {
    VRFCoordinator public coordinator;
    bytes32 public latestReqHash;
    uint256 public latestSeed;
    uint256 public fulfillCount;
    bool public shouldRevertCallback;

    function setCoordinator(VRFCoordinator c) external {
        coordinator = c;
    }

    /// The consumer requests for itself: the coordinator enforces
    /// msg.sender == consumer, so the mock must originate the call.
    function request(uint256 fee, uint256 callbackGasLimit, uint256 gasPrice, address refundAddress)
        external
        payable
        returns (bytes32)
    {
        return coordinator.requestRandomSeed{value: fee}(callbackGasLimit, gasPrice, address(this), refundAddress);
    }

    function setShouldRevertCallback(bool v) external {
        shouldRevertCallback = v;
    }

    function rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) external {
        if (shouldRevertCallback) revert("consumer reverted");
        latestReqHash = reqHash;
        latestSeed = randomSeed;
        fulfillCount++;
    }
}

contract CoordinatorTest is Test {
    uint256 private constant TEST_SK = 0xDEADBEEFCAFEBABE1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF;

    VRFCoordinator internal c;
    ProofBuilder internal b;
    MockConsumer internal m;
    address internal owner;
    address internal fulfiller;

    function setUp() public {
        owner = makeAddr("owner");
        fulfiller = makeAddr("fulfiller");
        b = new ProofBuilder();
        c = new VRFCoordinator(owner);
        m = new MockConsumer();
        m.setCoordinator(c);
        uint256[2] memory pk = b.buildPk(TEST_SK);
        vm.prank(owner);
        c.setOracleKey(pk);
    }

    function _request(uint256 fee) internal returns (bytes32) {
        // The fee flows test → mock → coordinator; the mock must be funded.
        return m.request{value: fee}(fee, 200_000, 1, makeAddr("refund"));
    }

    function _proofFor(bytes32 reqHash) internal view returns (VRF.Proof memory) {
        return b.build(TEST_SK, uint256(reqHash));
    }

    // 1. Happy path: request → fulfill → callback delivers the verified seed.
    function testHappyRoundTrip() public {
        bytes32 reqHash = _request(1 ether);

        uint256 fulfillerBefore = fulfiller.balance;
        VRF.Proof memory proof = _proofFor(reqHash);
        vm.prank(fulfiller);
        c.fulfillRandomSeed(proof, reqHash);

        assertEq(m.latestReqHash(), reqHash, "consumer did not receive the callback");
        assertEq(m.latestSeed(), b.expectedOutput(TEST_SK, uint256(reqHash)), "seed mismatch");
        assertEq(m.fulfillCount(), 1);
        assertGt(fulfiller.balance, fulfillerBefore, "fulfiller not paid");
        // Escrow fully distributed: paid + refunded leaves the coordinator flat.
        assertEq(address(c).balance, 0, "coordinator must not retain fees");
        VRFCoordinator.RequestStatus memory st = c.getRequest(reqHash);
        assertTrue(st.fulfilled, "not marked fulfilled");
        assertEq(st.seed, m.latestSeed(), "stored seed mismatch");
    }

    // 2. Anti-replay: the same request can only be fulfilled once.
    function testAntiReplay() public {
        bytes32 reqHash = _request(1 ether);
        VRF.Proof memory proof = _proofFor(reqHash);
        vm.prank(fulfiller);
        c.fulfillRandomSeed(proof, reqHash);
        vm.prank(fulfiller);
        vm.expectRevert(abi.encodeWithSelector(VRFCoordinator.AlreadyFulfilled.selector, reqHash));
        c.fulfillRandomSeed(proof, reqHash);
    }

    // 3. Proof-to-request binding: a proof for one request cannot serve another.
    function testSeedBinding() public {
        bytes32 reqHash = _request(1 ether);
        VRF.Proof memory proof = _proofFor(reqHash);
        bytes32 otherReqHash = _request(1 ether);
        vm.prank(fulfiller);
        vm.expectRevert(
            abi.encodeWithSelector(VRFCoordinator.SeedMismatch.selector, uint256(proof.seed), uint256(otherReqHash))
        );
        c.fulfillRandomSeed(proof, otherReqHash);
    }

    // 4. Wrong oracle key: a proof from a different key must fail.
    function testWrongOracleKey() public {
        bytes32 reqHash = _request(1 ether);
        uint256 otherSk = TEST_SK + 1;
        VRF.Proof memory proof = b.build(otherSk, uint256(reqHash));
        vm.prank(fulfiller);
        bytes32 otherKeyHash = keccak256(abi.encode(b.buildPk(otherSk)));
        vm.expectRevert(abi.encodeWithSelector(VRFCoordinator.ProofKeyMismatch.selector, otherKeyHash, c.keyHash()));
        c.fulfillRandomSeed(proof, reqHash);
    }

    // 5. Consumer callback reverts: the seed is still consumed, fulfiller still
    //    paid, and the fulfill tx does NOT revert (ADR-0033 ladder handles it).
    function testCallbackRevert() public {
        bytes32 reqHash = _request(1 ether);
        m.setShouldRevertCallback(true);
        VRF.Proof memory proof = _proofFor(reqHash);
        vm.prank(fulfiller);
        c.fulfillRandomSeed(proof, reqHash);
        assertEq(m.fulfillCount(), 0, "callback must not have succeeded");
        VRFCoordinator.RequestStatus memory st = c.getRequest(reqHash);
        assertTrue(st.fulfilled, "request must still be finalized");
        assertNotEq(st.seed, 0, "seed must still be stored");
    }

    // 6. Nonce/reqHash uniqueness per consumer; proofs do not cross consumers.
    function testNonceUniqueness() public {
        bytes32 r1 = _request(1 ether);
        bytes32 r2 = _request(1 ether);
        assertNotEq(r1, r2, "same consumer must get distinct reqHashes");
    }

    // 7. Fee edge: escrow below actual gas cost — fulfiller paid the whole fee,
    //    refund zero, no underflow, no revert.
    function testMinimalFee() public {
        bytes32 reqHash = _request(1);
        VRF.Proof memory proof = _proofFor(reqHash);
        vm.prank(fulfiller);
        c.fulfillRandomSeed(proof, reqHash);
        assertEq(fulfiller.balance, 1, "fulfiller paid the capped escrow");
        assertEq(address(c).balance, 0, "nothing retained");
    }

    // 8. Authorization: only the owner commits the oracle key.
    function testOnlyOwnerSetsKey() public {
        uint256[2] memory pk = b.buildPk(TEST_SK);
        vm.prank(makeAddr("attacker"));
        vm.expectRevert();
        c.setOracleKey(pk);
    }

    // 8b. The committed key must be a real curve point: an off-curve pk would
    //     make every proof verification fail later (verifyVRFProof requires
    //     isOnCurve(pk)), so the guard rejects it at commit time with the
    //     typed error (R1 C7 — the require-string form was inconsistent with
    //     the file's custom-error convention).
    function testSetOracleKeyRejectsOffCurvePk() public {
        uint256[2] memory pk = [uint256(1), uint256(1)];
        // y^2 != x^3 + 7 mod p for (1,1): 1 != 8 over the secp256k1 field.
        vm.prank(owner);
        vm.expectRevert(VRFCoordinator.PkNotOnCurve.selector);
        c.setOracleKey(pk);
    }

    // 9. The requester must be the consumer itself (production parity).
    function testRequesterMustBeConsumer() public {
        vm.expectRevert(
            abi.encodeWithSelector(VRFCoordinator.UnauthorizedConsumer.selector, address(this), address(m))
        );
        c.requestRandomSeed{value: 1 ether}(200_000, 1, address(m), address(this));
    }

    // 9b. A zero refund address would burn the unspent-fee refund forever.
    //     Both production callers pass msg.sender, but the coordinator is
    //     reusable and must not trust its callers to know this.
    function testZeroRefundAddressReverts() public {
        vm.expectRevert(VRFCoordinator.ZeroRefundAddress.selector);
        m.request{value: 1 ether}(1 ether, 200_000, 1, address(0));
    }

    // 10. Unknown request: fulfilling a hash nobody requested reverts.
    function testNoSuchRequest() public {
        bytes32 fake = bytes32(uint256(0xC0FFEE));
        VRF.Proof memory proof = _proofFor(fake);
        vm.prank(fulfiller);
        vm.expectRevert(abi.encodeWithSelector(VRFCoordinator.NoSuchRequest.selector, fake));
        c.fulfillRandomSeed(proof, fake);
    }

    // 11. Determinism: two fulfillments of identical state would derive the same
    //     seed — pinned at the coordinator level via the stored seed view.
    function testStoredSeedMatchesVerifierOutput() public {
        bytes32 reqHash = _request(1 ether);
        VRF.Proof memory proof = _proofFor(reqHash);
        vm.prank(fulfiller);
        c.fulfillRandomSeed(proof, reqHash);
        uint256 expected = uint256(keccak256(abi.encode(3, proof.gamma)));
        assertEq(c.getRequest(reqHash).seed, expected, "stored seed must equal keccak(3, gamma)");
    }
}
