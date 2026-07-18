/**
 * RED-4 — Full duel resolution (deposit → match → VRF → resolve → payout).
 *
 * Verifies the on-chain side of the duel lifecycle end-to-end:
 *   1. Two players deposit enough USDC to cover the tier entry
 *   2. Operator creates a duel on-chain (gameType=0 CoinFlip, tier=1)
 *   3. MockVRFCoordinator emits `RandomnessRequested`; the VRF bot sidecar
 *      auto-fulfills with a deterministic seed (hash of req+SALT)
 *   4. Vault receives the seed → resolver picks the winner → vault pays
 *      `prize = pot - fee` to the winner balance
 *   5. The fund-safety invariant holds: `sum(balances) + escrows + fees ==
 *      USDC.balanceOf(vault)`
 *
 * @design The worker's matchmaking layer is bypassed here (covered by 1006/1006
 *   worker unit tests). RED-4 is the on-chain integration test — VRF wiring,
 *   resolver outcome, prize/fee math, and invariant after a full lifecycle.
 *   See engram #1099/#1101 for the wagmi UI connect cycle (separate concern).
 *
 * @security This is the closest test we have to a "real money moves correctly"
 *   E2E proof. The invariant assertion at the end is the contract that all
 *   funds are accounted for after a duel.
 */
import { parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { createDuelAsOperator, depositAsPlayer, fulfillVrfForDuel, waitForDuelResolved, } from './fixtures/chain-actions';
import { assertVaultInvariant, getFeeReceivers, getVaultBalance, publicClient, } from './fixtures/chain-helpers';
import { PLAYER_A, PLAYER_B } from './fixtures/wallet-mock';
const TIER_AMOUNT = parseUnits('1', 6); // tier 1 = 1 USDC entry (matches Saigon on-chain)
const TIER_FEE_BPS = 500; // 5%
const GAME_COINFLIP = 0;
const TIER_ID = 1;
// Each player must have >= TIER_AMOUNT in vault before duel; deposit a bit more
// to also exercise the post-duel residual balance.
const DEPOSIT_PER_PLAYER = parseUnits('20', 6); // 20 USDC each
test.describe('F2-P0 RED-4 · full duel lifecycle', () => {
    // The duel triggers VRF; bot fulfillment is async — needs >5s headroom.
    test.setTimeout(60_000);
    test('deposit → createDuel → VRF fulfill → resolve → balances + invariant', async ({ playerA, playerB, }) => {
        // 1. Both players deposit enough to cover the tier entry.
        await depositAsPlayer(playerA.player.privateKey, DEPOSIT_PER_PLAYER);
        await depositAsPlayer(playerB.player.privateKey, DEPOSIT_PER_PLAYER);
        // Balance reads are deliberately sequential — same rationale as
        // 03-two-deposits: paralleling would race the RPC calls against the chain
        // state and the `balanceXAfter - balanceXBefore` asserts become flaky.
        // Applies to both this pair and the matching pair at the end of the test.
        const balanceABefore = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBBefore = await getVaultBalance(PLAYER_B.address);
        expect(balanceABefore).toBeGreaterThanOrEqual(TIER_AMOUNT);
        expect(balanceBBefore).toBeGreaterThanOrEqual(TIER_AMOUNT);
        // 2. Operator creates the duel — vault escrows TIER_AMOUNT from each.
        // Capture fromBlock BEFORE creating the duel so the event scan in step 4
        // covers the block range that includes the resolution.
        const fromBlock = await publicClient.getBlockNumber();
        // State dependency: `fromBlock` MUST be captured before `createDuelAsOperator`
        // touches the chain, otherwise the later `waitForDuelResolved` event scan
        // could miss the resolution block. Parallelising loses this ordering.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const { duelId } = await createDuelAsOperator({
            p1: PLAYER_A.address,
            p2: PLAYER_B.address,
            gameType: GAME_COINFLIP,
            tierId: TIER_ID,
        });
        expect(duelId).toBeGreaterThan(0n);
        // 3. Fulfill the VRF request directly from the test. This bypasses the
        // VRF bot sidecar (which has logging/buffering issues on Windows spawn)
        // and uses the same deterministic seed formula. Skill-game fulfillment
        // would not need this; chance games do.
        await fulfillVrfForDuel(duelId);
        // 4. Wait for vault `DuelResolved` event to confirm resolution.
        const resolved = await waitForDuelResolved(duelId, fromBlock);
        expect([PLAYER_A.address, PLAYER_B.address]).toContain(resolved.winner);
        // 5. Verify prize math: pot = 2 * TIER_AMOUNT, fee = pot * 5%, prize = pot - fee.
        const pot = TIER_AMOUNT * 2n;
        const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10000n;
        const expectedPrize = pot - expectedFee;
        expect(resolved.fee).toBe(expectedFee);
        expect(resolved.prize).toBe(expectedPrize);
        // 6. Verify balance deltas — winner gets prize, loser absorbs entry only.
        // Same sequential rationale as the balance reads above.
        const balanceAAfter = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBAfter = await getVaultBalance(PLAYER_B.address);
        if (resolved.winner === PLAYER_A.address) {
            // A: -entry +prize = -TIER + (2*TIER - fee) = TIER - fee
            expect(balanceAAfter - balanceABefore).toBe(TIER_AMOUNT - expectedFee);
            expect(balanceBAfter - balanceBBefore).toBe(-TIER_AMOUNT);
        }
        else {
            expect(balanceBAfter - balanceBBefore).toBe(TIER_AMOUNT - expectedFee);
            expect(balanceAAfter - balanceABefore).toBe(-TIER_AMOUNT);
        }
        // 7. Fund-safety invariant — must hold after the full lifecycle.
        // `getFeeReceivers()` throws fail-loud if any FEE_* env var is missing;
        // a silent `.filter(Boolean)` here would drop unaccounted-for fee balances
        // from the invariant's LHS and let a fund-loss bug pass green.
        const feeReceivers = getFeeReceivers();
        expect(feeReceivers).toHaveLength(3);
        await assertVaultInvariant([PLAYER_A.address, PLAYER_B.address], feeReceivers);
    });
});
//# sourceMappingURL=04-full-duel.integration.spec.js.map