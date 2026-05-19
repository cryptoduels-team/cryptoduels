/**
 * F2-P0 RED-3 (UI flow) — Two-player match via wagmi/Tanto + WS + UI navigation.
 *
 * @status PARTIALLY UNBLOCKED — 2026-05-19 this PR closes the bridge-isolation
 *   layer but a fresh downstream blocker surfaced. Resolved here:
 *     - Bridge `hasUserApproved` persistence between specs in the same
 *       integration run. The wallet-bridge sidecar runs once per session and
 *       keeps approval as a process-level `let`; earlier specs flipped it to
 *       true and wagmi auto-connected before the test's click. Now each
 *       fixture calls `resetBridgeApproval(port)` via `wallet_revokePermissions`
 *       before any page navigation. Engram #1669, fixed.
 *     - Tier locator stale (anti-aplazamiento, opportunistic): `getByRole`
 *       updated from `('group', ...).getByRole('button')` to
 *       `('radiogroup', ...).getByRole('radio')` after PR #90's a11y refactor
 *       moved TierGrid to `role="radiogroup"` and TierCard to `role="radio"`.
 *
 *   Cascade of resolved layers (chronological):
 *     - Connect handshake (#1614, PR #433)
 *     - Deposit cascade single-button (#1615, PR #434)
 *     - Wagmi disconnect-on-mount via wallet_revokePermissions + noopStorage
 *       (#1618, PR #434)
 *     - NEXT_PUBLIC_WS_URL wired in E2E bootstrap (#1640, PR #440)
 *     - DepositPage wallet-aware CTA (#1644, PR #441)
 *     - personal_sign missing in wallet-bridge → SIWE auth failed → WS retry
 *       cascade (#1651, PR #442)
 *     - Auto-connect race via `selectedAddress` in mock provider — wagmi v2
 *       injected connector with `shimDisconnect: false` auto-connected before
 *       the test's explicit click (#1659, PR #442)
 *     - URLSearchParams.get destructure crash on /lobby + /matchmaking + /duel
 *       (#1661, PR #443)
 *     - Bridge hasUserApproved persistence between specs (#1669, this PR)
 *
 *   Still blocked: `match:found` over WS never reaches the matchmaking page.
 *   Both players arrive at /matchmaking but "¡oponente encontrado!" times out
 *   at 15s. Either the WS auth race recurs at /matchmaking mount, the worker
 *   does not pair both queue:join events, or the frontend does not render
 *   match:found. Engram `tech-debt/integration-matchmaking-not-pairing`
 *   tracks the next investigation. Alt coverage via 03-two-deposits +
 *   04-full-duel + 05-withdraw (bypass UI) remains.
 */

import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

test.describe('F2-P0 RED-3 · two-player match', () => {
  // BLOCKED-BY: tech-debt/integration-matchmaking-not-pairing —
  // bridge layer closed in this PR (engram #1669) and the test progresses
  // through connect + deposit + tier select successfully. New blocker:
  // both players arrive at /matchmaking but `match:found` never fires. The
  // test times out at line 105 waiting for "¡oponente encontrado!". Suspected
  // causes: WS auth race at /matchmaking mount, worker not pairing two
  // queue:join events, or frontend not rendering the match:found UI. Tracked
  // in a separate SDD. Alt coverage: 03-two-deposits + 04-full-duel +
  // 05-withdraw (bypass UI). Re-running spec 03 with this skip also restores
  // 05-withdraw W2's assumption that winner vault starts at 0 — without the
  // skip, spec 03's deposits dirty the shared chain state.
  test.skip(
    true,
    'BLOCKED: match:found never reaches /matchmaking — see tech-debt/integration-matchmaking-not-pairing.',
  );
  test('A + B match → MockVRF resolves → exactly one winner', async ({ playerA, playerB }) => {
    test.slow(); // Lifecycle test legitimately takes 30-60s

    await test.step('Both connect + deposit 10 USDC', async () => {
      // Players must connect + deposit sequentially: parallel approvals/deposits
      // would collide on the shared deploy-stack nonce sequence. The per-iteration
      // awaits within this for-of are not "independent calls" — they walk a
      // single player's UI through a strict state machine.
      for (const { page, player } of [playerA, playerB]) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await page.goto('/wallet/deposit');
        // Hydration guard — best practice against the build/start app being
        // mid-hydration when `connectWalletUI` clicks the connect button.
        await page.waitForLoadState('networkidle');
        await connectWalletUI(page, player);

        // Defense-in-depth — wagmi state continuity for 30s post-connect.
        // Originally written as the RED test for engram #1645 (wagmi oscillation
        // via missing personal_sign in the bridge). The pre-fix observable
        // symptom turned out to be a lobby render crash, not a wagmi state
        // flip — useAccount() actually stays connected throughout. This step
        // is retained as a defensive gate against future regressions that
        // would manifest as the originally-suspected oscillation. Explicit
        // 15 × 2s for-loop (NOT expect.poll) catches mid-window flips.
        await test.step(
          'Wagmi state continuity — 30s post-connect (engram #1645 regression)',
          async () => {
            const disconnectBtn = page.getByRole('button', {
              name: 'Desconectar billetera',
              exact: true,
            });
            for (let i = 1; i <= 15; i++) {
              // react-doctor-disable-next-line react-doctor/async-await-in-loop
              await expect(disconnectBtn, `Player ${player.label}: iteration ${i}/15 — useAccount() flipped to disconnected`).toBeVisible({ timeout: 1_000 });
              // react-doctor-disable-next-line react-doctor/async-await-in-loop
              await page.waitForTimeout(2_000);
            }
          },
        );

        await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
        // Single click drives the approve + deposit cascade in useDepositFlow.
        await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
        await expect(page.getByRole('button', { name: /depositado/i })).toBeVisible({
          timeout: 60_000,
        });
      }
    });

    await test.step('Both navigate to lobby and join queue (Cara o cruz, tier 1 USDC)', async () => {
      // Same rationale as the previous loop: lobby/matchmaking flow walks the
      // UI state machine per player and the awaits cannot be parallelized.
      for (const { page } of [playerA, playerB]) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await page.goto('/lobby');
        // 'Cara o cruz' is the default game (game=0). Tier 1 USDC = first tier.
        // TierGrid uses role="radiogroup" (a11y improvement in PR #90), with
        // TierCards as role="radio". The earlier 'group'/'button' locator
        // predated those role changes and silently went stale while spec 03
        // was test.skip(true).
        const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
        await tierGrid.getByRole('radio').first().click();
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
      // MockVRF bot fulfills within ~1s (no real VRF delay).
      // The two awaits inside the .map callback are NOT independent — the
      // `textContent` read depends on the result element already being visible.
      // The outer .map IS parallelised across pages via Promise.all below.
      const resultsP = [playerA.page, playerB.page].map(async (page) => {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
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
