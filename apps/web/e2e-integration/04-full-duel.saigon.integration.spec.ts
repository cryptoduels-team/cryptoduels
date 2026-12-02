/**
 * Saigon F2-P0 RED-4 — Full duel lifecycle on Saigon real.
 *
 * Verifies the on-chain duel lifecycle against the official Ronin VRF coordinator:
 *   1. Two players deposit enough USDC to cover the tier entry.
 *   2. Both players enter the on-chain queue; player 1 creates the duel (ADR-0036).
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
 *   - per-player deltas: winner +entry-fee, loser -entry (block-pinned preQueue→resolved)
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
import { getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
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
    async ({ playerA, playerB }) => {
      // Unblocked by PR vault-vrf-gas-formula-l2 (engram #1543, sdd/vault-vrf-gas-formula-l2).
      // The Vault was upgraded (UUPS) so `gasPriceToFulfill = block.basefee + 30 gwei`,
      // and VRF callbacks now clear the L2 priority floor of 20 gwei.

      // Snapshot invariant baseline BEFORE any mutation.
      const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);

      // 1. Both players deposit enough to cover the tier entry plus residual.
      const depositA = await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_PER_PLAYER);
      const depositB = await depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_PER_PLAYER);

      // 2. Create the duel from the queue; the fixture returns preQueueBlock
      // (the anchor BEFORE any escrow moved) and createdBlock for the scan.
      const { duelId, createdBlock, preQueueBlock } = await createDuelFromQueueAsPlayerSaigon({
        p1Pk: playerA.privateKey,
        p2Pk: playerB.privateKey,
        p1: playerA.address,
        p2: playerB.address,
        gameType: GAME_COINFLIP,
        tierId: TIER_ID,
        anchorBlock:
          depositA.depositBlock > depositB.depositBlock
            ? depositA.depositBlock
            : depositB.depositBlock,
      });
      expect(duelId).toBeGreaterThan(0n);

      // 3. Wait for the REAL VRF callback. Ronin beacon decides the seed; we
      // poll until `DuelResolved` appears. Outcome cannot be predicted — only
      // the invariant of the outcome can.
      const resolved = await waitForDuelResolvedSaigon(duelId, createdBlock);
      assertWinnerLegitimate(resolved.winner, playerA.address, playerB.address);

      // 4. Prize math is outcome-independent: pot = 2 × entry, fee = pot × tier.feeBps.
      expect(resolved.fee).toBe(SAIGON_TIER.expectedFee);
      expect(resolved.prize).toBe(SAIGON_TIER.expectedPrize);

      // 5. Duel-scoped per-player deltas — REAL balance reads anchored on the
      // fixture's preQueueBlock (captured before any enterQueue escrow) and
      // resolvedBlock. Between those blocks the ONLY mutation of THESE two
      // players' vault balances comes from THIS duel's queue flow (the spec's
      // deposits mined BEFORE preQueueBlock), so the deltas are exact:
      //   winner: -entry (escrow) + entry + prize = +prize - entry == entry - fee
      //   loser:  -entry
      // The OLD window anchored at createdBlock - 1n, which is AFTER the
      // escrow debit (enterQueue mines before createDuel) — the anchor moved
      // to preQueueBlock when the fixture migrated to the queue path.
      const balanceABefore = await getSaigonVaultBalance(playerA.address, preQueueBlock);
      const balanceBBefore = await getSaigonVaultBalance(playerB.address, preQueueBlock);
      const balanceAAfter = await getSaigonVaultBalance(playerA.address, resolved.resolvedBlock);
      const deltaA = balanceAAfter - balanceABefore;
      const deltaB =
        (await getSaigonVaultBalance(playerB.address, resolved.resolvedBlock)) - balanceBBefore;

      const winnerIsA = resolved.winner.toLowerCase() === playerA.address.toLowerCase();
      const winnerDelta = winnerIsA ? deltaA : deltaB;
      const loserDelta = winnerIsA ? deltaB : deltaA;
      expect(winnerDelta).toBe(SAIGON_TIER.expectedPrize - SAIGON_TIER.amount);
      expect(loserDelta).toBe(-SAIGON_TIER.amount);
      // Composition: winner's net + loser's net == -fee (fee left the players
      // and went to the fee receivers; nothing else escaped).
      expect(winnerDelta + loserDelta).toBe(-SAIGON_TIER.expectedFee);

      // 6. Fund-safety invariant DELTA — must hold after the full lifecycle.
      await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
    },
  );
});
