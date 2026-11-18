// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {VaultInvariantBase} from "./VaultInvariantBase.t.sol";

/**
 * @title Raw tuple view of the vault, for invariant readers.
 * @dev CryptoDuelsVault.duels returns a named struct; an interface re-declaring
 *      the same ABI as a struct of plain uints decodes it without importing the
 *      contract's enum (whose implicit conversions broke direct destructuring —
 *      the trap recorded in odd/tasks/refund-on-incident.md L7).
 */
interface IVaultRawView {
    struct DuelRaw {
        address player1;
        address player2;
        uint256 amount;
        uint8 gameType;
        uint8 tier;
        uint8 status;
        uint256 createdBlock;
        bytes32 reqHash;
        uint256 drawSeed;
        bool drawSeedStored;
        uint16 feeBps;
        uint8 skill;
    }

    function duelCounter() external view returns (uint256);

    function duels(uint256 duelId) external view returns (DuelRaw memory);

    function queueEntryOf(address player)
        external
        view
        returns (uint96 amount, uint64 expiresAt, uint8 tier, uint8 gameType);
}

/**
 * @title EscrowCompositionInvariantTest
 * @notice INV2: totalEscrow == 2 x sum(ACTIVE duel stakes) + sum(open queue
 *         entries). This is the net the accounting identity is not: when the
 *         queue bug orphaned a stake, the money stayed inside the vault and
 *         `balances + escrow == balanceOf` stayed green — what lied was the
 *         escrow against the live entries. Verified in odd/tasks/
 *         refund-on-incident.md L6/L7: the composition is the assertion that
 *         actually fails on that bug.
 * @dev Derived from the vault itself, never from handler ghost state: the ghost
 *      escrowOf is a stack keyed by a counter that fulfillVrfNext decrements
 *      from the tail, so with unequal tier amounts it can disagree with the
 *      chain. The vault is the only source of truth here.
 */
contract EscrowCompositionInvariantTest is VaultInvariantBase {
    IVaultRawView raw;

    function setUp() public {
        _deployVaultCore();
        raw = IVaultRawView(address(vault));
        targetContract(address(handler));
    }

    function invariant_escrowComposition() public view {
        uint256 activeDuelStakes;
        uint256 counter = raw.duelCounter();
        for (uint256 i = 1; i <= counter; i++) {
            IVaultRawView.DuelRaw memory d = raw.duels(i);
            // DuelStatus.ACTIVE == 1. Plain literal: the raw view deliberately
            // does not import the enum, and a named constant would drag it in.
            if (d.status == 1) activeDuelStakes += d.amount;
        }

        uint256 openEntries;
        address[] memory actors = handler.getActors();
        for (uint256 i = 0; i < actors.length; i++) {
            (uint96 amount, , , ) = raw.queueEntryOf(actors[i]);
            openEntries += amount;
        }

        assertEq(
            vault.totalEscrow(),
            activeDuelStakes * 2 + openEntries,
            "INV2: escrow must equal 2x active duel stakes + open queue entries"
        );
    }
}
