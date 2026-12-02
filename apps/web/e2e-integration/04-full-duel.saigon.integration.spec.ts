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
import { getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
import {
  assertWinnerLegitimate,
  createDuelFromQueueAsPlayerSaigon,
  waitForDuelResolvedSaigon,
} from './fixtures/duel-actions.saigon';
import {
  assertInvariantPreservedSince,
  captureInvariantSnapshot,
  depositAsPlayerSaigon,
} from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';
import { SAIGON_DEPOSIT_PER_PLAYER, SAIGON_TIER } from './fixtures/saigon-tier';

// Tier 1 is read from the product table via the fixture. Until now this line said
// "1 USDC entry, 5% fee" and the assertions below compared the vault's real fee
// against 500 bps — while the smooth ladder charges tier 1 at 10 % (measured on chain:
// feeBps 1000). Every duel that resolved would have failed this spec for the wrong
// reason: the test was asserting a price the contract no longer uses.
const TIER_AMOUNT = SAIGON_TIER.amount;
const TIER_FEE_BPS = SAIGON_TIER.feeBps;
const GAME_COINFLIP = 0;
const TIER_ID = SAIGON_TIER.id;

const DEPOSIT_PER_PLAYER = SAIGON_DEPOSIT_PER_PLAYER;

saigonTest.describe('F2-P0 Saigon RED-4 · full duel lifecycle (real VRF)', () => {
  // Spec timeout covers:
  //   - 2 deposits (4 txs)        ~30-40 s
  //   - createDuel + wait         ~5-10 s
  //   - Saigon VRF callback        30-60 s typical, 90 s congested
  //   - DuelResolved event scan    plus poll cadence 1 s
  //   - delta reads + invariant   ~5 s
  // 300 s is generous but Saigon is real network — flakiness recovery > speed.
  saigonTest.setTimeout(300_000);
  saigonTest.slow();

  saigonTest(
    'deposit → createDuel → VRF callback → resolve → invariant',
    async ({ operator, playerA, playerB }) => {
      // Unblocked by PR vault-vrf-gas-formula-l2 (engram #1543, sdd/vault-vrf-gas-formula-l2).
      // The Vault was upgraded (UUPS) so `gasPriceToFulfill = block.basefee + 30 gwei`,
      // and VRF callbacks now clear the L2 priority floor of 20 gwei.

      // Snapshot invariant baseline BEFORE any mutation.
      const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);

      // 1. Both players deposit enough to cover the tier entry plus residual.
      await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_PER_PLAYER);
      await depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_PER_PLAYER);

      // 2. Create the duel and capture its mining block so the event scan and
      // the post-resolve delta reads can be block-pinned (idempotent against
      // any other VRF callback completing concurrently on this vault).
      const { duelId, createdBlock } = await createDuelFromQueueAsPlayerSaigon({
        p1Pk: playerA.privateKey,
        p2Pk: playerB.privateKey,
        p1: playerA.address,
        p2: playerB.address,
        gameType: GAME_COINFLIP,
        tierId: TIER_ID,
      });
      expect(duelId).toBeGreaterThan(0n);

      // Balances at the block just BEFORE createDuel mined. After this block the
      // escrow has been debited from both players' balances; the resolution
      // block will credit the prize back to the winner. These two block-pinned
      // points let us compute the net delta of THIS duel alone.
      const balanceABefore = await getSaigonVaultBalance(playerA.address, createdBlock - 1n);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const balanceBBefore = await getSaigonVaultBalance(playerB.address, createdBlock - 1n);
      expect(balanceABefore).toBeGreaterThanOrEqual(TIER_AMOUNT);
      expect(balanceBBefore).toBeGreaterThanOrEqual(TIER_AMOUNT);

      // 3. Wait for the REAL VRF callback. Ronin beacon decides the seed; we
      // poll until `DuelResolved` appears. Outcome cannot be predicted — only
      // the invariant of the outcome can.
      const resolved = await waitForDuelResolvedSaigon(duelId, createdBlock);
      assertWinnerLegitimate(resolved.winner, playerA.address, playerB.address);

      // 4. Prize math is outcome-independent: pot = 2 × entry, fee = pot × tier.feeBps.
      // Both numbers come from the shared table, so this asserts against the same
      // configuration the vault was deployed with.
      const pot = SAIGON_TIER.pot;
      const expectedFee = SAIGON_TIER.expectedFee;
      const expectedPrize = SAIGON_TIER.expectedPrize;
      expect(resolved.fee).toBe(expectedFee);
      expect(resolved.prize).toBe(expectedPrize);

      // 5. Outcome-independent balance assertion using block-pinned reads:
      //    delta_sum = (balanceA_after + balanceB_after) - (balanceA_before + balanceB_before)
      //    The pot got escrowed (2 * TIER_AMOUNT out of player balances), then the
      //    prize got credited back to the winner. Net effect on player balances:
      //      delta_sum == prize - pot == -fee
      //    This holds regardless of who won — only the distribution changes.
      const balanceAAfter = await getSaigonVaultBalance(playerA.address, resolved.resolvedBlock);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const balanceBAfter = await getSaigonVaultBalance(playerB.address, resolved.resolvedBlock);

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
    },
  );
});
