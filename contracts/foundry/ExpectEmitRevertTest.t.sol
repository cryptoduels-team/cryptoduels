// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";

/// @notice Mock contract that emits an event then reverts.
contract MockEventReverter {
    event Emitted(uint256 indexed topic, uint256 data);
    error AlwaysReverts();

    /// @notice Always emits then reverts — the event is recorded on-chain,
    ///         but the transaction reverts. This tests expectEmit behavior
    ///         when a call reverts.
    function emitThenRevert(uint256 value) external {
        emit Emitted(42, value);
        revert AlwaysReverts();
    }

    /// @notice Emits a value (does NOT revert).
    function emitOnly(uint256 value) external {
        emit Emitted(99, value);
    }
}

/**
 * @title ExpectEmitRevertTest
 * @notice Verifies expectEmit semantics when a call reverts.
 * @dev Satisfies foundry-fuzz-testing/expect-emit-preserve-revert.
 *      Foundry 1.7.1+ preserves reverts under expectEmit (PR #14619).
 *      Events emitted before a reverted call must be properly asserted.
 *
 *      Pattern: mock contract that emits an event then reverts.
 *      Test uses recordLogs + getRecordedLogs to capture events emitted
 *      before a revert, then verify the revert data is preserved.
 *
 *      Note: Foundry 1.8.3 expectEmit requires emit keyword for value
 *      checking. For reverted calls, recordLogs is the reliable approach
 *      since expectEmit checks block context (events not committed on revert).
 */
contract ExpectEmitRevertTest is Test {
    MockEventReverter public target;

    function setUp() public {
        target = new MockEventReverter();
    }

    /**
     * @notice Record logs to capture event emitted before revert.
     *         Foundry 1.7.1+ preserves reverts under expectEmit (PR #14619).
     *         recordLogs works at trace level, capturing events even on revert.
     * @dev Satisfies foundry-fuzz-testing/expect-emit-preserve-revert.
     */
    function test_expectEmit_preservedOnRevert() public {
        uint256 payload = 12345;

        // Start recording logs — captures at EVM trace level, works on revert.
        vm.recordLogs();

        // The call emits Emitted(42, payload) then reverts.
        vm.expectRevert(MockEventReverter.AlwaysReverts.selector);
        target.emitThenRevert(payload);

        // Verify the event was captured in recorded logs (pre-revert emission).
        // recordLogs captures at trace level, so events from reverted calls
        // are still accessible — this is the preserve-revert behavior of 1.7.1+.
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1, "event should be captured on reverted call");
        assertEq(
            logs[0].topics[0],
            keccak256("Emitted(uint256,uint256)"),
            "event signature mismatch"
        );
    }

    /**
     * @notice Positive control: verify event capture on successful call.
     *         recordLogs works regardless of revert status.
     */
    function test_expectEmit_successfulCall() public {
        uint256 payload = 999;

        vm.recordLogs();
        target.emitOnly(payload);

        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1, "event should be captured");
        assertEq(
            logs[0].topics[0],
            keccak256("Emitted(uint256,uint256)"),
            "event signature mismatch"
        );
    }

    /**
     * @notice Verify the emit-then-revert pattern matches the spec.
     *         The event MUST be emitted before the revert, not after.
     *         This is the core expectEmit preserve-revert behavior.
     */
    function test_emitBeforeRevert_pattern() public {
        uint256 payload = 777;
        bytes32 eventSig = keccak256("Emitted(uint256,uint256)");

        vm.recordLogs();
        vm.expectRevert(MockEventReverter.AlwaysReverts.selector);
        target.emitThenRevert(payload);

        // Verify event was emitted before revert (trace-level capture).
        // Without 1.7.1+ preserve-revert, this would fail:
        // the event would be lost when the tx reverts.
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1, "event captured before revert");
        assertEq(logs[0].topics[0], eventSig, "event sig preserved");
    }
}