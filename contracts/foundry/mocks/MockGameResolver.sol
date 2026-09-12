// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IGameResolver} from "../../contracts/interfaces/IGameResolver.sol";

/**
 * @title MockGameResolver
 * @notice Minimal deterministic resolver for Foundry invariant testing.
 * @dev Implements IGameResolver. Returns a winner (1 or 2) for any game type
 *      without reverting, so the handler can fuzz over all uint8 gameType values.
 */
contract MockGameResolver is IGameResolver {
    /// @inheritdoc IGameResolver
    function resolve(uint8 gameType, uint256 seed) external pure override returns (uint8) {
        // Deterministic: even seed → player1, odd seed → player2.
        return seed % 2 == 0 ? 1 : 2;
    }
}
