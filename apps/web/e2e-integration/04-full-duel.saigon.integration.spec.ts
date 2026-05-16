/**
 * Saigon F2-P0 RED-4 — Full duel lifecycle on Saigon real.
 *
 * Verifies the on-chain duel lifecycle against the official Ronin VRF coordinator:
 *   1. Two players deposit enough USDC to cover the tier entry.
 *   2. Operator (PRIVATE_KEY_OPERATOR) creates a duel on-chain.
 *   3. Saigon VRF coordinator emits randomness — **REAL** beacon callback, ~30-60 s.
 *   4. Vault resolver picks the winner, vault pays `prize = pot - fee`.
 *   5. The fund-safety invariant holds: `sum(balances) + escrows + fees == USDC.balanceOf(vault)`.
 *
 * **Outcome-independent assertions** — unlike the hardhat variant where the VRF seed
 * is deterministic (test bot fulfills with `keccak256(reqHash, salt)`), Saigon VRF
 * seed is decided by Ronin's beacon. We CANNOT assert "winner is player A". What we
 * CAN assert:
 *   - winner is one of {A, B} (assertWinnerLegitimate)
 *   - prize math: `pot - fee == prize`, `fee == pot * tier.feeBps / 10000`
 *   - balance delta sum: `balanceA_after + balanceB_after == balanceA_before + balanceB_before - fee`
 *   - invariant holds globally
 *
 * @design Bypass-UI matchmaking — same rationale as hardhat variant. WS matchmaking
 *   is covered by the worker's unit suite; this spec is the on-chain integration test.
 *
 * @security This is the closest pre-launch proof that real money moves correctly
 *   through the duel lifecycle against real Ronin infrastructure (USDC, VRF, gas).
 *   The invariant assertion at the end is the contract that all funds are accounted
 *   for after a fully-resolved duel.
 */

import { parseUnits } from 'viem';
import { getSaigonVaultBalance, saigonPublicClient } from './fixtures/chain-helpers.saigon';
import {
  assertInvariantPreservedSince,
  assertWinnerLegitimate,
  captureInvariantSnapshot,
  createDuelAsOperatorSaigon,
  depositAsPlayerSaigon,
  waitForDuelResolvedSaigon,
} from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';

const TIER_AMOUNT = parseUnits('5', 6); // tier 1 = 5 USDC entry
const TIER_FEE_BPS = 500; // 5%
const GAME_COINFLIP = 0;
const TIER_ID = 1;

const DEPOSIT_PER_PLAYER = parseUnits('20', 6); // 20 USDC each

saigonTest.describe('F2-P0 Saigon RED-4 · full duel lifecycle (real VRF)', () => {
  // BLOCKED-BY: tech-debt/vault-vrf-gas-formula-l2 — engram #1543. The deployed
  //   Vault at 0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e on Saigon uses the
  //   legacy gas formula `block.basefee*2 + 20 gwei` in `requestRandomness`,
  //   which evaluates to ~22 gwei in L2 post OP-Stack hardfork — below the
  //   priority_fee floor of 20 gwei + actual gas price. VRF coordinator never
  //   processes the callback. First Saigon run (2026-05-16) left duel #80
  //   stuck in ACTIVE indefinitely. Lift this skip when the Vault contract is
  //   upgraded (UUPS) with a calibrated L2 gas formula and re-deployed.
  //   Alt coverage of the on-chain side:
  //     - 03-two-deposits.saigon (deposit independence, invariant)
  //     - 05-withdraw.saigon W1 (deposit → withdraw → invariant)
  //   Plus hardhat-local 04-full-duel.integration.spec.ts (uses MockVRF — covers
  //   resolver outcome, prize/fee math, invariant after lifecycle).
  saigonTest.skip(
    true,
    'BLOCKED-BY: tech-debt/vault-vrf-gas-formula-l2 — engram #1543. Vault VRF gas formula invalid in L2; callback never processed. Alt coverage: 03-two-deposits.saigon + 05-withdraw.saigon W1 + hardhat 04-full-duel.',
  );

  // Spec timeout covers:
  //   - 2 deposits (4 txs)        ~30-40 s
  //   - createDuel + wait         ~5-10 s
  //   - Saigon VRF callback        30-60 s typical, 90 s congested
  //   - DuelResolved event scan    plus poll cadence 1 s
  //   - delta reads + invariant   ~5 s
  // 300 s is generous but Saigon is real network — flakiness recovery > speed.
  saigonTest.setTimeout(300_000);
  saigonTest.slow();

  saigonTest('deposit → createDuel → VRF callback → resolve → invariant', async ({
    operator,
    playerA,
    playerB,
  }) => {
    // Snapshot invariant baseline BEFORE any mutation.
    const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);

    // 1. Both players deposit enough to cover the tier entry plus residual.
    await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_PER_PLAYER);
    await depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_PER_PLAYER);

    const balanceABefore = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const balanceBBefore = await getSaigonVaultBalance(playerB.address);
    expect(balanceABefore).toBeGreaterThanOrEqual(TIER_AMOUNT);
    expect(balanceBBefore).toBeGreaterThanOrEqual(TIER_AMOUNT);

    // 2. Capture fromBlock BEFORE createDuel so the event scan covers the
    // resolution block. Saigon block time ~150 ms — a stale fromBlock would
    // make `waitForDuelResolvedSaigon` miss the event silently.
    const fromBlock = await saigonPublicClient.getBlockNumber();
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const { duelId } = await createDuelAsOperatorSaigon({
      operatorPk: operator.privateKey,
      p1: playerA.address,
      p2: playerB.address,
      gameType: GAME_COINFLIP,
      tierId: TIER_ID,
    });
    expect(duelId).toBeGreaterThan(0n);

    // 3. Wait for the REAL VRF callback. Ronin beacon decides the seed; we
    // poll until `DuelResolved` appears. Outcome cannot be predicted — only
    // the invariant of the outcome can.
    const resolved = await waitForDuelResolvedSaigon(duelId, fromBlock);
    assertWinnerLegitimate(resolved.winner, playerA.address, playerB.address);

    // 4. Verify prize math is outcome-independent: pot = 2 * tier, fee = 5% of pot.
    const pot = TIER_AMOUNT * 2n;
    const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10_000n;
    const expectedPrize = pot - expectedFee;
    expect(resolved.fee).toBe(expectedFee);
    expect(resolved.prize).toBe(expectedPrize);

    // 5. Outcome-independent balance assertion:
    //    delta_sum = (balanceA_after + balanceB_after) - (balanceA_before + balanceB_before)
    //    The pot got escrowed (2 * TIER_AMOUNT out of player balances), then the
    //    prize got credited back to the winner. Net effect on player balances:
    //      delta_sum == prize - pot == -fee
    //    This holds regardless of who won — only the distribution changes.
    const balanceAAfter = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const balanceBAfter = await getSaigonVaultBalance(playerB.address);

    const sumBefore = balanceABefore + balanceBBefore;
    const sumAfter = balanceAAfter + balanceBAfter;
    expect(sumAfter - sumBefore).toBe(-expectedFee);

    // Plus: winner-specific shape. Winner: delta == TIER_AMOUNT - fee (took back
    // their stake + prize). Loser: delta == -TIER_AMOUNT (lost their stake).
    if (resolved.winner.toLowerCase() === playerA.address.toLowerCase()) {
      expect(balanceAAfter - balanceABefore).toBe(TIER_AMOUNT - expectedFee);
      expect(balanceBAfter - balanceBBefore).toBe(-TIER_AMOUNT);
    } else {
      expect(balanceBAfter - balanceBBefore).toBe(TIER_AMOUNT - expectedFee);
      expect(balanceAAfter - balanceABefore).toBe(-TIER_AMOUNT);
    }

    // 6. Fund-safety invariant DELTA — must hold after the full lifecycle.
    await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
  });
});
