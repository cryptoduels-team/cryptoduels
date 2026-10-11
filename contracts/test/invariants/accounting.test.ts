import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { assertAccountingInvariant } from '../helpers/assertions.js';
import { TIER_1 } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withActiveDuelFixture, withDepositsFixture } from '../helpers/fixtures.js';

/**
 * Invariant: sum(balances) + totalEscrow + sum(accumulatedFees) == USDC.balanceOf(vault)
 *
 * This is the core accounting invariant. If it ever breaks, funds are either
 * created from nothing or destroyed — both catastrophic.
 *
 * El helper `assertAccountingInvariant` vive en `helpers/assertions.ts` y se
 * comparte con `multi-tier-escrow.test.ts` y `vault.property.test.ts`.
 */

describe('INV-Accounting (example-based)', () => {
  it('after deposits: sum(balances) == USDC.balanceOf(vault)', async () => {
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } =
      await withDepositsFixture();

    const p1Bal = await vault.read.balances([player1.account.address]);
    const p2Bal = await vault.read.balances([player2.account.address]);
    const escrow = await vault.read.totalEscrow();
    const contractUsdc = await usdc.read.balanceOf([vault.address]);

    // No duels yet, no fees — balances should equal USDC held
    assert.equal(escrow, 0n);
    assert.equal(p1Bal + p2Bal, contractUsdc);

    await assertAccountingInvariant({
      vault,
      usdc,
      players: [player1.account.address, player2.account.address],
      feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
    });
  });

  it('after createDuel: balances reduced, escrow increased, total unchanged', async () => {
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } =
      await withActiveDuelFixture();

    // Each player deposited 100 USDC, tier 1 entry = 5 USDC
    const p1Bal = await vault.read.balances([player1.account.address]);
    const p2Bal = await vault.read.balances([player2.account.address]);
    const escrow = await vault.read.totalEscrow();

    assert.equal(p1Bal, parseUnits('95', 6)); // 100 - 5
    assert.equal(p2Bal, parseUnits('95', 6)); // 100 - 5
    assert.equal(escrow, TIER_1.amount * 2n); // 10 USDC in escrow

    await assertAccountingInvariant({
      vault,
      usdc,
      players: [player1.account.address, player2.account.address],
      feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
    });
  });

  it('after resolveDuel: escrow cleared, winner credited, fees distributed, total unchanged', async () => {
    const { vault, usdc, vrfCoordinator, player1, player2, feeRON, feeTreasury, feeOps } =
      await withActiveDuelFixture();

    // Resolve: seed=0 -> player1 wins (CoinFlip: even = P1)
    await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });

    // Escrow should be cleared
    const escrow = await vault.read.totalEscrow();
    assert.equal(escrow, 0n);

    // Winner should have prize credited
    const p1Bal = await vault.read.balances([player1.account.address]);
    // 95 (remaining after entry) + 9.60 (prize) = 104.60
    assert.equal(p1Bal, parseUnits('95', 6) + parseUnits('9.6', 6));

    // Fees should be distributed
    const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
    const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
    const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
    assert.ok(ronFees + treasuryFees + opsFees > 0n, 'Fees should be > 0');

    // Core invariant holds
    await assertAccountingInvariant({
      vault,
      usdc,
      players: [player1.account.address, player2.account.address],
      feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
    });
  });

  it('after fallback resolution: escrow settled, winner credited, total unchanged', async () => {
    const {
      vault,
      usdc,
      operator,
      player1,
      player2,
      feeRON,
      feeTreasury,
      feeOps,
      testClient,
      publicClient,
    } = await withActiveDuelFixture();

    // Two-step fallback: announce then execute
    await testClient.mine({ blocks: 301 });
    const announceHash = await vault.write.announceFallback([1n], { account: operator.account });
    const announceReceipt = await publicClient.waitForTransactionReceipt({ hash: announceHash });
    const revealAt = BigInt(announceReceipt.blockNumber) + 50n;
    await testClient.mine({ blocks: Number(revealAt - BigInt(announceReceipt.blockNumber)) + 2 });
    await vault.write.executeFallback([1n], { account: operator.account });

    // Escrow should be cleared
    const escrow = await vault.read.totalEscrow();
    assert.equal(escrow, 0n);

    // Exactly one player got the prize = pot - fee (not symmetric refunds)
    const p1Bal = await vault.read.balances([player1.account.address]);
    const p2Bal = await vault.read.balances([player2.account.address]);
    const pot = parseUnits('10', 6); // 2 * 5 USDC
    const expectedPrize = pot - (pot * 400n) / 10000n; // pot - 400bps fee
    const expectedDelta = parseUnits('95', 6) + expectedPrize; // 95 + prize
    assert.ok(p1Bal === expectedDelta || p2Bal === expectedDelta, 'winner got the prize');

    // Core invariant holds
    await assertAccountingInvariant({
      vault,
      usdc,
      players: [player1.account.address, player2.account.address],
      feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
    });
  });
});
