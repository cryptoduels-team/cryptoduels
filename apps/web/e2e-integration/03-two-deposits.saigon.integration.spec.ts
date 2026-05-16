/**
 * Saigon F2-P0 RED-3 — Two-player deposits on Saigon real (parallel + invariant).
 *
 * Verifies that:
 *   1. Two players can deposit independently in the same Vault without
 *      cross-contamination of `balances[]`.
 *   2. The fund-safety invariant holds with both players present.
 *   3. Sequential AND parallel deposits both leave the chain in the correct state
 *      (no race-condition wei loss).
 *
 * @design Same bypass-UI strategy as RED-2. Different signers, different nonce
 *   sequences (each `depositAsPlayerSaigon` creates its own viem WalletClient).
 *   Parallel section is the real stress: Saigon RPC must accept two near-simultaneous
 *   approves followed by two near-simultaneous deposits without dropping txs.
 *
 * @security Two players sharing one Vault is the foundational scenario for any
 *   duel. If balances mix here, the duel payout math is wrong by definition.
 */

import { parseUnits } from 'viem';
import { getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
import {
  assertInvariantPreservedSince,
  captureInvariantSnapshot,
  depositAsPlayerSaigon,
} from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';

const DEPOSIT_A = parseUnits('10', 6); // 10 USDC
const DEPOSIT_B = parseUnits('25', 6); // 25 USDC

saigonTest.describe('F2-P0 Saigon RED-3 · two-player deposits', () => {
  // Each test does 4 txs (2 approves + 2 deposits). 120 s covers worst-case
  // sequential confirmation latency on the public Saigon RPC.
  saigonTest.setTimeout(120_000);

  saigonTest('A and B deposit different amounts sequentially → balances tracked independently', async ({
    playerA,
    playerB,
  }) => {
    // Snapshot the invariant baseline atomically (single block) BEFORE deposits.
    const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);
    const balanceABefore = snapshot.players.get(playerA.address.toLowerCase()) ?? 0n;
    const balanceBBefore = snapshot.players.get(playerB.address.toLowerCase()) ?? 0n;

    // Sequential deposits — A first, then B. Each must mine before the next
    // call so the wallet client nonce sequence is clean.
    await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_A);
    await depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_B);

    const balanceAAfter = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const balanceBAfter = await getSaigonVaultBalance(playerB.address);

    expect(balanceAAfter - balanceABefore).toBe(DEPOSIT_A);
    expect(balanceBAfter - balanceBBefore).toBe(DEPOSIT_B);

    // Cross-check: A's deposit did not bleed into B's balance and vice versa.
    expect(balanceAAfter - balanceABefore).not.toBe(DEPOSIT_B);
    expect(balanceBAfter - balanceBBefore).not.toBe(DEPOSIT_A);

    // Fund-safety invariant DELTA must hold with both players present.
    await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
  });

  saigonTest('parallel deposits — both succeed, invariant intact', async ({ playerA, playerB }) => {
    const snapshot = await captureInvariantSnapshot([playerA.address, playerB.address]);
    const balanceABefore = snapshot.players.get(playerA.address.toLowerCase()) ?? 0n;
    const balanceBBefore = snapshot.players.get(playerB.address.toLowerCase()) ?? 0n;

    // Parallel — different signers, different nonce sequences. Each
    // depositAsPlayerSaigon constructs its own WalletClient so there is no
    // shared nonce conflict.
    await Promise.all([
      depositAsPlayerSaigon(playerA.privateKey, DEPOSIT_A),
      depositAsPlayerSaigon(playerB.privateKey, DEPOSIT_B),
    ]);

    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const balanceAAfter = await getSaigonVaultBalance(playerA.address);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const balanceBAfter = await getSaigonVaultBalance(playerB.address);

    expect(balanceAAfter - balanceABefore).toBe(DEPOSIT_A);
    expect(balanceBAfter - balanceBBefore).toBe(DEPOSIT_B);

    await assertInvariantPreservedSince(snapshot, [playerA.address, playerB.address]);
  });
});
