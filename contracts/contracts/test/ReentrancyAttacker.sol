// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title ReentrancyAttacker
 * @notice Test contract that attempts reentrancy on CryptoDuelsVault.withdraw().
 * @dev Since the vault uses ERC20 (USDC) with SafeERC20, there is no native
 *      reentrancy vector via receive()/fallback(). This contract is used to
 *      VERIFY that the CEI pattern + ReentrancyGuard are in place, serving
 *      as a guardrail against future changes that might introduce a vector.
 *
 *      The attack surface is limited because:
 *      1. USDC is a standard ERC20 — no transfer callbacks
 *      2. Vault uses OpenZeppelin ReentrancyGuard (nonReentrant modifier)
 *      3. Vault follows CEI: balance updated BEFORE safeTransfer
 */
interface IVault {
    function deposit(uint256 amount) external;
    function withdraw(uint256 amount) external;
    function balances(address) external view returns (uint256);
}

contract ReentrancyAttacker {
    IVault public immutable vault;
    IERC20 public immutable usdc;
    uint256 public attackCount;
    bool public attacking;

    constructor(address _vault, address _usdc) {
        vault = IVault(_vault);
        usdc = IERC20(_usdc);
    }

    /// @notice Deposit USDC into the vault (legitimate operation for setup)
    function depositToVault(uint256 amount) external {
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
    }

    /// @notice Attempt reentrancy attack on withdraw
    function attackWithdraw(uint256 amount) external {
        attacking = true;
        attackCount = 0;
        vault.withdraw(amount);
        attacking = false;
    }

    /// @notice Callback that tries to re-enter withdraw (would only trigger with ETH or malicious ERC20)
    receive() external payable {
        if (attacking && attackCount < 2) {
            attackCount++;
            uint256 bal = vault.balances(address(this));
            if (bal > 0) {
                vault.withdraw(bal);
            }
        }
    }
}
