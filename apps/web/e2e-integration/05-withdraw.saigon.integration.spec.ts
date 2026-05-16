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
 * @security `withdraw()` is NEVER paused (CLAUDE.md / AGENTS.md). This spec is the
 *   runtime proof against real Saigon that the contract honours that contract — the
 *   invariant assertion at the end catches a regression where withdraw silently
 *   double-debits or skips the safeTransfer that hands USDC back to the player.
 */

import { parseUnits } from 'viem';
import {
  getSaigonUsdcBalance,
  getSaigonVaultBalance,
  saigonPublicClient,
} from './fixtures/chain-helpers.saigon';
import {
  assertInvariantPreservedSince,
  assertWinnerLegitimate,
  captureInvariantSnapshot,
  createDuelAsOperatorSaigon,
  depositAsPlayerSaigon,
  waitForDuelResolvedSaigon,
  withdrawAsPlayerSaigon,
} from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';

const TIER_AMOUNT = parseUnits('5', 6); // tier 1 = 5 USDC entry
const TIER_FEE_BPS = 500; // 5%
const GAME_COINFLIP = 0;
const TIER_ID = 1;

const DEPOSIT_PER_PLAYER = parseUnits('20', 6); // 20 USDC each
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

    // Sequential balance reads — vault and USDC depend on the deposit tx
    // having mined. Parallelising would race the RPC against post-deposit
    // state and the delta asserts below become flaky.
    const vaultBalanceBefore = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const usdcBalanceBefore = await getSaigonUsdcBalance(playerA.address);
    expect(vaultBalanceBefore).toBeGreaterThanOrEqual(PARTIAL_WITHDRAW);

    // 2. Withdraw PARTIAL_WITHDRAW from the vault back to the wallet.
    const { withdrawTx } = await withdrawAsPlayerSaigon(playerA.privateKey, PARTIAL_WITHDRAW);
    expect(withdrawTx).toMatch(/^0x[0-9a-fA-F]{64}$/);

    // 3. Verify balance deltas: vault -= amount, USDC wallet += amount.
    const vaultBalanceAfter = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const usdcBalanceAfter = await getSaigonUsdcBalance(playerA.address);

    expect(vaultBalanceBefore - vaultBalanceAfter).toBe(PARTIAL_WITHDRAW);
    expect(usdcBalanceAfter - usdcBalanceBefore).toBe(PARTIAL_WITHDRAW);

    // 4. Fund-safety invariant DELTA must hold after the deposit + withdraw cycle.
    // Net delta on player vault balance == DEPOSIT_PER_PLAYER - PARTIAL_WITHDRAW;
    // delta vault USDC balance == same. The assertion verifies books balance.
    await assertInvariantPreservedSince(snapshot, [playerA.address]);
  });

  saigonTest('W2: full duel → winner withdraws prize → invariant holds', async ({
    operator,
    playerA,
    playerB,
  }) => {
    // BLOCKED-BY: tech-debt/vault-vrf-gas-formula-l2 — engram #1543. W2 depends on
    //   the real VRF callback to resolve the duel; the deployed Vault uses the
    //   legacy L2-invalid gas formula `basefee*2 + 20 gwei` which never triggers
    //   the coordinator's fulfillment. Same root cause as 04-full-duel.saigon.
    //   Alt coverage: W1 above (deposit + partial withdraw + invariant on-chain)
    //   plus hardhat-local 05-withdraw.integration.spec.ts W2 (MockVRF, full lifecycle).
    //   Skip is placed INSIDE the test fn (not at describe scope) so the sibling
    //   W1 test above remains active — describe-scope `test.skip(true, ...)` would
    //   skip the entire describe block per Playwright semantics.
    saigonTest.skip(
      true,
      'BLOCKED-BY: tech-debt/vault-vrf-gas-formula-l2 — engram #1543. VRF callback never fires on Saigon real. Alt coverage: W1 above + hardhat 05-withdraw W2.',
    );
    saigonTest.slow();

    // Snapshot invariant baseline BEFORE any mutation.
    const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);

    // 1. Both deposit enough for tier entry + residual.
    await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_PER_PLAYER);
    await depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_PER_PLAYER);

    // 2. Capture fromBlock BEFORE createDuel so the event scan covers the resolution.
    const fromBlock = await saigonPublicClient.getBlockNumber();
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const { duelId } = await createDuelAsOperatorSaigon({
      operatorPk: operator.privateKey,
      p1: playerA.address,
      p2: playerB.address,
      gameType: GAME_COINFLIP,
      tierId: TIER_ID,
    });

    // 3. Wait for the REAL VRF callback on Saigon.
    const resolved = await waitForDuelResolvedSaigon(duelId, fromBlock);
    assertWinnerLegitimate(resolved.winner, playerA.address, playerB.address);

    // 4. Identify winner — pk of whichever address matches.
    const winnerIsA = resolved.winner.toLowerCase() === playerA.address.toLowerCase();
    const winnerPk = winnerIsA ? playerA.privateKey : playerB.privateKey;

    const winnerVaultBefore = await getSaigonVaultBalance(resolved.winner);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const winnerUsdcBefore = await getSaigonUsdcBalance(resolved.winner);

    // After a duel, winner's vault = (deposit - entry) + prize. Strictly greater
    // than the entry itself, so full-withdraw is the most aggressive test path —
    // drives the vault balance to 0 and forces the invariant to re-balance.
    const withdrawAmount = winnerVaultBefore;
    expect(withdrawAmount).toBeGreaterThan(TIER_AMOUNT); // sanity: winner profit

    // 5. Winner withdraws their entire vault balance.
    await withdrawAsPlayerSaigon(winnerPk, withdrawAmount);

    // 6. Deltas: vault → 0, USDC wallet += withdrawAmount.
    const winnerVaultAfter = await getSaigonVaultBalance(resolved.winner);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const winnerUsdcAfter = await getSaigonUsdcBalance(resolved.winner);
    expect(winnerVaultAfter).toBe(0n);
    expect(winnerUsdcAfter - winnerUsdcBefore).toBe(withdrawAmount);

    // 7. Prize math sanity — withdrawn amount equals pre-duel residual + prize.
    const pot = TIER_AMOUNT * 2n;
    const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10_000n;
    const expectedPrize = pot - expectedFee;
    const expectedResidual = DEPOSIT_PER_PLAYER - TIER_AMOUNT;
    expect(withdrawAmount).toBe(expectedResidual + expectedPrize);

    // 8. Fund-safety invariant DELTA — must hold after the winner withdraws.
    await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
  });
});
