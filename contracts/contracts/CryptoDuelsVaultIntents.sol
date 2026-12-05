// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {CryptoDuelsVaultSkill} from "./CryptoDuelsVaultSkill.sol";

/**
 * @title CryptoDuelsVaultIntents
 * @author CryptoDuels
 * @notice Game-type validation for every duel-creation path.
 * @dev ADR-0036 retired the duel-intent functions; what remains is
 *      `_validateGameType`, shared by the queue and the operator creation paths.
 *      Inherits CryptoDuelsVaultSkill to access the VRF consumer surface
 *      (VRF_CALLBACK_GAS_LIMIT, `_requestRandomness`) and the game-type
 *      configuration. Admin storage lives in the transitive parent
 *      CryptoDuelsVaultAdmin.
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel/expireDuel work during
 *          pause (6) upgrade timelock: scheduleUpgrade → wait upgradeDelay →
 *          executeUpgrade, blocked when activeDuelCount > 0 (7) expired duels
 *          refund without fee.
 */
abstract contract CryptoDuelsVaultIntents is CryptoDuelsVaultSkill {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) CryptoDuelsVaultSkill(_vrfCoordinator) {}

    /// @notice Validate that a game type can be played through any duel-creation path.
    /// @dev Chance games are whitelisted here because the resolver must know
    ///      them. Skill games are read from the admin configuration instead of
    ///      being hardcoded: the vault cannot enumerate which skill games exist
    ///      without duplicating `setSkillGameType`, and a second copy of that
    ///      list is exactly how a game ends up accepted by one path and rejected
    ///      by another. Fail-closed: an unconfigured skill game is still refused.
    function _validateGameType(uint8 gameType) internal view {
        if (isSkillGameType[gameType]) return;
        if (
            gameType != 0 // CoinFlip
                && gameType != 1 // Dice
                && gameType != 2 // HigherLower
                && gameType != 5 // RockPaperScissors
        ) {
            revert InvalidGameType(gameType);
        }
    }
}
