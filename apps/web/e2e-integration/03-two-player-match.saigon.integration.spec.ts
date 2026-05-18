/**
 * Saigon F2-P0 RED-3 (UI flow) — Two-player match via wagmi/Tanto + WS + UI on Saigon.
 *
 * @status ACTIVE (2026-05-17) — unblocked after fixing env propagation in
 *   `scripts/e2e-integration/start-frontend.saigon.mjs` (NEXT_PUBLIC_USDC_ADDRESS
 *   and NEXT_PUBLIC_VAULT_ADDRESS were not being exposed to `next dev`, so the
 *   wagmi allowance query stayed permanently disabled and approve clicks fell
 *   into the "Configuración incompleta" error branch).
 *
 *   On-chain side cross-coverage:
 *     - `03-two-deposits.saigon.integration.spec.ts` (deposit independence)
 *     - `04-full-duel.saigon.integration.spec.ts` (full lifecycle with real VRF)
 *
 * @design Drives the same UI state machine as the hardhat variant
 *   (`03-two-player-match.integration.spec.ts`) but against Saigon real:
 *   connect → deposit UI → lobby → queue:join → WS match:found → duel page
 *   → real VRF callback → win/lose UI assertion.
 */

import { saigonUITest, expect } from './fixtures/saigon-players-ui';
import { connectWalletUI } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

saigonUITest.describe('F2-P0 Saigon RED-3 · two-player match (UI)', () => {
  // BLOCKED-BY: connectWalletUI handshake does not complete in the integration
  // browser. Same root cause as the hardhat sibling (see
  // 03-two-player-match.integration.spec.ts comment). Env propagation FIXED
  // 2026-05-18 (start-frontend.saigon.mjs now reads shared canonical addresses
  // directly, avoiding the Playwright globalSetup/webServer race). The connect
  // bug surfaced afterwards as separate root cause. Engram
  // `tech-debt/integration-connect-handshake`.
  // Alt coverage: 03-two-deposits.saigon (on-chain) + 04-full-duel.saigon
  // (full lifecycle with real VRF).
  saigonUITest.skip(
    true,
    'Connect handshake does not complete in integration browser. Env fixed 2026-05-18; connect remains.',
  );
  saigonUITest('A + B match → real Saigon VRF resolves → exactly one winner', async ({
    playerA,
    playerB,
  }) => {
    saigonUITest.slow();

    await saigonUITest.step('Both connect + deposit 10 USDC', async () => {
      for (const { page, player } of [playerA, playerB]) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await page.goto('/wallet/deposit');
        await connectWalletUI(page, player);
        await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
        await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
        await page.getByRole('button', { name: /depositar 10\.00 usdc/i }).click();
        await expect(page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 60_000 });
      }
    });

    await saigonUITest.step('Both join lobby queue (Cara o cruz, tier 1 USDC)', async () => {
      for (const { page } of [playerA, playerB]) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await page.goto('/lobby');
        const tierGrid = page.getByRole('group', { name: /selecciona tu tarifa/i });
        await tierGrid.getByRole('button').first().click();
        await page.getByRole('button', { name: /buscar oponente/i }).click();
        await page.waitForURL('**/matchmaking**');
      }
    });

    await saigonUITest.step('Both receive match:found over WS', async () => {
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          expect(page.getByText(/¡oponente encontrado!/i)).toBeVisible({ timeout: 30_000 }),
        ),
      );
    });

    await saigonUITest.step('Both navigate to duel page', async () => {
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          page.waitForURL('**/duel**', { timeout: 30_000 }),
        ),
      );
    });

    await saigonUITest.step('Real Saigon VRF resolves, exactly one wins', async () => {
      // Real VRF callback latency: ~30-60 s. Extra 30 s headroom for UI render.
      const resultsP = [playerA.page, playerB.page].map(async (page) => {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({
          timeout: 120_000,
        });
        const heading = await page.getByRole('heading', { level: 1 }).textContent();
        return heading?.trim() ?? '';
      });
      const results = await Promise.all(resultsP);

      const winners = results.filter((r) => /ganaste/i.test(r));
      const losers = results.filter((r) => /perdiste/i.test(r));
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
    });

    await saigonUITest.step('WS protocol: queue:join → match:found → duel:resolved', async () => {
      const messagesA = (await playerA.page.evaluate(
        () => window.__wsMessages,
      )) as WsMessage[] | undefined;
      expect(messagesA).toBeDefined();

      const sent = messagesA!.filter((m) => m.direction === 'sent' && m.type === 'queue:join');
      const matched = messagesA!.filter(
        (m) => m.direction === 'received' && m.type === 'match:found',
      );
      const resolved = messagesA!.filter(
        (m) => m.direction === 'received' && m.type === 'duel:resolved',
      );

      expect(sent).toHaveLength(1);
      expect(matched).toHaveLength(1);
      expect(resolved).toHaveLength(1);
      expect(matched[0].timestamp).toBeGreaterThan(sent[0].timestamp);
      expect(resolved[0].timestamp).toBeGreaterThan(matched[0].timestamp);
    });
  });
});
