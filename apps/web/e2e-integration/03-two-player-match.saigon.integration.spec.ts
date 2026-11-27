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

import { expect, saigonUITest } from './fixtures/saigon-players-ui';
import { connectWalletUI } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

saigonUITest.describe('F2-P0 Saigon RED-3 · two-player match (UI)', () => {
  // BLOCKED-BY: same wagmi v2 + wallet-mock handshake bug as the hardhat
  // sibling. Saigon ALSO got the three layer fixes today (CSP relaxation
  // under NEXT_PUBLIC_INTEGRATION_MODE, production build mode in
  // start-frontend.saigon.mjs, addresses from shared canonical SSOT), but the
  // root cause persists. Engram `tech-debt/integration-connect-handshake`.
  // Alt coverage retained: 03-two-deposits.saigon + 04-full-duel.saigon.
  // 2026-05-18: handshake bug FIXED (engram #1614) + spec drift FIXED (engram #1615).
  // Saigon variant still requires PRIVATE_KEY_PLAYER_A/B in `.env.integration.saigon.secrets`
  // and tier-1 USDC funded on both deterministic addresses on Saigon.
  saigonUITest.skip(
    !process.env.PRIVATE_KEY_PLAYER_A || !process.env.PRIVATE_KEY_PLAYER_B,
    'Set PRIVATE_KEY_PLAYER_A/B in .env.integration.saigon.secrets to run this Saigon UI spec.',
  );
  saigonUITest(
    'A + B match → real Saigon VRF resolves → exactly one winner',
    async ({ playerA, playerB }) => {
      saigonUITest.slow();

      await saigonUITest.step('Both connect + deposit 10 USDC', async () => {
        // Forensics first: attach console/pageerror capture before anything can
        // fail silently (an entry write revert must surface in the log).
        for (const [label, page] of [
          ['A', playerA.page],
          ['B', playerB.page],
        ] as const) {
          // eslint-disable-next-line no-console -- e2e diagnostics
          page.on('pageerror', (err) => console.log(`[pageerror.${label}]`, err.message.slice(0, 300)));
          // eslint-disable-next-line no-console -- e2e diagnostics
          page.on('console', (msg) => {
            if (msg.type() === 'error') {
              // eslint-disable-next-line no-console -- e2e diagnostics
              console.log(`[console.${label}]`, msg.text().slice(0, 220));
            }
          });
        }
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
        }
      });

      await saigonUITest.step('Both sign the queue entry in the lobby (QueueSection)', async () => {
        for (const { page } of [playerA, playerB]) {
          // Client-side nav (NOT page.goto): a full reload unloads the page → the
          // browser closes the authed WS with code 1001, churning the session right
          // before matchmaking (engram tech-debt/ws-delivery-resilience). Clicking the
          // FloatingNav link keeps the root WebSocketProvider mounted across the route.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await page.getByRole('link', { name: 'Lobby' }).click();
          await page.waitForURL('**/lobby**');
          // TierGrid uses role="radiogroup" with radio children (a11y improvement, PR #90).
          const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
          await tierGrid.getByRole('radio').first().click();
          // ADR-0036 T5 single door: the on-chain entry is signed HERE, on the
          // same page as "Buscar oponente" — /matchmaking no longer signs it
          // (the write from that route hung; engram L1, director option C).
          await page.getByRole('button', { name: 'Entrar en la cola' }).click();
          // The entry is only active once the real Saigon receipt confirms the
          // write — the waiting card is the on-chain confirmation.
          await expect(page.getByText(/esperando rival/i)).toBeVisible({ timeout: 150_000 });
        }
      });

      await saigonUITest.step('Both search an opponent', async () => {
        for (const [label, page] of [
          ['A', playerA.page],
          ['B', playerB.page],
        ] as const) {
          // Re-assert the tier selection: the optimistic tier state can reset
          // while the waiting card mounts, leaving the search button disabled.
          const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
          await tierGrid.getByRole('radio').first().click();
          const searchButton = page.getByRole('button', { name: /buscar oponente/i });
          await expect(searchButton).toBeEnabled({ timeout: 60_000 });
          await searchButton.click();
          await page.waitForURL('**/matchmaking**');
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(`[search.${label}]`, page.url());
        }
      });

      // ADR-0026 commit-required UX (PR #1749, e2e-verified 2026-11-23 PR #1753):
      // after the tick pairing, each player receives match:commit_required and the
      // Matchmaking UI shows the '¡Emparejamiento encontrado!' card with a
      // 'Crear duelo' CTA. match:found arrives only after the confirmed
      // DuelCreated, which one of the two players signs by pressing the CTA.
      await saigonUITest.step('Both see the commit-required pairing card', async () => {
        // Forensics (bounded): dump each page's WS frame log; a hanging page
        // must not eat the test budget.
        for (const [label, page] of [
          ['A', playerA.page],
          ['B', playerB.page],
        ] as const) {
          const frames = (await Promise.race([
            page
              .evaluate(
                () =>
                  (window as unknown as { __wsMessages?: { direction: string; type: string }[] })
                    .__wsMessages,
              )
              .catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000)),
          ])) as { direction: string; type: string }[] | null;
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(
            `[ws.${label}]`,
            frames ? frames.map((f) => `${f.direction}:${f.type}`).join(',') : 'no-frames',
          );
        }
        // The pairing proposal TTL is 45s: if the card is not there in ~60s it
        // will not arrive, and a longer wait only expires the CTA countdown.
        await Promise.all(
          [playerA.page, playerB.page].map((page) =>
            expect(page.getByText(/¡emparejamiento encontrado!/i)).toBeVisible({
              timeout: 60_000,
            }),
          ),
        );
      });

      await saigonUITest.step('Player A commits: Crear duelo signs createDuelFromQueue', async () => {
        await playerA.page.getByRole('button', { name: /crear duelo/i }).click();
      });

      await saigonUITest.step('Both navigate to duel page', async () => {
        await Promise.all(
          [playerA.page, playerB.page].map((page) =>
            page.waitForURL('**/duel**', { timeout: 30_000 }),
          ),
        );
      });

      await saigonUITest.step('Real Saigon VRF resolves, exactly one wins', async () => {
        // Ronin VRF latency is validator-driven and highly variable: 8s on a good
        // run, but observed up to ~8.6 min (duel 161, engram discovery/sky-mavis-vrf-saigon-outage).
        // 540s caps just under the worker DuelReaper's 600s emergency-cancel (300
        // blocks @ 2s) so a slow-but-successful VRF still lands before the reaper
        // force-cancels — without the 120s cap flaking on normal testnet latency.
        const resultsP = [playerA.page, playerB.page].map(async (page) => {
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({
            timeout: 540_000,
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
        const messagesA = (await playerA.page.evaluate(() => window.__wsMessages)) as
          | WsMessage[]
          | undefined;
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
    },
  );
});
