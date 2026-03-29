// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title GameResolver
 * @author CryptoDuels
 * @notice Stateless game resolution — maps a VRF seed to a winner for each game type.
 * @dev All functions are pure. No storage, no gas for SSTORE.
 *      Deploy new GameResolver and call vault.setGameResolver() to add games.
 *
 *      Bit allocation per game (non-overlapping ranges from uint256 seed):
 *        - Player 1 value: bits 0-7   (seed % N)
 *        - Player 2 value: bits 8-15  ((seed >> 8) % N)
 *        - Tiebreaker:     bit 16     ((seed >> 16) % 2)
 *
 *      Modulo bias analysis for uint256 seed:
 *        - seed % 2:   zero bias (2 divides 2^256 exactly)
 *        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)
 *        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)
 */
contract GameResolver is IGameResolver {
    /// @dev Thrown when an unsupported game type is passed.
    error InvalidGameType(uint8 gameType);

    /// @inheritdoc IGameResolver
    function resolve(uint8 gameType, uint256 seed) external pure override returns (uint8 winner) {
        if (gameType == 0) {
            return _resolveCoinFlip(seed);
        } else if (gameType == 1) {
            return _resolveDice(seed);
        } else if (gameType == 2) {
            return _resolveHigherLower(seed);
        } else {
            revert InvalidGameType(gameType);
        }
    }

    // ─── Game Implementations ───────────────────────────────────────────

    /**
     * @notice Coin Flip: seed % 2 -> 0 = Player1, 1 = Player2.
     * @dev Zero modulo bias. No tiebreaker needed.
     */
    function _resolveCoinFlip(uint256 seed) internal pure returns (uint8) {
        return seed % 2 == 0 ? 1 : 2;
    }

    /**
     * @notice Dice: each player rolls 1-6. Higher roll wins. Tiebreaker on equal.
     * @dev P1 = (seed % 6) + 1, P2 = ((seed >> 8) % 6) + 1.
     *      Tie resolved by (seed >> 16) % 2.
     */
    function _resolveDice(uint256 seed) internal pure returns (uint8) {
        uint256 p1 = (seed % 6) + 1;
        uint256 p2 = ((seed >> 8) % 6) + 1;
        if (p1 > p2) return 1;
        if (p2 > p1) return 2;
        // Tie: use bit 16
        return (seed >> 16) % 2 == 0 ? 1 : 2;
    }

    /**
     * @notice Higher/Lower: each player draws 1-100. Higher value wins. Tiebreaker on equal.
     * @dev P1 = (seed % 100) + 1, P2 = ((seed >> 8) % 100) + 1.
     *      Tie resolved by (seed >> 16) % 2.
     */
    function _resolveHigherLower(uint256 seed) internal pure returns (uint8) {
        uint256 p1 = (seed % 100) + 1;
        uint256 p2 = ((seed >> 8) % 100) + 1;
        if (p1 > p2) return 1;
        if (p2 > p1) return 2;
        // Tie: use bit 16
        return (seed >> 16) % 2 == 0 ? 1 : 2;
    }
}
