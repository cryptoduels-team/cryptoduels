// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CryptoDuelsVault} from "../CryptoDuelsVault.sol";

/**
 * @title CryptoDuelsVaultV2Mock
 * @notice Minimal V2 for UUPS upgrade tests. Adds a version getter.
 */
contract CryptoDuelsVaultV2Mock is CryptoDuelsVault {
    constructor(address _vrfCoordinator) CryptoDuelsVault(_vrfCoordinator) {}

    function versionV2() external pure returns (uint256) {
        return 2;
    }
}
