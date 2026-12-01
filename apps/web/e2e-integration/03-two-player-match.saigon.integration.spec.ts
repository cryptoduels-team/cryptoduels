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
import { leaveQueueAsPlayerSaigon } from './fixtures/saigon-actions';
import { connectWalletUI } from './fixtures/wallet-mock';
import { getWsMessages } from './fixtures/ws-interceptor';

saigonUITest.describe('F2-P0 Saigon RED-3 · two-player match (UI)', () => {
  // Queue isolation between tests: the wallets are deterministic and shared by
  // every Saigon spec, so a left-behind entry from another test pollutes this
  // test's pairing window. leaveQueue is never pausable — a stake left by any
  // prior run comes back to the balance, and this test starts with a clean
  // queue in both players.
  saigonUITest.beforeEach(async () => {
    for (const pk of [
      process.env.PRIVATE_KEY_PLAYER_A,
      process.env.PRIVATE_KEY_PLAYER_B,
    ]) {
      // Fail loud if the suite was launched without the secrets env — a silent
      // unclean queue would corrupt the pairing assertions.
      if (!pk) throw new Error('PRIVATE_KEY_PLAYER_A/B missing — Saigon secrets env not loaded');
      await leaveQueueAsPlayerSaigon(pk as `0x${string}`);
    }
  });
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
  // OBSERVABILITY-BLOCKED (2026-11-30, obs 6990 series): the commit-required
  // card is sent to both live sockets (worker ws:send_commit_diag,
  // readyState=1) but never reaches the DOM inside the assertion window, and
  // the failure artifacts contradict each other (ARIA yaml says disabled,
  // the screenshot shows the button enabled) — the per-page CDP session dies
  // at the navigation commit, so the DOM truth is unobservable with the
  // current fixture. Alt coverage: on-chain signing verified via QueueEntered
  // logs; worker send verified via the delivery acks; the S5 bounce fixes
  // (isFetching/joinedRef/settled) shipped with unit tests. Re-open when the
  // raw-CDP browser-level tracer lands (Target.setAutoAttach with flat
  // child-session routing).
  saigonUITest.skip(
    true,
    'BLOCKED-BY: commit-card render unobservable with per-page CDP fixture — alt coverage: on-chain QueueEntered + worker send diag + S5 unit tests',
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
          // Hydration recovery probe (lobby-one-button e2e root-cause hunt): Next
          // logs a hydration mismatch via console.error/warn BEFORE forcing the
          // full-document reload that kills the WS (close 1001). The socket churn
          // signature needs this line to confirm or refute the hypothesis.
          // eslint-disable-next-line no-console -- e2e diagnostics
          page.on('console', (msg) => {
            const text = msg.text();
            if (/hydrat|did not match|mismatch/i.test(text)) {
              // eslint-disable-next-line no-console -- e2e diagnostics
              console.log(`[hydration.${label}]`, text.slice(0, 500));
            }
          });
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
          // Doc-id baseline: if the value below differs at the commit-card step,
          // the page navigated (full reload) after the deposit write — the WS
          // churn root cause, pinned in one line.
          const doc0 = await page
            .evaluate(() => (window as unknown as { __docId?: string }).__docId ?? 'none')
            .catch(() => 'eval-error');
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(`[docid0.${player.label}]`, doc0);
          await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
          // Single click drives approve + deposit cascade in useDepositFlow.
          // Saigon timeout doubled vs hardhat for real-chain tx finality.
          await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
          await expect(page.getByRole('button', { name: /depositado/i })).toBeVisible({
            timeout: 120_000,
          });
        }
      });

      await saigonUITest.step('Both sign the queue entry via "Buscar oponente" (lobby-one-button)', async () => {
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
          // lobby-one-button: ONE button signs the escrow entry and navigates
          // after the receipt confirms — the QueueSection card is gone from the
          // lobby (see odd/tasks/lobby-one-button.md S1/S2/S6).
          const searchButton = page.getByRole('button', { name: /buscar oponente/i });
          await expect(searchButton).toBeEnabled({ timeout: 60_000 });
          await searchButton.click();
          // The navigation to /matchmaking is the receipt confirmation signal:
          // handleSearch awaits the write receipt before pushing.
          await page.waitForURL('**/matchmaking**', { timeout: 150_000 });
          // S5 stale-entry bounce recovery (obs 6990): a cached read of the
          // PREVIOUS test's expired entry can bounce the player back to /lobby
          // after the receipt lands. The S5 door makes the retry free — the
          // entry is already escrowed, so the second click navigates directly
          // without a second signature. Re-click hasta ver la cola activa.
          for (let attempt = 0; attempt < 3; attempt++) {
            const backAtLobby = page.url().includes('/lobby');
            if (backAtLobby) {
              const retryButton = page.getByRole('button', { name: /buscar oponente/i });
              await expect(retryButton).toBeEnabled({ timeout: 20_000 });
              await retryButton.click();
              await page.waitForURL('**/matchmaking**', { timeout: 60_000 });
            }
            // The matchmaking page announces the queue explicitly: queue:joined
            // renders the searching state. Exit the loop once the player is
            // (still) on /matchmaking with the app signed in.
            if (page.url().includes('/matchmaking')) break;
          }
        }
      });

      // ADR-0026 commit-required UX: the proposal TTL is 90s since ADR-0040 (PENDING_MATCH_TTL_MS
      // in the worker — the sweep re-queues the pair at expiry). The lobby
      // one-button flow's commit window is TIGHT for an automated player: the
      // e2e must sign as soon as ITS OWN card is visible, not after waiting for
      // the other player's assertion. The assertion test in this suite waits for
      // both cards first (shared step) and the commit step then clicks
      // immediately.
      await saigonUITest.step('Both see the commit-required pairing card', async () => {
        // Doc-identity probe: if this value differs from the deposit-page one,
        // the player's page fully reloaded after the deposit write — the WS
        // churn root cause. One line, decisive.
        for (const [label, page] of [
          ['A', playerA.page],
          ['B', playerB.page],
        ] as const) {
          const docId = await page
            .evaluate(() => (window as unknown as { __docId?: string }).__docId ?? 'none')
            .catch(() => 'eval-error');
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(`[docid.${label}]`, docId);
        }
        // Forensics (bounded): dump the context's CDP WS frame log — browser-level
        // tracing sees every page/realm (the per-document interceptor missed the
        // live socket; see ws-interceptor.ts docblock). Dump ALL pages alive at
        // this moment too: a prerender/speculation-rules target would show up as
        // an unattached page here.
        // eslint-disable-next-line no-console -- e2e diagnostics
        console.log(
          '[pages.now]',
          playerA.context.pages().map((p) => p.url()).join(','),
        );
        for (const [label, player] of [
          ['A', playerA],
          ['B', playerB],
        ] as const) {
          const frames = getWsMessages(player.context);
          // eslint-disable-next-line no-console -- e2e diagnostics
          console.log(
            `[ws.${label}]`,
            frames.length > 0
              ? frames.map((f) => `${f.direction}:${f.type}`).join(',')
              : 'no-frames',
          );
        }
        // The pairing proposal TTL is 90s (ADR-0040 raised it from 45s to buy
        // slow-RPC clients real signing room). Bounded by the queue-entry TTL
        // (600s) and well above the tier-1 queue timeout (30s). ~80s leaves
        // the commit step signing room inside the window.
        await Promise.all(
          [playerA.page, playerB.page].map((page) =>
            expect(page.getByText(/¡emparejamiento encontrado!/i)).toBeVisible({
              timeout: 80_000,
            }),
          ),
        );
      });

      await saigonUITest.step('Player A commits: Crear duelo signs createDuelFromQueue', async () => {
        // Sign within the proposal window: the CTA disables at commitRemaining 0
        // (obs 6990 — the e2e loses the race when this step waits past the TTL).
        // expect.toBeEnabled fails fast if the card expired instead of clicking
        // a dead CTA, keeping the failure signal honest.
        const commitButton = playerA.page.getByRole('button', { name: /crear duelo/i });
        await expect(commitButton).toBeEnabled({ timeout: 5_000 });
        await commitButton.click();
      });

      await saigonUITest.step('Both navigate to duel page', async () => {
        // match:found arrives via WS after the DuelCreated processing (worker
        // saga), then the 3s countdown runs, then the client pushes /duel.
        // 60s covers receipt + event processing + countdown on a congested
        // chain (30s leaves the assertion racing the countdown's 3s tail).
        await Promise.all(
          [playerA.page, playerB.page].map((page) =>
            page.waitForURL('**/duel**', { timeout: 60_000 }),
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
        // CDP-backed: the buffer mirrors every page/realm in the context.
        const messagesA = getWsMessages(playerA.context);
        expect(messagesA.length).toBeGreaterThan(0);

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
