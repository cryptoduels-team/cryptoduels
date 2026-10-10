// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Rejecting refund sink
/// @author CryptoDuels
/// @notice Test mock: a contract with NO receive/fallback, so plain value
///         transfers to it fail — simulating the RefundStuck path.
contract RejectingRefundAddr {
    /// @notice Deliberately non-payable: any value transfer reverts.
    function ping() external pure {}
}
