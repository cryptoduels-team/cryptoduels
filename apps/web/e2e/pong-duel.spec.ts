/**
 * T28 — E2E Playwright: Pong two-tab duel flow (mock mode).
 *
 * DEFAULT MODE (NEXT_PUBLIC_MOCK_MODE=true, always in CI):
 *   - Two browser contexts (tabs) simulate two players.
 *   - Both navigate to the Pong duel URL, both see the canvas.
 *   - P1 forfeits → P1 sees the "Perdiste" modal, and P2 — an isolated context in
 *     mock mode, with no cross-context WS — must show no result at all: that
 *     isolation is asserted directly. Cross-player result propagation is covered
 *     by T27 resolver.integration.test.ts and by the live spec.
 *   - P95 input-dispatch → rAF callback time measured via page.evaluate +
 *     performance.now(). This is a JS responsiveness proxy, NOT actual input →
 *     snapshot RTT (mock mode has no real WS round-trip): REQ-T6 AC6 bounds the
 *     real round trip at P95 < 100ms over a real network, which only the live
 *     variant measures (playwright.live.config.ts, E2E_LIVE_CHAIN=true).
 *   - Layout asserted: min-h-[100dvh] class present, h-screen absent.
 *
 * Live coverage: apps/web/e2e-integration/06-pong-duel.saigon.integration.spec.ts
 */

import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { connectWallet, waitForResult } from './helpers';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Measure P95 latency from N timing samples. */
function p95(samples: number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil(sorted.length * 0.95) - 1;
  return sorted[Math.max(0, idx)] ?? 0;
}

/** Navigate to a Pong duel URL with a unique key to isolate this context. */
async function openPongDuel(page: Page, key: string): Promise<void> {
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
  let ctx1: BrowserContext;
  let ctx2: BrowserContext;
  let p1: Page;
  let p2: Page;

  test.beforeEach(async ({ browser }: { browser: Browser }) => {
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
    await Promise.all([openPongDuel(p1, 'tab-p1-canvas'), openPongDuel(p2, 'tab-p2-canvas')]);

    // Both must show the canvas (game component mounted in both contexts).
    await expect(p1.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
    await expect(p2.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
  });

  test('T28.2 — forfeit ends the game of the forfeiting tab with a loss; the other tab is unaffected', async () => {
    await Promise.all([openPongDuel(p1, 'tab-p1-forfeit'), openPongDuel(p2, 'tab-p2-forfeit')]);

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

    // Isolation invariant, not a repeat of the canvas check inside openPongDuel:
    // mock mode has no cross-context WS, so P1's forfeit must never reach P2. P2's
    // game stays live and must show no result at all. Cross-player propagation is
    // covered by the live spec and by T27 resolver.integration.test.ts.
    await expect(p2.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible();
    await expect(p2.getByText(/¡Ganaste!|Perdiste|¡Victoria!|Derrota/i)).toHaveCount(0);
  });

  test('T28.3 — input dispatch reaches the next animation frame for ten samples', async () => {
    await openPongDuel(p1, 'pin-rtt');

    const canvas = p1.locator('canvas[aria-label="Campo de Pong"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });

    // Collect 10 RTT samples by measuring time from a mousemove dispatch
    // to the next animation frame settling the state update.
    // In mock mode the WS is local-only so latency is pure JS execution time.
    const samples = await p1.evaluate((): Promise<number[]> => {
      return new Promise((resolve, reject) => {
        const timings: number[] = [];
        const MAX = 10;
        // The canvas is asserted visible just above, but that assertion and this call
        // are two separate round trips: React can unmount the lazily loaded mock in
        // between, and its Suspense fallback is null, so a re-suspend removes the canvas
        // outright. The sampler therefore waits for the canvas instead of demanding it on
        // the first look -- and it re-queries on every sample, because a replaced canvas
        // would make a dispatch land on a detached node and measure nothing real.
        const CANVAS_SELECTOR = 'canvas[aria-label="Campo de Pong"]';
        // Two bounds, because they answer two different questions. One deadline measured
        // from the start would let a gap late in the run fail instantly, once the whole
        // sampler had already spent it; and nothing here bounded the case where the frames
        // never arrive at all, which left the promise unsettled and surfaced as a generic
        // Playwright timeout instead of the diagnostic below.
        const OVERALL_MS = 20_000;
        const CANVAS_GAP_MS = 5_000;

        function describePage(): string {
          const status = document.querySelector('[role="status"]')?.textContent?.trim() ?? '(none)';
          const buttons = [...document.querySelectorAll('button')].map((b) =>
            (b.textContent ?? '').trim(),
          );
          // The question is whether the result is visible to the player.
          // textContent also matches aria-hidden and visually-hidden nodes, so it
          // would let this pass for the wrong reason.
          const ended = /¡Ganaste!|Perdiste|¡Victoria!|Derrota|Empate/i.test(
            // biome-ignore lint/performance/useDomNodeTextContent: visibility is the assertion
            document.body.innerText,
          );
          return `ended=${ended} status="${status}" buttons=${JSON.stringify(buttons)} at=${location.pathname}${location.search}`;
        }

        // The promise settles exactly once, and the overall bound is always cleared, so no
        // path leaves a timer behind after the sampler has finished.
        let settled = false;
        function settle(finish: () => void): void {
          if (settled) return;
          settled = true;
          clearTimeout(overall);
          finish();
        }

        const overall = setTimeout(() => {
          settle(() =>
            reject(
              new Error(
                `the RTT sampler did not finish within ${OVERALL_MS} ms — samples=${timings.length} ${describePage()}`,
              ),
            ),
          );
        }, OVERALL_MS);

        // Resolve the canvas, waiting for it if React has momentarily removed it. The gap
        // bound is measured from the moment the canvas went missing, so a gap late in the
        // run gets the same allowance as the first one.
        function withCanvas(use: (canvas: HTMLCanvasElement) => void): void {
          const found = document.querySelector<HTMLCanvasElement>(CANVAS_SELECTOR);
          if (found) {
            use(found);
            return;
          }

          const missingSince = performance.now();
          const wait = (): void => {
            const canvas = document.querySelector<HTMLCanvasElement>(CANVAS_SELECTOR);
            if (canvas) {
              use(canvas);
              return;
            }
            // Discriminate WHY it is absent. If the match ENDED, the bot finished it, which
            // only happens when the `?k=` scenario neutralisation did not apply. If it did
            // not end, the component unmounted while the game was live. Both are reported
            // rather than guessed at.
            if (performance.now() - missingSince > CANVAS_GAP_MS) {
              settle(() =>
                reject(
                  new Error(`Pong canvas never returned for the RTT sampler — ${describePage()}`),
                ),
              );
              return;
            }
            requestAnimationFrame(wait);
          };
          requestAnimationFrame(wait);
        }

        let count = 0;

        function nextSample(): void {
          if (count >= MAX) {
            settle(() => resolve(timings));
            return;
          }

          withCanvas((canvas) => {
            const t0 = performance.now();
            // Dispatch a synthetic mousemove on the canvas.
            const rect = canvas.getBoundingClientRect();
            canvas.dispatchEvent(
              new MouseEvent('mousemove', {
                clientX: rect.left + rect.width / 2,
                clientY: rect.top + rect.height / 2 + count * 10,
                bubbles: true,
              }),
            );

            // Measure time to next rAF (proxy for "snapshot processed" in mock loop).
            requestAnimationFrame(() => {
              timings.push(performance.now() - t0);
              count++;
              // Small delay between samples to avoid batching.
              setTimeout(nextSample, 30);
            });
          });
        }

        nextSample();
      });
    });

    // Must have collected all 10 samples without error. This is the assertion that
    // holds under parallel CI workers: the canvas stayed mounted and kept accepting
    // dispatches for every sample.
    expect(samples.length).toBe(10);

    const p95Latency = p95(samples);
    // Reported, deliberately NOT asserted. What this measures — input dispatch to the
    // next rAF callback — is a JS scheduler proxy, not the input -> state_snapshot
    // round trip, and it moves with whatever else the two CI workers are running. No
    // product requirement defines a budget for it, so any threshold here is invented
    // by the test: the 200ms value that used to live here was exactly such a margin
    // and made this the suite's only flaky test. REQ-T6 AC6 / REQ-P5 bound the REAL
    // round trip at P95 < 100ms over a real network and remain uncovered (recorded
    // in the spec reconciliation), so inventing a mock-mode bound here would imply
    // coverage the spec does not have.
    test.info().annotations.push({
      type: 'mock-rAF-p95-ms',
      description: p95Latency.toFixed(1),
    });
  });

  test('T28.4 — layout uses min-h-[100dvh] not h-screen', async () => {
    await openPongDuel(p1, 'tab-layout');

    // Check that the outermost wrapper of the duel page uses min-h-[100dvh].
    // This assertion verifies the iOS Safari viewport fix is applied.
    // Strategy: check classList of the main wrapper element.
    const usesDvh = await p1.evaluate((): boolean => {
      // SkillDuelContent renders a div.relative.flex.min-h-[100dvh] as root.
      // min-h-[100dvh] compiles to CSS `min-height: 100dvh` — Tailwind v4
      // generates the literal class name. Walk all elements.
      const all = document.querySelectorAll('[class]');
      for (const el of all) {
        if (el.classList.contains('min-h-[100dvh]')) return true;
      }
      return false;
    });

    const usesHScreen = await p1.evaluate((): boolean => {
      const all = document.querySelectorAll('[class]');
      for (const el of all) {
        if (el.classList.contains('h-screen')) return true;
      }
      return false;
    });

    expect(usesDvh).toBe(true);
    expect(usesHScreen).toBe(false);
  });
});
