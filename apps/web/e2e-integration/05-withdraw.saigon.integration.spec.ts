/**
 * Saigon F2-P0 RED-5 — Withdraw lifecycle on Saigon real.
 *
 * Two scenarios closing the deposit→withdraw round-trip:
 *   - **W1 partial withdraw**: deposit, then withdraw part. Vault balance drops by
 *     the withdrawn amount, USDC wallet balance rises by the same. Invariant holds.
 *   - **W2 post-duel winner withdraws prize**: full lifecycle (two deposits,
 *     createDuel, REAL VRF callback, resolution), then the winner withdraws their
 *     entire vault balance to USDC. Invariant still holds.
 *
 * @design Bypass-UI — same rationale as RED-2/3/4. The full `deposit → duel →
 *   withdraw` round-trip is what TDD-ROADMAP calls "the F2-P0 acceptance criterion".
 *
 * @security `withdraw()` is NEVER paused (VAULT-CONSTITUTION). This spec is the
 *   runtime proof against real Saigon that the contract honours that contract — the
 *   invariant assertion at the end catches a regression where withdraw silently
 *   double-debits or skips the safeTransfer that hands USDC back to the player.
 */

import { parseUnits } from 'viem';
import { getSaigonUsdcBalance, getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
import {
  assertWinnerLegitimate,
  createDuelFromQueueAsPlayerSaigon,
  waitForDuelResolvedSaigon,
} from './fixtures/duel-actions.saigon';
import {
  assertInvariantPreservedSince,
  captureInvariantSnapshot,
  depositAsPlayerSaigon,
  withdrawAsPlayerSaigon,
} from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';
import { SAIGON_DEPOSIT_PER_PLAYER, SAIGON_TIER } from './fixtures/saigon-tier';

// Tier 1 comes from the shared product table via the fixture, not from a number
// written here. The comment above this line used to say "1 USDC entry, 5% fee", and
// the vault charges 10% (tier 1 measured on chain: feeBps 1000). A spec that repeats
// a price is asserting against a second truth; the guard in
// src/test/e2e-tier-constants.test.ts is what keeps this honest.
const TIER_AMOUNT = SAIGON_TIER.amount;
const TIER_FEE_BPS = SAIGON_TIER.feeBps;
const GAME_COINFLIP = 0;
const TIER_ID = SAIGON_TIER.id;

const DEPOSIT_PER_PLAYER = SAIGON_DEPOSIT_PER_PLAYER;
const PARTIAL_WITHDRAW = parseUnits('5', 6); // 5 USDC partial

saigonTest.describe('F2-P0 Saigon RED-5 · withdraw lifecycle', () => {
  // W2 includes a real VRF callback — generous timeout. W1 is fast but lives in the
  // same describe; the per-test setTimeout below tightens W1 individually.
  saigonTest.setTimeout(300_000);

  saigonTest('W1: deposit → partial withdraw → invariant holds', async ({ playerA }) => {
    // W1 has no VRF — tighten timeout for the deposit + withdraw + reads path.
    saigonTest.setTimeout(120_000);

    // Snapshot baseline BEFORE deposit. The delta-based invariant assertion at
    // the end is outcome-independent of pre-test orphan USDC in the Vault.
    const snapshot = await captureInvariantSnapshot([playerA.address]);

    // 1. Deposit DEPOSIT_PER_PLAYER USDC for player A.
    await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_PER_PLAYER);

    // 2. Withdraw PARTIAL_WITHDRAW from the vault back to the wallet.
    const { withdrawTx, withdrawBlock } = await withdrawAsPlayerSaigon(
      playerA.privateKey,
      PARTIAL_WITHDRAW,
    );
    expect(withdrawTx).toMatch(/^0x[0-9a-fA-F]{64}$/);

    // 3. Block-pinned delta reads on the withdraw block — vault -= amount,
    // USDC wallet += amount. Atomic to the withdraw tx, immune to any VRF
    // callback that may credit the player between wall-clock reads.
    const vaultBalanceBefore = await getSaigonVaultBalance(playerA.address, withdrawBlock - 1n);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const vaultBalanceAfter = await getSaigonVaultBalance(playerA.address, withdrawBlock);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const usdcBalanceBefore = await getSaigonUsdcBalance(playerA.address, withdrawBlock - 1n);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const usdcBalanceAfter = await getSaigonUsdcBalance(playerA.address, withdrawBlock);
    expect(vaultBalanceBefore).toBeGreaterThanOrEqual(PARTIAL_WITHDRAW);

    expect(vaultBalanceBefore - vaultBalanceAfter).toBe(PARTIAL_WITHDRAW);
    expect(usdcBalanceAfter - usdcBalanceBefore).toBe(PARTIAL_WITHDRAW);

    // 4. Fund-safety invariant DELTA must hold after the deposit + withdraw cycle.
    // Net delta on player vault balance == DEPOSIT_PER_PLAYER - PARTIAL_WITHDRAW;
    // delta vault USDC balance == same. The assertion verifies books balance.
    await assertInvariantPreservedSince(snapshot, [playerA.address]);
  });

  saigonTest(
    'W2: full duel → winner withdraws prize → invariant holds',
    async ({ operator, playerA, playerB }) => {
      // Unblocked by PR vault-vrf-gas-formula-l2 (engram #1543). VRF callback now
      // clears the L2 priority floor after the Vault upgrade.
      saigonTest.slow();

      // Snapshot invariant baseline BEFORE any mutation.
      const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);

      // 1. Both deposit enough for tier entry + residual. Capture deposit
      // blocks so the winner's pre-duel vault balance can be read block-pinned
      // (immune to any other player's duel resolving concurrently).
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- deposits kept sequential for deterministic test ordering
      const { depositBlock: depositBlockA } = await depositAsPlayerSaigon(
        playerA.privateKey,
        DEPOSIT_PER_PLAYER,
      );
      const { depositBlock: depositBlockB } = await depositAsPlayerSaigon(
        playerB.privateKey,
        DEPOSIT_PER_PLAYER,
      );

      // 2. Create the duel — its mining block bounds the event scan and the
      // post-resolve delta reads.
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- createDuel depends on both deposits being mined on-chain (effect dependency the linter can't see)
      const { duelId, createdBlock, preQueueBlock } = await createDuelFromQueueAsPlayerSaigon({
        p1Pk: playerA.privateKey,
        p2Pk: playerB.privateKey,
        p1: playerA.address,
        p2: playerB.address,
        gameType: GAME_COINFLIP,
        tierId: TIER_ID,
      });

      // 3. Wait for the REAL VRF callback on Saigon.
      const resolved = await waitForDuelResolvedSaigon(duelId, createdBlock);
      assertWinnerLegitimate(resolved.winner, playerA.address, playerB.address);

      // 4. Identify winner — pk and pre-deposit block of whichever address matches.
      const winnerIsA = resolved.winner.toLowerCase() === playerA.address.toLowerCase();
      const winnerPk = winnerIsA ? playerA.privateKey : playerB.privateKey;
      const winnerDepositBlock = winnerIsA ? depositBlockA : depositBlockB;

      // Winner's vault balance JUST BEFORE this test's deposit. That's our
      // baseline — the "residual + prize" the test computes is everything THIS
      // test added on top of it.
      const winnerVaultPreTest = await getSaigonVaultBalance(
        resolved.winner,
        winnerDepositBlock - 1n,
      );
      // After the duel resolves, vault has (pre-test residual + deposit - entry + prize).
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const winnerVaultPostDuel = await getSaigonVaultBalance(
        resolved.winner,
        resolved.resolvedBlock,
      );
      expect(winnerVaultPostDuel).toBeGreaterThan(winnerVaultPreTest); // sanity: winner profit

      // 5. Winner withdraws the FULL post-duel balance (drives vault → 0 only if
      // the pre-test residual was 0; otherwise just empties everything in there
      // including any prize from prior tests that already credited the player).
      const withdrawAmount = winnerVaultPostDuel;
      const { withdrawBlock } = await withdrawAsPlayerSaigon(winnerPk, withdrawAmount);

      // 6. Deltas block-pinned to the withdraw tx: vault → 0, USDC wallet += withdrawAmount.
      const winnerVaultAfter = await getSaigonVaultBalance(resolved.winner, withdrawBlock);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const winnerUsdcBefore = await getSaigonUsdcBalance(resolved.winner, withdrawBlock - 1n);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const winnerUsdcAfter = await getSaigonUsdcBalance(resolved.winner, withdrawBlock);
      expect(winnerVaultAfter).toBe(0n);
      expect(winnerUsdcAfter - winnerUsdcBefore).toBe(withdrawAmount);

      // 7. Prize math sanity — net contribution of THIS test to the winner's
      // vault (post-duel balance minus pre-test residual) equals
      // (DEPOSIT - tier entry) + prize. Subtracting pre-test residual isolates
      // this test's effect from any balance the player accumulated previously.
      const netFromThisTest = winnerVaultPostDuel - winnerVaultPreTest;
      const pot = TIER_AMOUNT * 2n;
      const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10_000n;
      const expectedPrize = pot - expectedFee;
      const expectedNet = DEPOSIT_PER_PLAYER - TIER_AMOUNT + expectedPrize;
      expect(netFromThisTest).toBe(expectedNet);

      // 8. Fund-safety invariant DELTA — must hold after the winner withdraws.
      await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
    },
  );
});
