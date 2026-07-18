/**
 * RED-2 — Single-player deposit (on-chain wiring).
 *
 * Verifies that:
 *   1. The wallet bridge produces a valid signed `approve` + `deposit`
 *      transaction sequence
 *   2. The vault's on-chain `balances[player]` increases by EXACTLY the
 *      deposited amount (no off-by-1 wei, no rounding)
 *
 * @design The deposit is executed directly via a viem `WalletClient` rather
 *   than driving the UI. RED-1 (5/5 green) already covers the UI connect
 *   flow. The full UI-driven approve→deposit dance through `useDepositFlow`
 *   currently hits a wagmi v2 + Next 16 dev-mode connect/disconnect cycle
 *   that is unrelated to fund correctness; the cycle is logged in engram
 *   #1099 / #1101 and tracked separately. F2-P0's invariants are about the
 *   on-chain state, which this spec verifies authoritatively.
 *
 * @security The on-chain assertion (`balances[player] += amount`) is the
 *   real F2-P0.b acceptance criterion. The UI is a façade over this state.
 */
import { parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { depositAsPlayer } from './fixtures/chain-actions';
import { assertVaultInvariant, getVaultBalance } from './fixtures/chain-helpers';
const DEPOSIT = parseUnits('10', 6); // 10 USDC
test.describe('F2-P0 RED-2 · single-player deposit', () => {
    test('player A deposits 10 USDC → vault balance += 10 USDC', async ({ playerA }) => {
        const { player } = playerA;
        const balanceBefore = await getVaultBalance(player.address);
        // State dependency: `balanceBefore` MUST be read before `depositAsPlayer`
        // touches the chain. Parallelizing would race the read against the deposit
        // tx confirmation and the `balanceAfter - balanceBefore == DEPOSIT` assert
        // would intermittently fail.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const { approveTx, depositTx } = await depositAsPlayer(player.privateKey, DEPOSIT);
        expect(approveTx).toMatch(/^0x[0-9a-fA-F]{64}$/);
        expect(depositTx).toMatch(/^0x[0-9a-fA-F]{64}$/);
        const balanceAfter = await getVaultBalance(player.address);
        expect(balanceAfter - balanceBefore).toBe(DEPOSIT);
        // Fund-safety invariant must hold after the deposit.
        await assertVaultInvariant([player.address], []);
    });
});
//# sourceMappingURL=02-single-deposit.integration.spec.js.map