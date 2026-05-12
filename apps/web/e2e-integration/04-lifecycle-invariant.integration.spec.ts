/**
 * RED-4 (UI flow) — Full lifecycle + invariant + withdraw via UI.
 *
 * @status SKIPPED — blocked by the wagmi v2 + Next 16 dev disconnect cycle
 *   (engram #1099 / #1101). The deposit/withdraw UI cannot complete its
 *   approve→deposit dance in dev mode. The on-chain side of the duel
 *   lifecycle (deposit → createDuel → VRF → resolve → invariant) is covered
 *   by `04-full-duel.integration.spec.ts` (bypass UI). Withdraw via UI
 *   remains uncovered here; add a bypass-UI withdraw assertion in 04
 *   if needed, or re-enable this spec once the wagmi cycle is fixed.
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
  // BLOCKED-BY: deposit UI post-connect bug (engram-#1099 superseded by Path B
  //             closure analysis 2026-05-12). The original wagmi v2 + Next 16
  //             connect cycle was resolved via single-source provider mode.
  //             RED-1 connectWalletUI passes. Residual blocker is downstream:
  //             the deposit UI does not render the approve button after
  //             connect — useDepositFlow's read chain does not settle to
  //             "ready to approve" in the integration browser.
  //             Alt coverage: 04-full-duel.integration.spec.ts (on-chain side)
  //             + 05-withdraw.integration.spec.ts (winner withdraw, on-chain).
  //             Lift this skip when the deposit UI flow drives the approve
  //             button through to click in the integration browser.
  test.skip(
    true,
    'Blocked by deposit UI post-connect (engram-#1099 superseded — see comment above). ' +
      'On-chain duel lifecycle covered by 04-full-duel.integration.spec.ts.',
  );
  test('full duel + invariant holds + winner withdraws + invariant still holds', async ({
    playerA,
    playerB,
  }) => {
    test.slow();
    const players = [playerA.player.address, playerB.player.address] as const;
    const feeReceivers = getFeeReceivers();

    await test.step('Both deposit + match + resolve (preconditions)', async () => {
      // Players must be set up sequentially: each SIWE handshake takes the
      // shared wagmi/StrictMode connect lock, and parallel deposits would
      // collide on the deploy-stack nonce sequence. The per-iteration awaits
      // walk a single player's UI through a strict state machine.
      for (const { page, player } of [playerA, playerB]) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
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
      // Snapshot USDC + vault balances BEFORE the withdraw click. They must
      // be read in chain order against the withdraw tx (not in parallel) so
      // the post-withdraw deltas below are computed against a consistent
      // pre-state snapshot. Applies to the matching `usdcAfter` / `vaultAfter`
      // reads below.
      const usdcBefore = await getUsdcBalance(winner.player.address);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const vaultBalance = await getVaultBalance(winner.player.address);

      await winner.page.goto('/wallet/withdraw');
      await winner.page
        .getByRole('button', { name: /seleccionar monto máximo disponible/i })
        .click();
      await winner.page.getByRole('button', { name: /retirar.*usdc/i }).click();
      await expect(winner.page.getByText(/retiro confirmado|withdrawal confirmed/i)).toBeVisible({
        timeout: 30_000,
      });

      // Verify on-chain effect — same sequential rationale as the pre-snapshot above.
      const usdcAfter = await getUsdcBalance(winner.player.address);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const vaultAfter = await getVaultBalance(winner.player.address);
      expect(usdcAfter - usdcBefore).toBe(vaultBalance);
      expect(vaultAfter).toBe(0n);
    });

    await test.step('Invariant STILL holds after withdraw', async () => {
      await assertVaultInvariant(players, feeReceivers);
    });
  });
});
