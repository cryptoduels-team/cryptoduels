// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title CryptoDuelsVaultAdmin
 * @notice Abstract base documenting admin functions for CryptoDuelsVault.
 * @dev All admin functions live in the concrete vault to preserve the UUPS
 *      storage layout (append-only, no reordering). This file exists for
 *      documentation and future refactoring if the vault exceeds 400 lines.
 *
 *      Admin functions (all require DEFAULT_ADMIN_ROLE):
 *        setTier, setGameResolver, setFeeReceiverOps, setSkillGameType,
 *        setVrfGasPriceOffset, setVrfFeeFallback, setEmergencyTimeoutBlocks,
 *        forceClearInDuel, pause, unpause,
 *        scheduleUpgrade, executeUpgrade, setUpgradeDelay, cancelScheduledUpgrade
 */
abstract contract CryptoDuelsVaultAdmin {}
