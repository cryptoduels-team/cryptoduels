// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {CryptoDuelsVaultSkill} from "./CryptoDuelsVaultSkill.sol";

/**
 * @title CryptoDuelsVaultIntents
 * @author CryptoDuels
 * @notice Duel intent lifecycle: create, cancel, expire, and join.
 * @dev Inherits CryptoDuelsVaultSkill to access VRF callbacks, game-type
 *      config, and helper constants (VRF_CALLBACK_GAS_LIMIT). Admin storage
 *      lives in the transitive parent CryptoDuelsVaultAdmin.
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel/expireDuel work during
 *          pause (6) upgrade timelock: scheduleUpgrade → wait upgradeDelay →
 *          executeUpgrade, blocked when activeDuelCount > 0 (7) expired duels
 *          refund without fee.
 */
abstract contract CryptoDuelsVaultIntents is CryptoDuelsVaultSkill
{
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) CryptoDuelsVaultSkill(_vrfCoordinator) {}


    // ─── Intent Event ────────────────────────────────────────────────
    /// @notice Emitted when a duel intent is consumed by a join — the joiner
    ///         pays the VRF fee and the duel is created without the operator.
    event DuelIntentConsumed(uint256 indexed intentId, uint256 indexed duelId, address indexed joiner);

    // ─── Intent Functions ─────────────────────────────────────────────
    /// @notice Validate that a game type can be played through the intent path.
    /// @dev Chance games are whitelisted here because the resolver must know
    ///      them. Skill games are read from the admin configuration instead of
    ///      being hardcoded: the vault cannot enumerate which skill games exist
    ///      without duplicating `setSkillGameType`, and a second copy of that
    ///      list is exactly how a game ends up accepted by one path and rejected
    ///      by another. Fail-closed: an unconfigured skill game is still refused.
    function _validateGameType(uint8 gameType) internal view {
        if (isSkillGameType[gameType]) return;
        if (
            gameType != 0 &&  // CoinFlip
            gameType != 1 &&  // Dice
            gameType != 2 &&  // HigherLower
            gameType != 5     // RockPaperScissors
        ) {
            revert InvalidGameType(gameType);
        }
    }


}
