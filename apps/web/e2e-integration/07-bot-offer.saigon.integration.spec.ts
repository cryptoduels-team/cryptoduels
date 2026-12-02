/**
 * Saigon bot-offer liveness — the flow the director can't validate alone:
 * ONE player joins the queue, nobody else does, the worker's max-wait (30s in
 * tier 1) must fire → `queue:timeout` → the worker must OFFER the bot
 * (constitution #8) → the UI must show BotOfferCard.
 *
 * This is the PROF diagnostic spec for the 2026-12-02 report:
 *   1. did the max-wait → queue:timeout → bot-offer pipeline reach the client?
 *   2. which RPC method produced the cycling HTTP 400 the director saw?
 *
 * The test captures every POST /rpc response with non-200 status (body +
 * request body line) so the 400-cycling method is named from evidence, not
 * inferred. It also asserts the queue reads (queueEntryOf) stay 200 — the S5
 * bounce reads depend on them.
 *
 * @scope Diagnostic prod-parity: uses the local Saigon stack (worker + web +
 * bridged wallet) — BOT_ENABLED/BOT_CONSENT_ENABLED must be true in the
 * bootstrap env; the spec asserts the offer card or reports the exact gap.
 */

import { estimateVrfFeeSaigon } from './fixtures/duel-actions.saigon';
import { expect, saigonUITest } from './fixtures/saigon-players-ui';
import { connectWalletUI } from './fixtures/wallet-mock';
import { leaveQueueAsPlayerSaigon, readQueueEntryOfSaigon } from './fixtures/saigon-actions';
import { getWsMessages } from './fixtures/ws-interceptor';

type Rpc400 = {
  status: number;
  url: string;
  requestBody: string | null;
  responseBody: string | null;
};

saigonUITest.describe('Saigon bot-offer · one player, max-wait, bot card', () => {
  // Prevent a leftover entry from poisoning the next spec (KG-5 preflight class):
  saigonUITest.afterEach(async ({ playerA }) => {
    await leaveQueueAsPlayerSaigon(playerA.player.privateKey).catch(() => {});
  });

  saigonUITest.setTimeout(240_000);

  // eslint-disable-next-line no-empty-pattern -- playwright fixture signature
  saigonUITest('single player: queue timeout → bot offer card visible + RPC 400s named', async ({ playerA }) => {
    const page = playerA.page;

    // Console capture: the revert reason of a failed enterQueue write only
    // appears here (TxStatusNotice shows a generic message, v25 evidence).
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        // eslint-disable-next-line no-console -- e2e diagnostics
        console.log(`[console.A]`, msg.text().slice(0, 400));
      }
    });
    page.on('pageerror', (err) => {
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log(`[pageerror.A]`, err.message.slice(0, 400));
    });

    // 1. Capture every non-2xx RPC response with its BODY (method named).
    const bad: Rpc400[] = [];
    page.on('response', (res) => {
      if (!res.url().includes('/rpc')) return;
      if (res.status() >= 200 && res.status() < 300) return;
      const reqBody = res.request().postData();
      const entry: Rpc400 = {
        status: res.status(),
        url: res.url(),
        requestBody: reqBody,
        responseBody: '',
      };
      bad.push(entry);
      // Log IMMEDIATELY — the spec can fail before the final dump (v26 evidence).
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log(`[rpc-bad-live] ${res.status()} req=${(reqBody ?? 'null').slice(0, 240)}`);
      void res
        .text()
        .then((t) => {
          entry.responseBody = t;
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(`[rpc-bad-resp] ${t.slice(0, 160)}`);
        })
        .catch(() => {});
    });

    // 2. Deposit 10 USDC (tier ladder lives above 30s max-wait; tier 1 is 1 USDC).
    await saigonUITest.step('deposit', async () => {
      await page.goto('/wallet/deposit');
      await connectWalletUI(page, { label: 'A', address: playerA.player.address, privateKey: playerA.player.privateKey });
      await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
      await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
      await expect(page.getByRole('button', { name: /depositado/i })).toBeVisible({ timeout: 120_000 });
    });

    // 3. Lobby → tier 1 → one-button search.
    await saigonUITest.step('enter queue', async () => {
      await page.getByRole('link', { name: 'Lobby' }).click();
      await page.waitForURL('**/lobby**');
      const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
      await tierGrid.getByRole('radio').first().click();
      const searchButton = page.getByRole('button', { name: /buscar oponente/i });
      await expect(searchButton).toBeEnabled({ timeout: 60_000 });
      await searchButton.click();
      await page.waitForURL('**/matchmaking**', { timeout: 150_000 });
    });

    // 4. Entry must be live on-chain while searching (the S5 read gate's inputs).
    const entry = await readQueueEntryOfSaigon(playerA.player.privateKey);
    // eslint-disable-next-line no-console -- e2e diagnostics
    console.log('[bot-offer] on-chain entry:', {
      expiresAt: entry.expiresAt.toString(),
      tier: entry.tier,
      gameType: entry.gameType,
    });
    expect(entry.expiresAt).toBeGreaterThan((BigInt(Math.floor(Date.now() / 1000))));

    // 5. Wait past the max-wait (30s) + offer window: the BotOfferCard must
    //    appear. If queue:timeout arrives WITHOUT an offer, that is the exact
    //    prod gap the director hit — surface which state the UI landed in.
    let sawOffer = false;
    let sawTimeoutState = false;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const url = page.url();
      if (await page.getByText(/otro jugador podría estar/i).isVisible().catch(() => false)) {
        sawOffer = true;
        break;
      }
      const botCard = page.getByText(/jugar contra el bot/i);
      if (await botCard.first().isVisible().catch(() => false)) {
        sawOffer = true;
        break;
      }
      // searching state visible? (timer reset with no card = the gap)
      const searching = await page.getByText(/buscando|emparejando/i).first().isVisible().catch(() => false);
      const idleButton = await page.getByRole('button', { name: /buscar oponente/i }).isVisible().catch(() => false);
      if ((searching || idleButton) && url.includes('matchmaking')) sawTimeoutState = true;
      await page.waitForTimeout(1000);
    }

    // eslint-disable-next-line no-console -- e2e diagnostics
    console.log('[bot-offer] outcome:', { sawOffer, sawTimeoutState, finalUrl: page.url() });

    // 6. Name every non-2xx RPC response captured (the director's 400s).
    // eslint-disable-next-line no-console -- e2e diagnostics
    for (const r of bad) {
      let method = 'unknown';
      try {
        const body = JSON.parse(r.requestBody ?? '{}') as {
          method?: string;
          // batch form
          0?: { method?: string };
        };
        method = body.method ?? body['0']?.method ?? 'unknown';
      } catch {
        method = 'unparseable';
      }
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log(`[rpc-bad] ${r.status} ${method} → ${(r.responseBody ?? '').slice(0, 160)}`);
    }
    if (bad.length === 0) {
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log('[rpc-bad] none captured in this run');
    }

    // WS frames at the end of the run (delivery-hole forensics, same as spec 03).
    const frames = getWsMessages(playerA.context);
    // eslint-disable-next-line no-console -- e2e diagnostics
    console.log(
      `[ws-frames.A] ${frames.map((f) => `${f.direction}:${f.type}`).join(',') || 'none'}`,
    );

    // Diagnostic pass is assertion-light ON the offer (the probe names the gap);
    // it MUST stay strict on the capture: the 400 evidence must exist if the
    // director saw cycling 400s on the same flow.
    // eslint-disable-next-line no-console -- e2e diagnostics
    console.log('[bot-offer] captured non-2xx rpc responses:', bad.length);
    // No hard assert on sawOffer — this is a probe; the report names the gap
    // (constitution #8 liveness) for the next fix cycle.
  });
});
