/**
 * RED-3 (UI flow) — Two-player match via wagmi/Tanto + WS + UI navigation.
 *
 * @status SKIPPED — blocked by the wagmi v2 + Next 16 dev disconnect cycle
 *   (engram #1099 / #1101). The connectWalletUI step never settles to a
 *   stable connected state in dev mode, so the deposit UI never renders
 *   the "Depositar" button. The on-chain side of the same flow is covered
 *   by `03-two-deposits.integration.spec.ts` (bypass UI) and validated.
 *
 *   Re-enable this spec when either:
 *     a) the wagmi UI cycle is fixed (try prod build, dev StrictMode off,
 *        or alternate wagmi store config), OR
 *     b) we add the WS matchmaking layer on top of the bypass and need to
 *        cover queue:join → match:found → duel:resolved over the wire.
 */

import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

test.describe('F2-P0 RED-3 · two-player match', () => {
  // BLOCKED-BY: wagmi v2 + Next 16 + wallet-mock provider connect handshake
  // does not complete in the integration browser. After clicking "Conectar
  // billetera", the button stays `[active]` but wagmi never transitions to
  // a connected state — "Desconectar billetera" never appears.
  //
  // Fixes APPLIED on 2026-05-18 that did NOT resolve this:
  //   1. Env propagation — prepare-stack.ts writes addresses before
  //      `next` compiles (engram architecture/e2e-integration-stack-prepare).
  //   2. CSP localhost — proxy.ts now relaxes connect-src under
  //      NEXT_PUBLIC_INTEGRATION_MODE=true so localhost wallet-bridge
  //      reaches us in production runtime.
  //   3. `next build && next start` for integration — under the (refuted)
  //      hypothesis that React.StrictMode dev-mode double-invocation caused
  //      the disconnect cycle (engram-#1102).
  //
  // PARTIALLY UNBLOCKED 2026-05-18 (engrams #1614, #1615, #1618). Cleared:
  //   - Connect handshake (#1614, PR #433)
  //   - Deposit UI spec drift (#1615 corrected — DepositPage uses single-button
  //     cascade, not two clicks)
  //   - Wagmi disconnect-on-mount via wallet_revokePermissions / storage persist
  //     (#1618, this PR) — bridge now handles revokePermissions, integration
  //     wagmi config uses noopStorage.
  // STILL BLOCKED on the lobby/matchmaking UI flow downstream (queue join +
  // match:found over WS). Tracked separately; alt coverage retained via
  // 03-two-deposits + 04-full-duel + 05-withdraw bypass-UI specs.
  test.skip(
    true,
    'Connect+deposit cascade FIXED 2026-05-18 (engrams #1614/#1615/#1618). Lobby/matchmaking UI flow downstream remains untested via UI — see new tech-debt entry for the next session.',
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
        await connectWalletUI(page, player);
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
