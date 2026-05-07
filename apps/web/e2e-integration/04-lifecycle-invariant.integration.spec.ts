/**
 * RED-4 — Full lifecycle + on-chain invariant + post-duel withdraw.
 *
 * Verifies that:
 *   1. After a duel resolves, the fund-safety invariant holds:
 *        sum(balances) + sum(escrows) + sum(fees) == USDC.balanceOf(vault)
 *   2. The winner's vault balance equals 10 + (10 * (1 - fee)) ≈ 19.96 USDC
 *      (entry returned + opponent's stake minus the configured fee bps)
 *   3. The loser's vault balance is 0
 *   4. The winner can withdraw the full balance to their wallet on-chain
 *      and the vault releases the USDC
 *   5. Invariant STILL holds after withdraw
 *
 * This is the closing test — if RED-1/2/3 pass and this passes, F2-P0
 * MVP is GREEN. If this fails, the bug is in fee math, escrow accounting,
 * or the withdraw path.
 *
 * @red Expected to FAIL until invariant + withdraw work end-to-end.
 */

import { type Address, parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import {
  assertVaultInvariant,
  getUsdcBalance,
  getVaultBalance,
  publicClient,
} from './fixtures/chain-helpers';

const DEPOSIT = parseUnits('10', 6);

// Fee receivers — globalSetup writes these into env for the deployment.
function getFeeReceivers(): readonly Address[] {
  const required = ['FEE_RON_ADDRESS', 'FEE_TREASURY_ADDRESS', 'FEE_OPS_ADDRESS'] as const;
  return required.map((k) => {
    const v = process.env[k];
    if (!v) throw new Error(`Missing ${k} — globalSetup must write it`);
    return v as Address;
  });
}

test.describe('F2-P0 RED-4 · lifecycle invariant + withdraw', () => {
  test('full duel + invariant holds + winner withdraws + invariant still holds', async ({
    playerA,
    playerB,
  }) => {
    test.slow();
    const players = [playerA.player.address, playerB.player.address] as const;
    const feeReceivers = getFeeReceivers();

    await test.step('Both deposit + match + resolve (preconditions)', async () => {
      for (const { page, player } of [playerA, playerB]) {
        await page.goto('/wallet/deposit');
        await connectWalletUI(page, player);
        await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
        await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
        await page.getByRole('button', { name: /depositar 10\.00 usdc/i }).click();
        await expect(page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 30_000 });

        await page.goto('/lobby');
        const tierGrid = page.getByRole('group', { name: /selecciona tu tarifa/i });
        await tierGrid.getByRole('button').first().click();
        await page.getByRole('button', { name: /buscar oponente/i }).click();
      }

      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({ timeout: 30_000 }),
        ),
      );
    });

    await test.step('Invariant holds after duel resolution', async () => {
      await assertVaultInvariant(players, feeReceivers);
    });

    await test.step('Winner has ~19.96 USDC, loser has 0 in vault', async () => {
      const [balA, balB] = await Promise.all(players.map(getVaultBalance));
      const expectedWinner = parseUnits('19.96', 6);
      const winnerBal = balA > balB ? balA : balB;
      const loserBal = balA > balB ? balB : balA;

      // Winner: entry (10) + opponent stake (10) - fee. Tier 1 fee bps comes from config.
      // Tolerance: ±0.10 USDC for any tier-fee variation around 0.04.
      expect(winnerBal).toBeGreaterThanOrEqual(expectedWinner - parseUnits('0.10', 6));
      expect(winnerBal).toBeLessThanOrEqual(parseUnits('20', 6));
      expect(loserBal).toBe(0n);
    });

    await test.step('Winner withdraws full vault balance to wallet', async () => {
      const winner = (await getVaultBalance(playerA.player.address)) > 0n ? playerA : playerB;
      const usdcBefore = await getUsdcBalance(winner.player.address);
      const vaultBalance = await getVaultBalance(winner.player.address);

      await winner.page.goto('/wallet/withdraw');
      await winner.page
        .getByRole('button', { name: /seleccionar monto máximo disponible/i })
        .click();
      await winner.page.getByRole('button', { name: /retirar.*usdc/i }).click();
      await expect(winner.page.getByText(/retiro confirmado|withdrawal confirmed/i)).toBeVisible({
        timeout: 30_000,
      });

      // Verify on-chain effect
      const usdcAfter = await getUsdcBalance(winner.player.address);
      const vaultAfter = await getVaultBalance(winner.player.address);
      expect(usdcAfter - usdcBefore).toBe(vaultBalance);
      expect(vaultAfter).toBe(0n);
    });

    await test.step('Invariant STILL holds after withdraw', async () => {
      await assertVaultInvariant(players, feeReceivers);
    });
  });
});
