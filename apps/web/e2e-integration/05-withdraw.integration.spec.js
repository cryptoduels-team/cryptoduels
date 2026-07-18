/**
 * RED-5 — Withdraw lifecycle (deposit → withdraw, and post-duel winner withdraw).
 *
 * Closes the last gap of F2-P0 acceptance criteria from TDD-ROADMAP:
 * the full `connect → deposit → duel → WITHDRAW` flow. The connect UI side
 * is blocked upstream (engram-#1099 wagmi v2 + Next 16 disconnect cycle);
 * RED-2/3/4/5 all use the bypass-UI pattern to verify on-chain effect, which
 * is the real acceptance contract for fund safety.
 *
 * Two scenarios:
 *   - **W1 partial withdraw**: a single player deposits, then withdraws part
 *     of the balance. Vault balance drops by the withdrawn amount, USDC wallet
 *     balance rises by the same amount, fund-safety invariant holds.
 *   - **W2 post-duel winner withdraws prize**: full lifecycle (two deposits,
 *     createDuel, VRF fulfill, resolution), then the winner withdraws their
 *     entire vault balance. Invariant still holds — escrow has been zeroed,
 *     the winner's balance moves out as USDC, the loser keeps any residual.
 *
 * @security `withdraw()` is NEVER paused (AGENTS.md / AGENTS.md). The
 *   invariant assertion at the end of every test is the runtime gate that
 *   catches a regression where withdraw silently double-debits or skips the
 *   safeTransfer that hands USDC back to the player.
 */
import { parseUnits } from 'viem';
import { createDuelAsOperator, depositAsPlayer, fulfillVrfForDuel, waitForDuelResolved, withdrawAsPlayer, } from './fixtures/chain-actions';
import { assertVaultInvariant, getFeeReceivers, getUsdcBalance, getVaultBalance, publicClient, } from './fixtures/chain-helpers';
import { test, expect } from './fixtures/two-players';
import { PLAYER_A, PLAYER_B } from './fixtures/wallet-mock';
const TIER_AMOUNT = parseUnits('1', 6); // tier 1 = 1 USDC entry (matches Saigon on-chain)
const TIER_FEE_BPS = 500; // 5%
const GAME_COINFLIP = 0;
const TIER_ID = 1;
const DEPOSIT_PER_PLAYER = parseUnits('20', 6); // 20 USDC each
const PARTIAL_WITHDRAW = parseUnits('5', 6); // 5 USDC partial
test.describe('F2-P0 RED-5 · withdraw lifecycle', () => {
    // Full-lifecycle withdraw (W2) triggers VRF; needs >5s headroom.
    test.setTimeout(60_000);
    test('W1: deposit → partial withdraw → invariant holds', async ({ playerA }) => {
        // 1. Deposit DEPOSIT_PER_PLAYER USDC for player A.
        await depositAsPlayer(playerA.player.privateKey, DEPOSIT_PER_PLAYER);
        // Sequential balance reads — vault and USDC balances depend on the
        // deposit tx having mined. Parallelising would race the RPC against
        // post-deposit state and the delta asserts below become flaky.
        const vaultBalanceBefore = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const usdcBalanceBefore = await getUsdcBalance(PLAYER_A.address);
        expect(vaultBalanceBefore).toBeGreaterThanOrEqual(PARTIAL_WITHDRAW);
        // 2. Withdraw PARTIAL_WITHDRAW from the vault back to the wallet.
        const { withdrawTx } = await withdrawAsPlayer(playerA.player.privateKey, PARTIAL_WITHDRAW);
        expect(withdrawTx).toMatch(/^0x[0-9a-fA-F]{64}$/);
        // 3. Verify balance deltas: vault -= amount, USDC wallet += amount.
        const vaultBalanceAfter = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const usdcBalanceAfter = await getUsdcBalance(PLAYER_A.address);
        expect(vaultBalanceBefore - vaultBalanceAfter).toBe(PARTIAL_WITHDRAW);
        expect(usdcBalanceAfter - usdcBalanceBefore).toBe(PARTIAL_WITHDRAW);
        // 4. Fund-safety invariant must hold after the withdraw.
        //
        // Pass BOTH players (not just A) because the integration suite runs all
        // specs on a single shared hardhat chain (playwright config:
        // `workers: 1`, `fullyParallel: false`). By the time spec 05 runs,
        // specs 02–04 have already deposited for both PLAYER_A and PLAYER_B.
        // Reading only A's balance would understate `sumPlayers` by B's
        // residual, breaking the invariant equation against the vault's USDC
        // balance — even though there is no fund loss. Engram #1682.
        const feeReceivers = getFeeReceivers();
        await assertVaultInvariant([PLAYER_A.address, PLAYER_B.address], feeReceivers);
    });
    test('W2: full duel → winner withdraws prize → invariant holds', async ({ playerA, playerB, }) => {
        // 0. Capture starting vault balances BEFORE any deposit in this spec.
        // The integration suite shares one hardhat chain across all specs, so
        // by the time W2 runs both players may already have non-zero balances
        // accumulated from 02-deposit-ui, 02-single-deposit, 03-two-deposits
        // and 04-full-duel. Step 7's prize-math assertion must be expressed as
        // a DELTA against these starting balances, not as an absolute value,
        // or it breaks under suite execution. Engram #1682.
        const playerAStartVault = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const playerBStartVault = await getVaultBalance(PLAYER_B.address);
        // 1. Both players deposit enough to cover the tier entry.
        await depositAsPlayer(playerA.player.privateKey, DEPOSIT_PER_PLAYER);
        await depositAsPlayer(playerB.player.privateKey, DEPOSIT_PER_PLAYER);
        // 2. Operator creates the duel. Capture fromBlock BEFORE so the event
        // scan in step 4 includes the resolution block.
        const fromBlock = await publicClient.getBlockNumber();
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const { duelId } = await createDuelAsOperator({
            p1: PLAYER_A.address,
            p2: PLAYER_B.address,
            gameType: GAME_COINFLIP,
            tierId: TIER_ID,
        });
        // 3. Fulfill VRF and wait for resolution.
        await fulfillVrfForDuel(duelId);
        const resolved = await waitForDuelResolved(duelId, fromBlock);
        expect([PLAYER_A.address, PLAYER_B.address]).toContain(resolved.winner);
        // 4. Identify winner and read their post-duel vault balance.
        const winnerPrivateKey = resolved.winner === PLAYER_A.address
            ? playerA.player.privateKey
            : playerB.player.privateKey;
        const winnerVaultBefore = await getVaultBalance(resolved.winner);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const winnerUsdcBefore = await getUsdcBalance(resolved.winner);
        // After a duel, winner's vault balance = (deposit - entry) + prize. That is
        // strictly greater than the entry itself, so a full withdraw of the
        // vault balance is the most aggressive test path — it drives the vault
        // balance of the winner to 0 and forces the invariant to re-balance.
        const withdrawAmount = winnerVaultBefore;
        expect(withdrawAmount).toBeGreaterThan(TIER_AMOUNT); // sanity: winner profit
        // 5. Winner withdraws their entire vault balance.
        await withdrawAsPlayer(winnerPrivateKey, withdrawAmount);
        // 6. Deltas: vault → 0, USDC wallet += withdrawAmount.
        const winnerVaultAfter = await getVaultBalance(resolved.winner);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const winnerUsdcAfter = await getUsdcBalance(resolved.winner);
        expect(winnerVaultAfter).toBe(0n);
        expect(winnerUsdcAfter - winnerUsdcBefore).toBe(withdrawAmount);
        // 7. Verify prize math — the withdrawn amount equals the WINNER's
        // pre-spec starting balance + this-spec residual (deposit - entry) +
        // prize from the resolution. Expressed as a delta against the
        // pre-spec balance so the assertion is robust to cross-spec chain
        // contamination (engram #1682).
        const pot = TIER_AMOUNT * 2n;
        const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10000n;
        const expectedPrize = pot - expectedFee;
        const expectedResidual = DEPOSIT_PER_PLAYER - TIER_AMOUNT;
        const winnerStartVault = resolved.winner === PLAYER_A.address ? playerAStartVault : playerBStartVault;
        expect(withdrawAmount - winnerStartVault).toBe(expectedResidual + expectedPrize);
        // 8. Fund-safety invariant — must hold after the withdraw closes out the
        // winner's vault stake. Loser still has DEPOSIT_PER_PLAYER - TIER_AMOUNT
        // residual; fees are credited to the three fee receivers.
        const feeReceivers = getFeeReceivers();
        await assertVaultInvariant([PLAYER_A.address, PLAYER_B.address], feeReceivers);
    });
});
//# sourceMappingURL=05-withdraw.integration.spec.js.map