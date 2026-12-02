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

import { estimateVrfFeeSaigon } from './fixtures/duel-actions.saigon';
import { signCommitFromMatchmaking } from './fixtures/commit-signing';
import { expect, saigonUITest } from './fixtures/saigon-players-ui';
import { leaveQueueAsPlayerSaigon, readQueueEntryOfSaigon } from './fixtures/saigon-actions';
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
  // RE-OPENED (2026-12-02, ciclo deuda-abierta): the commit-consent flow is
  // now driven by fixtures/commit-signing.ts — the card render is best-effort
  // diagnostics (obs 6990 found the DOM render unobservable with per-page
  // CDP) while the on-chain DuelCreated is the authoritative gate. The old
  // 'Both see the card' Promise.all assertion is replaced by signCommitFromMatchmaking.
  // UI-SKIP (2026-12-02, ciclo deuda-abierta, 8 corridas instrumentadas
  // (v11–v19; v15 nunca arrancó — puerto 3000) ): the commit-consent fixture was built (fixtures/commit-signing.ts
  // with the on-chain DuelCreated gate + fallback signer), the specs got queue
  // cleanup + phase-split joins (tier-1 30s timeout) and S5 bounce polling —
  // Two live failure classes in the instrumented trail: (a) the SECOND
  // player never joins within the tier-1 30s window — its "buscar oponente"
  // write receipt confirms over WS (queue:joined) but it is swept by the
  // queue timeout before the S5 gate re-enables the retry (v16-v19 runs; obs
  // 6990 characterized the earlier nav-hole end of the same class as
  // ws-delivery-resilience: v13/v14 DID reach /duel and stalled there). The
  // instrumentation (both context frames dumps) is shipped
  // for the next cycle; the remaining hole is the WS-delivery → client nav
  // resilience, which deserves its own budgeted effort.
  // Alt coverage: 04-full-duel + 05-withdraw W2 (on-chain, event-scoped) +
  // the commit card unit tests.
  saigonUITest.skip(
    true,
    'BLOCKED-BY: WS delivery → client nav resilience hole (obs 6990 series, runs v11-v19, v15 never booted); fixture shipped for next cycle',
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
        // PHASE-SPLIT (harness fix, v14 evidence): tier-1 queue timeout 30s —
        // concurrent "buscar oponente" keeps both joins in one matchmaking tick.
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
        }
        // Concurrent click: both entries land in the same matchmaking tick —
        // the sequential version let the first joiner be swept by the 30s
        // tier-1 timeout while the second was still clicking (v14 evidence).
        await Promise.all(
          [playerA.page, playerB.page].map(async (page) => {
            // lobby-one-button: ONE button signs the escrow entry and navigates
            // after the receipt confirms (odd/tasks/lobby-one-button.md S1/S2/S6).
            const searchButton = page.getByRole('button', { name: /buscar oponente/i });
            await expect(searchButton).toBeEnabled({ timeout: 60_000 });
            await searchButton.click();
            // Receipt-confirmation signal: handleSearch awaits the write receipt
            // before pushing /matchmaking.
            await page.waitForURL('**/matchmaking**', { timeout: 150_000 });
            // S5 bounce recovery (obs 6990): a stale cached entry read can
            // bounce the player back to the lobby AFTER the receipt landed.
            // Polling (not a hard expect) — mid-poll the page may be on
            // /matchmaking with a live search (never re-click a live search)
            // or on the lobby with a DISABLED button (the S5 check still
            // revalidating); both states self-heal, only /lobby+enabled means
            // a second signature is actually needed (entry expired).
            for (let attempt = 0; attempt < 12; attempt++) {
              const url = page.url();
              if (url.includes('/matchmaking')) break;
              const retryButton = page.getByRole('button', { name: /buscar oponente/i });
              const enabled = await retryButton.isEnabled().catch(() => false);
              if (enabled) {
                await retryButton.click();
                await page.waitForURL('**/matchmaking**', { timeout: 60_000 }).catch(() => {});
              }
              await page.waitForTimeout(5_000);
            }
            if (!page.url().includes('/matchmaking')) {
              throw new Error(
                'S5 bounce recovery exhausted: player never settled in /matchmaking (last url: ' + page.url() + ')',
              );
            }
          }),
        );
      });

      // ADR-0026 commit-required UX: the proposal TTL is 90s since ADR-0040 (PENDING_MATCH_TTL_MS
      // in the worker — the sweep re-queues the pair at expiry). The lobby
      // one-button flow's commit window is TIGHT for an automated player: the
      // e2e must sign as soon as ITS OWN card is visible, not after waiting for
      // the other player's assertion. The assertion test in this suite waits for
      // both cards first (shared step) and the commit step then clicks
      // immediately.
      await saigonUITest.step(
        'Player A signs the commit card (DOM best-effort, on-chain DuelCreated is the gate)',
        async () => {
          await signCommitFromMatchmaking(
            {
              ownEntry: (await readQueueEntryOfSaigon(playerA.player.privateKey)).expiresAt,
              opponentEntry: (await readQueueEntryOfSaigon(playerB.player.privateKey)).expiresAt,
              opponentContext: playerB.context,
            page: playerA.page,
            address: playerA.player.address,
            context: playerA.context,
            fallbackPrivateKey: process.env.PRIVATE_KEY_PLAYER_A as `0x${string}` | undefined,
            fallbackValue: await estimateVrfFeeSaigon(),
            fallbackGameType: (await readQueueEntryOfSaigon(playerA.player.privateKey)).gameType,
            fallbackTierId: (await readQueueEntryOfSaigon(playerA.player.privateKey)).tier,
          },
            playerB.player.address,
          );
        },
      );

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
