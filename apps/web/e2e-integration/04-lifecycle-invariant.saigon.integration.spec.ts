/**
 * Saigon F2-P0 RED-4 (UI flow) — Full lifecycle + invariant + withdraw via UI on Saigon.
 *
 * @status ACTIVE (2026-05-17) — unblocked after fixing env propagation in
 *   `scripts/e2e-integration/start-frontend.saigon.mjs`. Same root cause as the
 *   hardhat sibling (NEXT_PUBLIC_USDC_ADDRESS / NEXT_PUBLIC_VAULT_ADDRESS not
 *   exposed to `next dev`). Fix lives in the start-frontend script
 *   (.env.integration.saigon → NEXT_PUBLIC_* remap before spawn).
 *
 *   On-chain side cross-coverage:
 *     - `04-full-duel.saigon.integration.spec.ts` (full lifecycle with real VRF)
 *     - `05-withdraw.saigon.integration.spec.ts` (winner withdraws prize on-chain)
 *
 * @design Drives the UI state machine end-to-end on Saigon real: connect →
 *   deposit UI → lobby → queue → match → REAL VRF callback → result UI →
 *   withdraw UI → invariant holds. Proves the user-facing flow correctly
 *   orchestrates the on-chain state.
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
  // BLOCKED-BY: wagmi v2 + wallet-mock handshake bug (same as siblings).
  // Setup fixes APPLIED 2026-05-18; root cause is wallet-mock vs wagmi
  // provider semantics. Engram `tech-debt/integration-connect-handshake`.
  // 2026-05-18: handshake bug FIXED (engram #1614) + spec drift FIXED (engram #1615).
  // Saigon variant still requires PRIVATE_KEY_PLAYER_A/B in `.env.integration.saigon.secrets`
  // and the deterministic addresses funded with tier-1 USDC on Saigon.
  saigonUITest.skip(
    !process.env.PRIVATE_KEY_PLAYER_A || !process.env.PRIVATE_KEY_PLAYER_B,
    'Set PRIVATE_KEY_PLAYER_A/B in .env.integration.saigon.secrets to run this Saigon UI spec.',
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
          // Single click drives approve + deposit cascade in useDepositFlow.
          // Saigon timeout doubled vs hardhat for real-chain tx finality.
          await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
          await expect(page.getByRole('button', { name: /depositado/i })).toBeVisible({
            timeout: 120_000,
          });

          await page.goto('/lobby');
          // TierGrid uses role="radiogroup" with radio children (a11y improvement, PR #90).
          const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
          await tierGrid.getByRole('radio').first().click();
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
        // WithdrawPage uses the same single-button cascade; done state renders
        // literal label "Retirado" (engram #1615 spec-drift fix).
        await expect(winner.page.getByRole('button', { name: /^retirado$/i })).toBeVisible({
          timeout: 120_000,
        });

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
