/**
 * RED-3 — Two-player match + VRF resolution (worker + WS + VRF bot).
 *
 * Verifies that:
 *   1. Both players join the queue for the same game + tier
 *   2. The worker pairs them within the matchmaking timeout
 *   3. The MockVRF bot auto-fulfills the randomness request
 *   4. Both clients receive `match:found` and `duel:resolved` over WS
 *   5. Exactly one player sees "¡Ganaste!", the other sees "Perdiste"
 *
 * If THIS test fails but RED-1/2 pass, the bug is in: worker matchmaking,
 * VRF bot listener, WS message routing, or the result animation. The WS
 * interceptor narrows it further by surfacing what messages actually
 * arrived in what order.
 *
 * @red Expected to FAIL until worker is configured to talk to local chain
 *   and VRF bot is spawned in globalSetup.
 */

import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

test.describe('F2-P0 RED-3 · two-player match', () => {
  test('A + B match → MockVRF resolves → exactly one winner', async ({ playerA, playerB }) => {
    test.slow(); // Lifecycle test legitimately takes 30-60s

    await test.step('Both connect + deposit 10 USDC', async () => {
      for (const { page, player } of [playerA, playerB]) {
        await page.goto('/wallet/deposit');
        await connectWalletUI(page, player);
        await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
        await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
        await page.getByRole('button', { name: /depositar 10\.00 usdc/i }).click();
        await expect(page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 30_000 });
      }
    });

    await test.step('Both navigate to lobby and join queue (Cara o cruz, tier 1 USDC)', async () => {
      for (const { page } of [playerA, playerB]) {
        await page.goto('/lobby');
        // 'Cara o cruz' is the default game (game=0). Tier 1 USDC = first tier.
        const tierGrid = page.getByRole('group', { name: /selecciona tu tarifa/i });
        await tierGrid.getByRole('button').first().click();
        await page.getByRole('button', { name: /buscar oponente/i }).click();
        await page.waitForURL('**/matchmaking**');
      }
    });

    await test.step('Both receive match:found over WS', async () => {
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          expect(page.getByText(/¡oponente encontrado!/i)).toBeVisible({ timeout: 15_000 }),
        ),
      );
    });

    await test.step('Both navigate to duel page', async () => {
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          page.waitForURL('**/duel**', { timeout: 15_000 }),
        ),
      );
    });

    await test.step('VRF resolves and exactly one player wins', async () => {
      // MockVRF bot fulfills within ~1s (no real VRF delay)
      const resultsP = [playerA.page, playerB.page].map(async (page) => {
        await expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({
          timeout: 20_000,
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

    await test.step('WS protocol: queue:join → match:found → duel:resolved (exactly-once)', async () => {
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
