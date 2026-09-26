// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title GameResolver
 * @author CryptoDuels
 * @notice Stateless game resolution - maps a VRF seed to a winner for each game type.
 * @dev All functions are pure. No storage, no gas for SSTORE.
 *      Deploy new GameResolver and call vault.setGameResolver() to add games.
 *
 *      No ties. Players always get distinct values by construction.
 *
 *      Modulo bias analysis for uint256 seed:
 *        - seed % 2:    zero bias (2 divides 2^256 exactly)
 *        - seed % 30:   bias ~ 30/2^256 ~ 1.6e-74 (negligible)
 *        - seed % 9900: bias ~ 9900/2^256 ~ 4.1e-70 (negligible)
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
        } else if (gameType == 5) {
            return _resolveRockPaperScissors(seed);
        } else {
            revert InvalidGameType(gameType);
        }
    }

    /**
     * @notice Returns the value assigned to each player (never equal).
     * @dev Mirrors the same helpers used by resolve() so they never disagree.
     * @param gameType The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower, 5=RPS).
     * @param seed     The VRF random seed.
     * @return p1Value  Player 1's assigned value.
     * @return p2Value  Player 2's assigned value (guaranteed != p1Value).
     */
    function getAssignment(uint8 gameType, uint256 seed)
        external
        pure
        returns (uint8 p1Value, uint8 p2Value)
    {
        if (gameType == 0) {
            return _coinFlipAssignment(seed);
        } else if (gameType == 1) {
            return _distinctPair(seed, 6);
        } else if (gameType == 2) {
            return _distinctPair(seed, 100);
        } else if (gameType == 5) {
            return _rpsAssignment(seed);
        } else {
            revert InvalidGameType(gameType);
        }
    }

    // ---- Game Implementations -------------------------------------------

    /**
     * @notice Coin Flip winner: bit 8 decides who holds the face; the holder wins.
     * @dev Zero modulo bias for both bits used.
     */
    function _resolveCoinFlip(uint256 seed) internal pure returns (uint8) {
        return (seed >> 8) % 2 == 0 ? 1 : 2;
    }

    /**
     * @notice Coin Flip assignment: returns the face and each player's assigned side.
     */
    function _coinFlipAssignment(uint256 seed)
        internal
        pure
        returns (uint8 p1Side, uint8 p2Side)
    {
        uint8 face = uint8(seed % 2);      // 0 = HEADS, 1 = TAILS
        uint8 holder = uint8((seed >> 8) % 2); // 0 = player 1 holds it, 1 = player 2
        if (holder == 0) {
            return (face, face == 0 ? 1 : 0);
        }
        return (face == 0 ? 1 : 0, face);
    }

    /**
     * @notice Generate a disjoint pair (a, b) where a != b, uniformly from options.
     * @dev Maps seed % (options * (options - 1)) into the permutation space of
     *      ordered pairs with distinct elements.
     */
    function _distinctPair(uint256 seed, uint256 options)
        internal
        pure
        returns (uint8 a, uint8 b)
    {
        uint256 pairs = options * (options - 1);
        uint256 n = seed % pairs;
        uint256 first = n / (options - 1);
        uint256 second = n % (options - 1);
        if (second >= first) {
            second++;
        }
        return (uint8(first), uint8(second));
    }

    /**
     * @notice Dice: two distinct dice rolls, higher wins.
     * @dev Options=6. Total pair space: 6*5=30.
     */
    function _resolveDice(uint256 seed) internal pure returns (uint8) {
        (uint8 p1, uint8 p2) = _distinctPair(seed, 6);
        return p1 > p2 ? 1 : 2;
    }

    /**
     * @notice Higher/Lower: two distinct values from 0-99, higher wins.
     * @dev Options=100. Total pair space: 100*99=9900.
     */
    function _resolveHigherLower(uint256 seed) internal pure returns (uint8) {
        (uint8 p1, uint8 p2) = _distinctPair(seed, 100);
        return p1 > p2 ? 1 : 2;
    }

    /**
     * @notice Rock-Paper-Scissors: two distinct elements, winner by parity rule.
     * @dev Options=3 (rock=0, paper=1, scissors=2). Total pair space: 3*2=6.
     *      p1 wins when (p1 - p2 + 3) % 3 == 1:
     *        rock(0) beats scissors(2): (0-2+3)%3 = 1 -> p1 wins
     *        scissors(2) beats paper(1): (2-1+3)%3 = 1 -> p1 wins
     *        paper(1) beats rock(0):     (1-0+3)%3 = 1 -> p1 wins
     * Ties are impossible because _distinctPair guarantees different values.
     * Note: uint8 subtraction can underflow, so we add 3 before subtracting
     * (Safe because p1+3 >= 3 > p2 when p2 in {0,1,2}).
     */
    function _resolveRockPaperScissors(uint256 seed) internal pure returns (uint8) {
        (uint8 p1, uint8 p2) = _distinctPair(seed, 3);
        return ((p1 + 3) - p2) % 3 == 1 ? 1 : 2;
    }

    /**
     * @notice Rock-Paper-Scissors assignment: returns two distinct values from [0,2].
     */
    function _rpsAssignment(uint256 seed)
        internal
        pure
        returns (uint8 p1Value, uint8 p2Value)
    {
        return _distinctPair(seed, 3);
    }
}
