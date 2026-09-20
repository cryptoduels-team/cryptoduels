// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

/**
 * @title FFITests
 * @notice Deterministic FFI tests using pure, offline `cast` computations.
 * @dev Satisfies foundry-fuzz-testing/ffi-typed-outputs.
 *      Foundry 1.8+ decodes FFI stdout into typed values (bytes32/bytes4/
 *      address/bytes) — no manual string parsing required. Every command here
 *      is a local deterministic computation, so the suite never depends on a
 *      running RPC endpoint or network state.
 *
 *      FFI is disabled globally in foundry.toml for CI safety; the file is
 *      excluded from the default profile via `skip` and runs with:
 *      `forge test --profile ffi --match-contract FFITests`
 */
contract FFITests is Test {
    /// @dev EIP-55 checksummed form of 0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed (EIP-55 spec example).
    string constant CHECKSUMMED = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";

    /**
     * @notice FFI returns the digest as a typed bytes32: hash "hello" via
     *         `cast keccak` and compare against Solidity's own keccak256.
     */
    function testFFI_keccak_typedOutput() public {
        string[] memory inputs = new string[](3);
        inputs[0] = "cast";
        inputs[1] = "keccak";
        inputs[2] = "hello";
        bytes memory result = vm.ffi(inputs);

        assertEq(result.length, 32, "typed FFI should emit a raw 32-byte digest");
        assertEq(bytes32(result), keccak256("hello"), "digest mismatch");
    }

    /**
     * @notice FFI computes the canonical ERC-20 Transfer event topic via
     *         `cast sig-event`. Typed output: full 32-byte event topic.
     */
    function testFFI_eventTopic_typedOutput() public {
        string[] memory inputs = new string[](3);
        inputs[0] = "cast";
        inputs[1] = "sig-event";
        inputs[2] = "Transfer(address,address,uint256)";
        bytes memory result = vm.ffi(inputs);

        assertEq(result.length, 32, "typed FFI should emit a raw 32-byte topic");
        bytes32 topic = bytes32(result);
        assertEq(
            topic,
            keccak256(abi.encodePacked("Transfer(address,address,uint256)")),
            "event topic mismatch"
        );
        // The event selector is the leading 4 bytes of the topic.
        assertEq(bytes4(topic), hex"ddf252ad", "Transfer topic selector mismatch");
    }

    /**
     * @notice FFI checksums an address via `cast to-check-sum-address`.
     *         Typed output: address (20 bytes). Verifies EIP-55 rendering.
     */
    function testFFI_checksumAddress_typedOutput() public {
        string[] memory inputs = new string[](3);
        inputs[0] = "cast";
        inputs[1] = "to-check-sum-address";
        inputs[2] = "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed";
        bytes memory result = vm.ffi(inputs);

        assertEq(result.length, 20, "typed FFI should emit a raw 20-byte address");
        address recovered = address(uint160(bytes20(result)));
        // EIP-55 spec example: 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed
        assertEq(vm.toString(recovered), CHECKSUMMED, "EIP-55 checksum mismatch");
    }

    /**
     * @notice FFI converts an integer to hex via `cast to-hex`.
     *         Typed output: bytes — 42 encodes to the single byte 0x2a.
     */
    function testFFI_toHex_typedOutput() public {
        string[] memory inputs = new string[](3);
        inputs[0] = "cast";
        inputs[1] = "to-hex";
        inputs[2] = "42";
        bytes memory result = vm.ffi(inputs);

        assertEq(result.length, 1, "42 should encode to a single byte");
        assertEq(result, hex"2a", "hex conversion mismatch");
    }
}
