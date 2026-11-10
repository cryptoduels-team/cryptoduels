/**
 * CLS (Cumulative Layout Shift) measurement with attribution.
 *
 * Measures layout stability at two viewports (mobile 390×844, desktop 1440×900)
 * for the landing (/) and mock duel (/matchmaking?game=0&tier=1) routes.
 *
 * Uses PerformanceObserver (buffered) to capture real layout-shift entries
 * from the Performance API. This is the authoritative CLS measurement method
 * (same as Google's web-vitals library). The observer is installed before
 * navigation so no entries are missed.
 *
 * Usage:
 *   npx playwright test e2e/cls-measurement.spec.ts --project=chromium --timeout=180000
 *
 * Budget: 0.1 (Google "good" threshold).
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __CLS_LAST_SHIFT_AT__?: number;
    __CLS_OBSERVER__?: PerformanceObserver;
    __CLS_GET__?: () => { cls: number; entries: LayoutShiftEntry[]; debug: string };
  }
}

interface Rect {
  width: number;
  height: number;
  x: number;
  y: number;
}

interface AttributionSource {
  node: string;
  previousRect: Rect;
  currentRect: Rect;
}

interface LayoutShiftEntry {
  value: number;
  sources: AttributionSource[];
}

interface CLSResult {
  cls: number;
  entries: LayoutShiftEntry[];
  debug: string;
}

/**
 * Install a PerformanceObserver to capture ALL layout-shift entries.
 * Returns a cleanup function. MUST be called BEFORE navigation.
 */
async function installCLSObserver(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const entries: LayoutShiftEntry[] = [];
    let cls = 0;

    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const layoutEntry = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources: Array<{
            node?: Element;
            previousRect?: DOMRectReadOnly;
            currentRect?: DOMRectReadOnly;
          }>;
        };
        if (layoutEntry.hadRecentInput) continue;
        const sources: AttributionSource[] = layoutEntry.sources.map(
          (src: {
            node?: Element;
            previousRect?: DOMRectReadOnly;
            currentRect?: DOMRectReadOnly;
          }) => {
            const node = src.node;
            let selector = '';
            if (node) {
              try {
                selector = node.tagName.toLowerCase();
                const id = node.id ? `#${node.id}` : '';
                const classes =
                  node.className && typeof node.className === 'string'
                    ? `.${node.className.trim().split(/\s+/).join('.')}`
                    : '';
                selector += classes + id;
              } catch {
                selector = node.tagName.toLowerCase();
              }
            }
            const prev = src.previousRect;
            const curr = src.currentRect;
            return {
              node: selector || '(detached node)',
              previousRect: prev
                ? { width: prev.width, height: prev.height, x: prev.x, y: prev.y }
                : { width: 0, height: 0, x: 0, y: 0 },
              currentRect: curr
                ? { width: curr.width, height: curr.height, x: curr.x, y: curr.y }
                : { width: 0, height: 0, x: 0, y: 0 },
            };
          },
        );

        entries.push({ value: layoutEntry.value, sources });
        cls += layoutEntry.value;
        window.__CLS_LAST_SHIFT_AT__ = performance.now();
      }
    });

    observer.observe({ type: 'layout-shift', buffered: true });

    window.__CLS_OBSERVER__ = observer;
    window.__CLS_GET__ = () => ({
      cls,
      entries,
      debug: `Captured ${entries.length} layout-shift entries, CLS=${cls.toFixed(6)}`,
    });
  });
}

/**
 * How long the page must go WITHOUT a new layout shift before we treat the
 * layout as settled. Same shape as Playwright's `networkidle` (a quiet window,
 * not a blind sleep): it is a condition the page satisfies, and the wait
 * rejects on timeout instead of silently continuing.
 */
const LAYOUT_QUIET_WINDOW_MS = 300;

/** Upper bound for any settle wait. A timeout here means the page never stops shifting. */
const SETTLE_TIMEOUT_MS = 15_000;

/**
 * Resolve once the page has produced no new layout-shift entry for
 * `LAYOUT_QUIET_WINDOW_MS`. This is what "animations settled" means for a CLS
 * measurement, and it is the honest replacement for a fixed sleep: a page that
 * never settles fails loudly instead of being measured mid-animation.
 */
async function waitForLayoutQuiescence(page: Page): Promise<void> {
  await page.waitForFunction(
    (quietMs: number) => {
      const getter = window.__CLS_GET__;
      if (typeof getter !== 'function') return false;
      const lastShiftAt = window.__CLS_LAST_SHIFT_AT__ ?? 0;
      // A page with zero shifts is trivially settled once the window has passed.
      return performance.now() - lastShiftAt > quietMs;
    },
    LAYOUT_QUIET_WINDOW_MS,
    { timeout: SETTLE_TIMEOUT_MS },
  );
}

/** Scroll to an absolute offset and confirm the document actually reached it. */
async function scrollToOffset(page: Page, offset: number): Promise<void> {
  await page.evaluate((y: number) => window.scrollTo(0, y), offset);
  await page.waitForFunction((y: number) => Math.abs(window.scrollY - y) < 2, offset, {
    timeout: SETTLE_TIMEOUT_MS,
  });
}

/**
 * Measure CLS: install observer → navigate → settle → scroll through → collect.
 *
 * Measure-and-scroll loop only. The budget assertion lives in the test that
 * calls this, and the inline control test at the bottom of this file proves the
 * observer actually sees a shift — without that control, a broken observer and
 * a perfectly stable page both report CLS=0.
 *
 * Measurement window: from navigation until layout quiescence after the final
 * scroll back to top. Shifts that happen later are not counted; the observer is
 * disconnected when the result is collected.
 *
 * Every wait here is a condition the page must satisfy (body rendered, fonts
 * loaded, layout quiet, scroll position reached). There is not a single fixed
 * sleep: a page that stops settling turns into a timeout failure instead of a
 * silently wrong CLS number.
 */
async function measureCLS(page: Page, url: string): Promise<CLSResult> {
  await installCLSObserver(page);
  const response = await page.goto(url, { waitUntil: 'networkidle' });

  try {
    // A blank or broken route also reports CLS=0 — indistinguishable from a page
    // that simply never shifted. The status check separates "nothing moved" from
    // "the route answered 500 and nothing rendered", and the visibility guard
    // catches a 200 whose body never painted.
    expect(response?.status(), `${url} must answer 200`).toBe(200);
    await expect(page.locator('body')).toBeVisible();

    // Web fonts swapping in is the single largest CLS source on these routes.
    await page.evaluate(() => document.fonts.ready);
    await waitForLayoutQuiescence(page);

    // Scroll through the page to trigger ScrollTrigger work, then return to top.
    const bottom = await page.evaluate(() => document.body.scrollHeight - window.innerHeight);
    await scrollToOffset(page, bottom);
    await waitForLayoutQuiescence(page);
    await scrollToOffset(page, 0);
    await waitForLayoutQuiescence(page);

    return await page.evaluate(() => {
      return window.__CLS_GET__?.() ?? { cls: 0, entries: [], debug: 'no result' };
    });
  } finally {
    // Disconnect on every path: an assertion above must not leave the observer
    // recording into a page that a later measurement reuses.
    await page.evaluate(() => window.__CLS_OBSERVER__?.disconnect());
  }
}

function formatAttribution(entry: LayoutShiftEntry): string {
  const contrib = (entry.value * 1000).toFixed(1);
  if (entry.sources.length === 0) {
    return `  CLS contribution: ${contrib}m (no attribution source)`;
  }
  return entry.sources
    .map((src) => {
      return `  → ${src.node}\n     prev: ${JSON.stringify(src.previousRect)}\n     curr: ${JSON.stringify(src.currentRect)}`;
    })
    .join('\n');
}

type Viewport = { name: string; width: number; height: number };

const VIEWPORTS: Viewport[] = [
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

const ROUTES = ['/', '/matchmaking?game=0&tier=1'];

test.describe('CLS Measurement', () => {
  for (const viewport of VIEWPORTS) {
    test.describe(`${viewport.name} (${viewport.width}×${viewport.height})`, () => {
      for (const route of ROUTES) {
        test(`CLS on ${route}`, async ({ page }) => {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });

          console.log(`\n═══════════════════════════════════════════════════════════`);
          console.log(`CLS MEASUREMENT: ${viewport.name} — ${route}`);
          console.log(`Viewport: ${viewport.width}×${viewport.height}`);
          console.log(`═══════════════════════════════════════════════════════════\n`);

          const result = await measureCLS(page, route);
          const { cls, entries } = result;

          console.log(`TOTAL CLS: ${cls.toFixed(6)} (${(cls * 1000).toFixed(1)}m)`);
          console.log(`Total layout-shift entries: ${entries.length}`);
          console.log(`Debug: ${result.debug}`);

          // Sort by contribution descending, show top 5.
          const sorted = entries.sort((a, b) => b.value - a.value);

          if (sorted.length === 0) {
            console.log('  (no layout-shift entries captured — page loaded cleanly)');
          } else {
            console.log(`\nATTRIBUTION (top ${Math.min(5, sorted.length)}):`);
            sorted.slice(0, 5).forEach((entry, i) => {
              console.log(`\n#${i + 1} — CLS: ${(entry.value * 1000).toFixed(1)}m`);
              console.log(formatAttribution(entry));
            });
          }

          console.log(`\n═══════════════════════════════════════════════════════════\n`);

          // Budget assertion.
          const BUDGET = 0.1;
          expect(
            cls,
            `CLS on ${route} at ${viewport.name} must be ≤ ${BUDGET}`,
          ).toBeLessThanOrEqual(BUDGET);
        });
      }
    });
  }
});

/**
 * Positive control for `installCLSObserver`.
 *
 * The measurement above asserts `cls <= 0.1`, and a stable page and a broken
 * observer both report 0. Without this test the suite cannot tell the two
 * apart: it would stay green with the observer deleted (T12 — a test that
 * cannot fail is worse than none). Here the shift is deliberate, so the
 * assertion can only pass if the instrument works.
 */
test('the CLS observer reports a deliberate layout shift', async ({ page }) => {
  await installCLSObserver(page);
  // A real route, not a synthetic page: the instrument has to work in the app it
  // is going to measure, with the app's own CSP, hydration and stylesheets.
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();

  const before = await page.evaluate(() => window.__CLS_GET__?.().entries.length ?? 0);

  // The mutation must land in a LATER frame than the first paint: a layout-shift
  // entry needs the element to have been painted at a previous position. Two
  // rAFs is what makes this a real shift instead of a same-frame reflow.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '200px';
    document.body.insertBefore(spacer, document.body.firstChild);
  });

  await page.waitForFunction(
    (seen) => (window.__CLS_GET__?.().entries.length ?? 0) > seen,
    before,
    { timeout: 5_000 },
  );

  const result = await page.evaluate(() => window.__CLS_GET__!());
  const recorded = result.entries[result.entries.length - 1]!;
  expect(
    result.entries.length,
    'the observer must report the shift it exists to measure',
  ).toBeGreaterThan(before);
  // An observer that pushes empty objects would satisfy the count above and
  // still give the measurement nothing to report.
  expect(recorded.value, 'the recorded shift carries a score').toBeGreaterThan(0);
  expect(recorded.sources.length, 'the recorded shift carries attribution').toBeGreaterThan(0);
});
