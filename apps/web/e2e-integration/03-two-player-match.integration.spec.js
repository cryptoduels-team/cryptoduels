/**
 * F2-P0 RED-3 (UI flow) — Two-player match via wagmi/Tanto + WS + UI navigation.
 *
 * @status UNBLOCKED — 2026-05-19 PR #452 closes the final cascade layer.
 *   Root cause: `scripts/e2e-integration/wallet-bridge.ts` `personal_sign`
 *   was double-hex-encoding the SIWE message. The frontend's viem
 *   `signMessage({ message: plaintext })` sends RPC with
 *   `params: [stringToHex(plaintext), addr]`. The bridge received that hex
 *   string and called `walletClient.signMessage({ message: rawMessage })`,
 *   which viem's `toPrefixedMessage.js:7-8` then ran through `stringToHex`
 *   AGAIN — producing a signature over `EIP191(double-hex(plaintext))`
 *   instead of `EIP191(plaintext_bytes)`. The worker's `siwe.verify` recovered
 *   the wrong address, returned `sigValid: false`, and the WS closed →
 *   reconnect loop ("Conectando al servidor…"). Fix: pass `{ raw }` to viem
 *   so it uses the hex bytes verbatim (engram #1717). Reproducer + fix gate
 *   in `apps/worker/src/auth/siwe.real-integration.test.ts`.
 *
 *   Full cascade of resolved layers (chronological — 12 PRs total):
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
 *     - Bridge hasUserApproved persistence between specs (#1669, PR #444)
 *     - Tier locator stale `group/button` → `radiogroup/radio` (PR #444 anti-aplazamiento)
 *     - Worker matchmaking per-player random game-type mismatch (#1681, PR #445)
 *     - ws-interceptor wrapper missing static fields (#1696b, PR #447)
 *     - useWebSocket cleanup fired on deps change (#1696, PR #447)
 *     - SIWE_DOMAINS=localhost:3000 wired in .env.integration (#1703, PR #448)
 *     - SIWE_VERBOSE_AUTH_LOG diagnostic flag (#1707, PR #449)
 *     - SiweVerifier cleared via real-integration reproducer + WORKER_LOG_FILE
 *       tee (#1714, PR #451)
 *     - wallet-bridge double-hex-encoding fix (#1717, PR #452 — this PR)
 */
import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
test.describe('F2-P0 RED-3 · two-player match', () => {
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
                await test.step('Wagmi state continuity — 30s post-connect (engram #1645 regression)', async () => {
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
                });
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
            await Promise.all([playerA.page, playerB.page].map((page) => expect(page.getByText(/¡oponente encontrado!/i)).toBeVisible({ timeout: 15_000 })));
        });
        await test.step('Both navigate to duel page', async () => {
            await Promise.all([playerA.page, playerB.page].map((page) => page.waitForURL('**/duel**', { timeout: 15_000 })));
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
            const messagesA = (await playerA.page.evaluate(() => window.__wsMessages));
            expect(messagesA).toBeDefined();
            const sent = messagesA.filter((m) => m.direction === 'sent' && m.type === 'queue:join');
            const matched = messagesA.filter((m) => m.direction === 'received' && m.type === 'match:found');
            const resolved = messagesA.filter((m) => m.direction === 'received' && m.type === 'duel:resolved');
            expect(sent).toHaveLength(1);
            expect(matched).toHaveLength(1);
            expect(resolved).toHaveLength(1);
            expect(matched[0].timestamp).toBeGreaterThan(sent[0].timestamp);
            expect(resolved[0].timestamp).toBeGreaterThan(matched[0].timestamp);
        });
    });
});
//# sourceMappingURL=03-two-player-match.integration.spec.js.map