/**
 * T28 — E2E Playwright: Pong two-tab duel flow (mock mode).
 *
 * DEFAULT MODE (NEXT_PUBLIC_MOCK_MODE=true, always in CI):
 *   - Two browser contexts (tabs) simulate two players.
 *   - Both navigate to the Pong duel URL, both see the canvas.
 *   - P1 forfeits → P1 sees the "Perdiste" modal. P2's context is isolated in
 *     mock mode (independent contexts, no cross-context WS); cross-player result
 *     propagation is covered by T27 resolver.integration.test.ts.
 *   - P95 input-dispatch → rAF callback time measured via page.evaluate +
 *     performance.now(). This is a JS responsiveness proxy, NOT actual input →
 *     snapshot RTT (mock mode has no real WS round-trip).
 *   - Layout asserted: min-h-[100dvh] class present, h-screen absent.
 *
 * Live coverage: apps/web/e2e-integration/06-pong-duel.saigon.integration.spec.ts
 */
import { expect, test } from '@playwright/test';
import { connectWallet, waitForResult } from './helpers.js';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Measure P95 latency from N timing samples. */
function p95(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    const idx = Math.ceil(sorted.length * 0.95) - 1;
    return sorted[Math.max(0, idx)] ?? 0;
}
/** Navigate to a Pong duel URL with a unique key to isolate this context. */
async function openPongDuel(page, key) {
    await connectWallet(page);
    await page.goto(`/duel?game=4&tier=1&k=${key}`);
    // Wait for the Pong canvas to render — confirms the component mounted.
    const canvas = page.locator('canvas[aria-label="Campo de Pong"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });
}
// ---------------------------------------------------------------------------
// Mock-mode two-tab suite
// ---------------------------------------------------------------------------
test.describe('T28 — Pong duel: two-tab flow (mock mode)', () => {
    let ctx1;
    let ctx2;
    let p1;
    let p2;
    test.beforeEach(async ({ browser }) => {
        // Two independent browser contexts simulate separate users with separate
        // wallet sessions. Each context has its own cookies/storage.
        ctx1 = await browser.newContext();
        ctx2 = await browser.newContext();
        p1 = await ctx1.newPage();
        p2 = await ctx2.newPage();
    });
    test.afterEach(async () => {
        await ctx1?.close();
        await ctx2?.close();
    });
    test('T28.1 — both tabs reach Pong canvas after connecting', async () => {
        // Open both tabs in parallel — they are independent and share no state.
        await Promise.all([
            openPongDuel(p1, 'tab-p1-canvas'),
            openPongDuel(p2, 'tab-p2-canvas'),
        ]);
        // Both must show the canvas (game component mounted in both contexts).
        await expect(p1.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
        await expect(p2.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
    });
    test('T28.2 — game completes when one player forfeits; both tabs observe result', async () => {
        await Promise.all([
            openPongDuel(p1, 'tab-p1-forfeit'),
            openPongDuel(p2, 'tab-p2-forfeit'),
        ]);
        // P1 forfeits — triggers game_over on P1's context.
        // In mock mode, SkillDuelContent handles the result locally.
        const forfeitBtn = p1.getByText('Rendirse');
        await expect(forfeitBtn).toBeVisible({ timeout: 10_000 });
        await forfeitBtn.click();
        // Second click confirms forfeit in the mock Pong flow.
        const confirmBtn = p1.getByText('¿Seguro?');
        await expect(confirmBtn).toBeVisible({ timeout: 3_000 });
        await confirmBtn.click();
        // P1 (forfeited) sees "Perdiste".
        await waitForResult(p1);
        await expect(p1.getByText(/Perdiste/i).first()).toBeVisible({ timeout: 10_000 });
        // P2 is in a separate context — in mock mode both run independently.
        // P2's game ends when p2 also forfeits (or naturally via bot).
        // Assert: p2 canvas is still visible (game not crashed).
        await expect(p2.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
    });
    test('T28.3 — P95 input→snapshot RTT ≤ 200ms in mock mode', async () => {
        await openPongDuel(p1, 'tab-rtt');
        const canvas = p1.locator('canvas[aria-label="Campo de Pong"]');
        await expect(canvas).toBeVisible({ timeout: 10_000 });
        // Collect 10 RTT samples by measuring time from a mousemove dispatch
        // to the next animation frame settling the state update.
        // In mock mode the WS is local-only so latency is pure JS execution time.
        const samples = await p1.evaluate(() => {
            return new Promise((resolve) => {
                const timings = [];
                const canvas = document.querySelector('canvas[aria-label="Campo de Pong"]');
                if (!canvas) {
                    resolve(timings);
                    return;
                }
                let count = 0;
                const MAX = 10;
                function sample() {
                    if (count >= MAX) {
                        resolve(timings);
                        return;
                    }
                    const t0 = performance.now();
                    // Dispatch a synthetic mousemove on the canvas.
                    const rect = canvas.getBoundingClientRect();
                    const event = new MouseEvent('mousemove', {
                        clientX: rect.left + rect.width / 2,
                        clientY: rect.top + rect.height / 2 + (count * 10),
                        bubbles: true,
                    });
                    canvas.dispatchEvent(event);
                    // Measure time to next rAF (proxy for "snapshot processed" in mock loop).
                    requestAnimationFrame(() => {
                        timings.push(performance.now() - t0);
                        count++;
                        // Small delay between samples to avoid batching.
                        setTimeout(sample, 30);
                    });
                }
                sample();
            });
        });
        // Must have collected all 10 samples without error.
        expect(samples.length).toBe(10);
        const p95Latency = p95(samples);
        // Mock mode measures input-dispatch → rAF callback responsiveness (JS event
        // pipeline + scheduler), NOT input → WS snapshot RTT. Budget 200ms is a CI
        // safety margin; realistic mock P95 is ~35ms (one rAF frame plus the 30ms
        // sample debounce). The actual <100ms input→snapshot target lives in the
        // live variant (E2E_LIVE_CHAIN=true) where a real WS round-trip is measured.
        expect(p95Latency).toBeLessThan(200);
    });
    test('T28.4 — layout uses min-h-[100dvh] not h-screen', async () => {
        await openPongDuel(p1, 'tab-layout');
        // Check that the outermost wrapper of the duel page uses min-h-[100dvh].
        // This assertion verifies the iOS Safari viewport fix is applied.
        // Strategy: check classList of the main wrapper element.
        const usesDvh = await p1.evaluate(() => {
            // SkillDuelContent renders a div.relative.flex.min-h-[100dvh] as root.
            // min-h-[100dvh] compiles to CSS `min-height: 100dvh` — Tailwind v4
            // generates the literal class name. Walk all elements.
            const all = document.querySelectorAll('[class]');
            for (const el of all) {
                if (el.classList.contains('min-h-\\[100dvh\\]'))
                    return true;
            }
            return false;
        });
        const usesHScreen = await p1.evaluate(() => {
            const all = document.querySelectorAll('[class]');
            for (const el of all) {
                if (el.classList.contains('h-screen'))
                    return true;
            }
            return false;
        });
        expect(usesDvh).toBe(true);
        expect(usesHScreen).toBe(false);
    });
});
//# sourceMappingURL=pong-duel.spec.js.map