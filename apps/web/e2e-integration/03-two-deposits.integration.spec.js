/**
 * RED-3 — Two-player deposits (parallel + invariant).
 *
 * Verifies that:
 *   1. Two players can deposit independently in the same vault without
 *      cross-contamination of balances
 *   2. The fund-safety invariant holds with both players present:
 *      `sum(balances) + escrows + fees == USDC.balanceOf(vault)`
 *   3. Sequential deposits and parallel deposits both leave the chain
 *      in the correct state (no race-condition wei loss)
 *
 * @design Direct viem WalletClient calls (same bypass-UI strategy as RED-2).
 *   The UI connect cycle bug (engram #1099) is orthogonal to fund correctness.
 *
 * @security Two players sharing one vault is the foundational scenario for
 *   any duel — if balances mix here, the duel payout math is wrong by definition.
 */
import { parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { depositAsPlayer } from './fixtures/chain-actions';
import { assertVaultInvariant, getVaultBalance } from './fixtures/chain-helpers';
const DEPOSIT_A = parseUnits('10', 6); // 10 USDC
const DEPOSIT_B = parseUnits('25', 6); // 25 USDC
test.describe('F2-P0 RED-3 · two-player deposits', () => {
    test('A and B deposit different amounts → balances tracked independently', async ({ playerA, playerB, }) => {
        // Balance reads are deliberately sequential — paralleling them with
        // Promise.all would race the two RPC calls against each other and the
        // chain state, making the `balanceXAfter - balanceXBefore == DEPOSIT_X`
        // asserts intermittently fail. The ~50 ms saved across the pair is
        // dwarfed by the 30–60 s the full E2E test takes. Same rationale applies
        // to the four `getVaultBalance` sites below.
        const balanceABefore = await getVaultBalance(playerA.player.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBBefore = await getVaultBalance(playerB.player.address);
        // Sequential deposits — A first, then B. Each must hit the chain
        // before the next call so the wallet bridge nonce sequence is clean.
        await depositAsPlayer(playerA.player.privateKey, DEPOSIT_A);
        await depositAsPlayer(playerB.player.privateKey, DEPOSIT_B);
        const balanceAAfter = await getVaultBalance(playerA.player.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBAfter = await getVaultBalance(playerB.player.address);
        expect(balanceAAfter - balanceABefore).toBe(DEPOSIT_A);
        expect(balanceBAfter - balanceBBefore).toBe(DEPOSIT_B);
        // Cross-check: A's deposit did not bleed into B's balance and vice versa.
        expect(balanceAAfter - balanceABefore).not.toBe(DEPOSIT_B);
        expect(balanceBAfter - balanceBBefore).not.toBe(DEPOSIT_A);
        // Fund-safety invariant must hold with both players present.
        await assertVaultInvariant([playerA.player.address, playerB.player.address], []);
    });
    test('parallel deposits — both succeed, invariant intact', async ({ playerA, playerB, }) => {
        // Same balance-read rationale as the previous test (see comment above).
        const balanceABefore = await getVaultBalance(playerA.player.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBBefore = await getVaultBalance(playerB.player.address);
        // Parallel — different signers, different nonce sequences. The wallet
        // bridges sit on different ports so there is no shared nonce conflict.
        const [_resultA, _resultB] = await Promise.all([
            depositAsPlayer(playerA.player.privateKey, DEPOSIT_A),
            depositAsPlayer(playerB.player.privateKey, DEPOSIT_B),
        ]);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceAAfter = await getVaultBalance(playerA.player.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBAfter = await getVaultBalance(playerB.player.address);
        expect(balanceAAfter - balanceABefore).toBe(DEPOSIT_A);
        expect(balanceBAfter - balanceBBefore).toBe(DEPOSIT_B);
        await assertVaultInvariant([playerA.player.address, playerB.player.address], []);
    });
});
//# sourceMappingURL=03-two-deposits.integration.spec.js.map