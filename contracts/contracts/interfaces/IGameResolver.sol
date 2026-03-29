// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title IGameResolver
 * @notice Interface for the stateless game resolution contract.
 * @dev Each game type maps a VRF seed to a winner (1 = player1, 2 = player2).
 *      The resolver is pure — no storage, no side effects.
 */
interface IGameResolver {
    /**
     * @notice Resolve a game given a type and VRF seed.
     * @param gameType The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).
     * @param seed The VRF random seed (uint256, uniform over 2^256).
     * @return winner 1 if player1 wins, 2 if player2 wins. NEVER returns 0.
     */
    function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner);
}
