// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title CryptoDuelsVaultAdmin
 * @notice Abstract base documenting admin functions for CryptoDuelsVault.
 * @dev STORAGE LAYOUT CONSTRAINT: all storage variables MUST remain in
 *      CryptoDuelsVault to preserve the UUPS proxy layout. Solidity's C3
 *      linearization assigns slots in declaration order across the inheritance
 *      tree — parent storage comes before child storage. Moving variables to
 *      this contract (first parent) would shift every slot, breaking the
 *      deployed proxy.
 *
 *      Admin functions (all require DEFAULT_ADMIN_ROLE):
 *        setTier, setGameResolver, setFeeReceiverOps, setSkillGameType,
 *        setVrfGasPriceOffset, setVrfFeeFallback, setEmergencyTimeoutBlocks,
 *        forceClearInDuel, pause, unpause,
 *        scheduleUpgrade, executeUpgrade, setUpgradeDelay, cancelScheduledUpgrade
 *
 *      WHY NOT EXTRACTED: Each admin function references storage variables
 *      (tiers, gameResolver, feeReceiverOps, isSkillGameType, vrfGasPriceOffset,
 *      vrfFeeFallback, emergencyTimeoutBlocks, inDuel, lastActiveDuelId,
 *      activeDuelCount, upgradeDelay, nextScheduledUpgrade, pendingUpgradeImpl).
 *      Solidity functions in a parent contract CANNOT access storage variables
 *      declared in a child contract — the compiler rejects it. Moving variables
 *      to this parent breaks slot assignments; moving only functions won't compile.
 *
 *      VERIFIED: storage:check gives zero diff with this file as-is.
 */
abstract contract CryptoDuelsVaultAdmin {}
