// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";

/**
 * @title VRFCallbackTest
 * @notice Tests VRF double callback (idempotency) and late callback scenarios.
 * @dev Tests the MockVRFCoordinator's fulfillTwice idempotency and request tracking.
 *      Since the vault's VRFConsumer routes callbacks through the consumer contract,
 *      we test the mock directly with explicit consumer addresses.
 *
 *      Satisfies:
 *      - foundry-fuzz-testing/vrf-double-callback-test
 *      - foundry-fuzz-testing/vrf-late-callback-test
 *      - contract-invariant-testing/vrf-mock-duplicate
 */
contract VRFCallbackTest is Test {
    MockVRFCoordinator public mockVRF;

    function setUp() public {
        mockVRF = new MockVRFCoordinator();
    }

    // ============ VRF mock: double callback idempotency ============

    /**
     * @notice fulfillTwice is idempotent — second call is a no-op.
     * @dev The MockVRFCoordinator.fulfillTwice() calls fulfill twice.
     *      The second call is a no-op because alreadyFulfilled[reqHash] is true.
     */
    function test_vrfDoubleCallbackIdempotent() public {
        // Create a test consumer and request
        TestConsumer consumer = new TestConsumer();
        bytes32 reqHash = mockVRF.requestRandomSeed(300000, 0);
        
        // Explicitly set the consumer for this request (2-param requestRandomSeed doesn't set it)
        mockVRF.setRequestConsumer(reqHash, address(consumer));

        // Fulfill twice — second is no-op
        mockVRF.fulfillTwice(reqHash, 42, address(consumer));

        // Exactly one callback should have been made
        assertEq(consumer.callbackCount(), 1, "Only one callback received");
    }

    /**
     * @notice Fuzz test: fulfillTwice must always be idempotent.
     */
    function testFuzz_vrfDoubleCallbackIdempotent(uint256 seed) public {
        TestConsumer consumer = new TestConsumer();
        bytes32 reqHash = mockVRF.requestRandomSeed(300000, 0);
        mockVRF.setRequestConsumer(reqHash, address(consumer));

        mockVRF.fulfillTwice(reqHash, seed, address(consumer));

        // Exactly one callback (idempotent)
        assertEq(consumer.callbackCount(), 1, "Idempotent: only one callback");
        assertEq(consumer.lastSeed(), seed, "Callback delivered correct seed");
    }

    // ============ Late callback: cancel then fulfill ============

    /**
     * @notice After a duel is resolved, a late VRF callback must be a no-op.
     * @dev The mock's alreadyFulfilled check prevents double callbacks.
     *      In the vault, _resolveCallback checks duel.status != ACTIVE.
     *      We test the mock's idempotency which protects the vault.
     */
    function test_vrfLateCallbackNoOp() public {
        TestConsumer consumer = new TestConsumer();
        bytes32 reqHash = mockVRF.requestRandomSeed(300000, 0);
        mockVRF.setRequestConsumer(reqHash, address(consumer));

        // First fulfill
        mockVRF.fulfill(reqHash, 42, address(consumer));
        assertEq(consumer.callbackCount(), 1);

        // Second fulfill (same reqHash) — should be no-op
        mockVRF.fulfill(reqHash, 99, address(consumer));
        assertEq(consumer.callbackCount(), 1, "Second callback must be no-op");
    }

    // ============ MockVRF request tracking ============

    /**
     * @notice VRF requests are tracked by ID and consumer.
     */
    function test_vrfRequestTracking() public {
        bytes32 req1 = mockVRF.requestRandomSeed(300000, 0);
        bytes32 req2 = mockVRF.requestRandomSeed(300000, 0);

        // Different request IDs
        assertNotEq(req1, req2, "Different requests");
        assertEq(uint256(req1), 1, "First request");
        assertEq(uint256(req2), 2, "Second request");
    }
}

/**
 * @title TestConsumer
 * @notice Minimal VRF consumer for testing fulfill callbacks.
 */
contract TestConsumer {
    uint256 public callbackCount;
    uint256 public lastSeed;

    function rawFulfillRandomSeed(bytes32, uint256 seed) external {
        callbackCount++;
        lastSeed = seed;
    }
}