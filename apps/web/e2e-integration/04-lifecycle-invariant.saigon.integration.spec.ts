/**
 * Saigon F2-P0 RED-4 (UI flow) — Full lifecycle + invariant + withdraw via UI on Saigon.
 *
 * @status SCAFFOLDING — `test.skip(true, ...)` inheriting the wagmi v2 + Next 16
 *   dev disconnect cycle (engram-#1099/#1101). Same blocker as the hardhat sibling
 *   (`04-lifecycle-invariant.integration.spec.ts`). Reactivation is one-line `.skip`
 *   removal once the deposit UI flow can drive approve→deposit through to click in
 *   the integration browser.
 *
 *   On-chain side of the lifecycle + withdraw is covered by:
 *     - `04-full-duel.saigon.integration.spec.ts` (full lifecycle with real VRF)
 *     - `05-withdraw.saigon.integration.spec.ts` (winner withdraws prize on-chain)
 *
 * @design When activated, this spec drives the UI state machine end-to-end on
 *   Saigon real: connect → deposit UI → lobby → queue → match → REAL VRF callback
 *   → result UI → withdraw UI → invariant holds. Provides the proof that the
 *   user-facing flow correctly orchestrates the on-chain state, not just that
 *   the on-chain state is correct.
 */

import { type Address, parseUnits } from 'viem';
import { getSaigonUsdcBalance, getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
import {
  assertInvariantPreservedSince,
  captureInvariantSnapshot,
} from './fixtures/saigon-actions';
import { saigonUITest, expect } from './fixtures/saigon-players-ui';
import { connectWalletUI } from './fixtures/wallet-mock';

const DEPOSIT = parseUnits('10', 6);

saigonUITest.describe('F2-P0 Saigon RED-4 · lifecycle invariant + withdraw (UI)', () => {
  // BLOCKED-BY: deposit UI post-connect bug (engram-#1099 / #1101). Same root cause
  //             and alt coverage path as 03-two-player-match.saigon. On Saigon the
  //             additional latency of real VRF compounds the UI cycle issue but the
  //             root cause is identical. Alt coverage:
  //             04-full-duel.saigon.integration.spec.ts (lifecycle + invariant on-chain)
  //             + 05-withdraw.saigon.integration.spec.ts (winner withdraw on-chain).
  //             Lift this skip when the local hardhat sibling's skip lifts.
  saigonUITest.skip(
    true,
    'Blocked by deposit UI post-connect (engram-#1099 superseded — see comment above). ' +
      'Alt coverage: 04-full-duel.saigon + 05-withdraw.saigon (on-chain).',
  );
  saigonUITest(
    'full duel + invariant holds + winner withdraws + invariant still holds',
    async ({ playerA, playerB }) => {
      saigonUITest.slow();
      const players = [playerA.player.address, playerB.player.address] as readonly Address[];
      const snapshot = await captureInvariantSnapshot(players);

      await saigonUITest.step('Both deposit + match + resolve (preconditions)', async () => {
        for (const { page, player } of [playerA, playerB]) {
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await page.goto('/wallet/deposit');
          await connectWalletUI(page, player);
          await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
          await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
          await page.getByRole('button', { name: /depositar 10\.00 usdc/i }).click();
          await expect(page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 60_000 });

          await page.goto('/lobby');
          const tierGrid = page.getByRole('group', { name: /selecciona tu tarifa/i });
          await tierGrid.getByRole('button').first().click();
          await page.getByRole('button', { name: /buscar oponente/i }).click();
        }

        await Promise.all(
          [playerA.page, playerB.page].map((page) =>
            expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({
              timeout: 120_000,
            }),
          ),
        );
      });

      await saigonUITest.step('Invariant holds after duel resolution', async () => {
        await assertInvariantPreservedSince(snapshot, players);
      });

      await saigonUITest.step('Winner balance + loser balance shape', async () => {
        const [balA, balB] = await Promise.all(players.map((p) => getSaigonVaultBalance(p)));
        // Outcome-independent: one player got prize, one absorbed entry.
        const winnerBal = balA > balB ? balA : balB;
        const loserBal = balA > balB ? balB : balA;
        // Winner: residual (5 USDC) + prize (~9.5 USDC after 5% fee on 10 USDC pot).
        // Tolerance accounts for tier feeBps drift if config changes.
        expect(winnerBal).toBeGreaterThan(parseUnits('14.00', 6));
        expect(winnerBal).toBeLessThanOrEqual(parseUnits('15.00', 6));
        // Loser: residual only (deposit - entry = 5 USDC).
        expect(loserBal).toBe(parseUnits('5', 6));
      });

      await saigonUITest.step('Winner withdraws full vault balance to wallet', async () => {
        const [balA, balB] = await Promise.all(players.map((p) => getSaigonVaultBalance(p)));
        const winner = balA > balB ? playerA : playerB;
        const winnerAddress = winner.player.address;

        const usdcBefore = await getSaigonUsdcBalance(winnerAddress);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const vaultBalance = await getSaigonVaultBalance(winnerAddress);

        await winner.page.goto('/wallet/withdraw');
        await winner.page
          .getByRole('button', { name: /seleccionar monto máximo disponible/i })
          .click();
        await winner.page.getByRole('button', { name: /retirar.*usdc/i }).click();
        await expect(winner.page.getByText(/retiro confirmado|withdrawal confirmed/i)).toBeVisible(
          { timeout: 60_000 },
        );

        const usdcAfter = await getSaigonUsdcBalance(winnerAddress);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const vaultAfter = await getSaigonVaultBalance(winnerAddress);
        expect(usdcAfter - usdcBefore).toBe(vaultBalance);
        expect(vaultAfter).toBe(0n);
      });

      await saigonUITest.step('Invariant STILL holds after withdraw', async () => {
        await assertInvariantPreservedSince(snapshot, players);
      });
    },
  );
});
