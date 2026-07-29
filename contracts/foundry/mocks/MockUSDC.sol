// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Mock ERC-20 with 6 decimals for USDC testing.
/// @dev Mintable via _mint() — safe for invariant fuzzing.
contract MockUSDC is ERC20 {
    uint8 private constant _DECIMALS = 6;

    constructor() ERC20("Mock USDC", "mUSDC") {}

    function decimals() public view virtual override returns (uint8) {
        return _DECIMALS;
    }

    /// @notice Mint tokens — exposed so test drivers can call mint without internal _mint access.
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}