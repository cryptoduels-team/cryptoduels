// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

/**
 * @title GasBurningConsumer
 * @author CryptoDuels
 * @notice Malicious consumer that burns all forwarded gas.
 *         Used exclusively in VRF regression tests (TP.9) to verify the
 *         TestnetVRFCoordinator bounds gas per callback and never lets a
 *         burning consumer poison the fulfillment queue.
 */
contract GasBurningConsumer {
    /// @notice Accepts a VRF fulfillment call but burns all gas before
    ///         attempting to process it, causing an OOG revert.
    function rawFulfillRandomSeed(
        bytes32,
        /* requestId */
        uint256 /* seed */
    )
        external
        view
    {
        // Burn all gas via infinite loop. gas() will OOG when exhausted,
        // causing the call to revert.
        // solhint-disable-next-line no-inline-assembly
        assembly {
            let _discard := 0
            for {} 1 {} {
                _discard := gas()
            }
        }
    }
}
