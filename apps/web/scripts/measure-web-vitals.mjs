#!/usr/bin/env node
/**
 * Real-browser Core Web Vitals for a built CryptoDuels build.
 *
 * Why this exists: every optimisation on this branch was measured in bytes
 * (`.next/diagnostics/route-bundle-stats.json`). Bytes are necessary and not
 * sufficient — a smaller bundle that still blocks the main thread is not a
 * faster page. This runs the actual app in Chromium, records what the user
 * experiences, and compares it with Google's thresholds.
 *
 * What it measures per route, per run:
 *   - LCP  (Largest Contentful Paint)   good < 2500 ms
 *   - CLS  (Cumulative Layout Shift)    good < 0.1
 *   - TBT  (Total Blocking Time)        lab proxy for INP, good < 200 ms
 *   - INP  (Interaction to Next Paint) when the route has something to click
 *   - JS + total transferred bytes
 *
 * How: Chromium via Playwright (already a dev dependency), `PerformanceObserver`
 * injected before any script runs, and the CDP `Network` domain for byte counts.
 * Medians across runs, because single runs on a laptop are noise.
 *
 * Usage:
 *   pnpm --filter web build
 *   pnpm --filter web start -- --port 3100        # or: node scripts/measure-web-vitals.mjs --base-url ...
 *   node scripts/measure-web-vitals.mjs
 *   node scripts/measure-web-vitals.mjs --json
 *   node scripts/measure-web-vitals.mjs --routes /,/lobby --runs 5
 *
 * Exit codes:
 *   0 — measurement completed (this is a measurement, not a gate)
 *   2 — the target never became reachable
 *
 * Budgets live in `.pi/skills/performance-load-testing/SKILL.md`; the byte gate
 * that *does* fail builds is `check-bundle-size.mjs`.
 */

import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};
const jsonOutput = args.includes('--json');

const BASE_URL = arg('base-url', process.env.MEASURE_BASE_URL ?? 'http://127.0.0.1:3100');
const RUNS = Number(arg('runs', '3'));
const ROUTES = arg('routes', '/privacy,/,/lobby,/duel').split(',');
const VIEWPORT = { width: 412, height: 915 }; // mid-range Android, the audience that matters
const NAV_TIMEOUT_MS = 30_000;
const SETTLE_MS = 500; // interaction window for INP, after LCP is secured
const LCP_TIMEOUT_MS = 12_000; // /duel without a session takes ~5 s to redirect

/** Google's "good" thresholds. */
const THRESHOLDS = { lcp: 2500, cls: 0.1, tbt: 200, inp: 200 };

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
};

/**
 * Installed in the page AFTER load, with `buffered: true`, so the observer replays
 * the whole history (LCP candidates included) instead of depending on running
 * before the first pixel. `performance.getEntriesByType` does not expose LCP.
 */
function observeVitals() {
  const state = { lcp: 0, lcpEl: null, fcp: 0, cls: 0, longTasks: 0, inp: null };
  globalThis.__vitals = state;

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      state.lcp = entry.startTime;
      state.lcpEl = entry.element?.tagName ?? null;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === 'first-contentful-paint') state.fcp = entry.startTime;
    }
  }).observe({ type: 'paint', buffered: true });

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) state.cls += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });

  // TBT is the time past 50 ms in each long task.
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) state.longTasks += Math.max(0, entry.duration - 50);
  }).observe({ type: 'longtask', buffered: true });

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) state.inp = Math.max(state.inp ?? 0, entry.duration);
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
  } catch {
    // Older Chromium without the event-timing surface: INP stays null.
  }
}

async function measureRoute(browser, route) {
  // serviceWorkers: 'block' — the app ships a Serwist SW. Without this, run 2 and
  // 3 are served from cache and measure the SW, not the page.
  const context = await browser.newContext({ viewport: VIEWPORT, serviceWorkers: 'block' });
  const page = await context.newPage();

  let jsBytes = 0;
  let totalBytes = 0;
  const requestType = new Map();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.responseReceived', ({ requestId, type, response }) => {
    requestType.set(requestId, type === 'Script' || response.mimeType?.includes('javascript'));
  });
  // encodedDataLength is only authoritative here; at responseReceived it reads 0.
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    totalBytes += encodedDataLength;
    if (requestType.get(requestId) === true) jsBytes += encodedDataLength;
  });

  const started = Date.now();
  await page.goto(`${BASE_URL}${route}`, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
  const loadMs = Date.now() - started;

  await page.evaluate(observeVitals);

  // Wait for a real LCP candidate BEFORE any input: the first user interaction
  // ends LCP collection, so pressing a key first loses the metric entirely on
  // every route whose content paints after `load` (which is all of them except
  // the prerendered legal pages). This was the bug that reported `n/a`.
  const lcpDeadline = Date.now() + LCP_TIMEOUT_MS;
  let lcp = 0;
  while (Date.now() < lcpDeadline) {
    lcp = await page.evaluate(() => globalThis.__vitals?.lcp ?? 0);
    if (lcp > 0) break;
    await page.waitForTimeout(100);
  }

  // Now, with LCP in hand, an interaction gives INP something to measure.
  await page.keyboard.press('Tab').catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);

  const vitals = await page.evaluate(() => ({
    ...globalThis.__vitals,
    textLen: (document.body.innerText ?? '').trim().length,
    lcpEl: globalThis.__vitals?.lcpEl ?? null,
  }));
  const finalPath = page.url().replace(BASE_URL, '') || '/';

  await context.close();

  const round = (n) => Math.round(n);
  // A route that redirected, or that rendered almost nothing, did not measure
  // what a user sees. Say so instead of printing a number that reads as real.
  const caveat =
    finalPath !== route ? `redirected to ${finalPath}` : vitals.textLen < 200 ? 'empty shell without session' : null;
  return {
    route,
    finalPath,
    caveat,
    fcp: round(vitals.fcp),
    lcp: round(vitals.lcp),
    lcpEl: vitals.lcpEl,
    textLen: vitals.textLen,
    cls: Number(vitals.cls.toFixed(3)),
    tbt: round(vitals.longTasks),
    inp: vitals.inp === null ? null : round(vitals.inp),
    loadMs,
    jsKb: Math.round(jsBytes / 1024),
    totalKb: Math.round(totalBytes / 1024),
  };
}

async function main() {
  // Fail fast with a legible message instead of a 30 s navigation timeout.
  try {
    const probe = await fetch(BASE_URL, { signal: AbortSignal.timeout(5_000) });
    if (!probe.ok && probe.status >= 500) throw new Error(`HTTP ${probe.status}`);
  } catch (err) {
    const message = `Cannot reach ${BASE_URL} — start the server first (pnpm --filter web start -- --port 3100). ${
      err instanceof Error ? err.message : String(err)
    }`;
    if (jsonOutput) console.log(JSON.stringify({ status: 'unreachable', message }));
    else console.error(`ERROR: ${message}`);
    process.exit(2);
  }

  const browser = await chromium.launch();
  const results = [];
  try {
    for (const route of ROUTES) {
      const runs = [];
      for (let i = 0; i < RUNS; i += 1) {
        runs.push(await measureRoute(browser, route));
      }
      results.push({
        route,
        lcp: median(runs.map((r) => r.lcp)),
        cls: Math.max(...runs.map((r) => r.cls)),
        tbt: median(runs.map((r) => r.tbt)),
        inp: runs.every((r) => r.inp === null) ? null : median(runs.filter((r) => r.inp !== null).map((r) => r.inp)),
        fcp: median(runs.map((r) => r.fcp)),
        lcpEl: runs[0].lcpEl,
        textLen: median(runs.map((r) => r.textLen)),
        finalPath: runs[0].finalPath,
        caveat: runs.every((r) => r.caveat === null) ? null : (runs.find((r) => r.caveat !== null)?.caveat ?? null),
        loadMs: median(runs.map((r) => r.loadMs)),
        jsKb: median(runs.map((r) => r.jsKb)),
        totalKb: median(runs.map((r) => r.totalKb)),
        runs: Runs(runs),
      });
    }
  } finally {
    await browser.close();
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'ok', baseUrl: BASE_URL, runs: RUNS, thresholds: THRESHOLDS, results }, null, 2));
    return;
  }

  // A zero LCP means the observer never saw a candidate (the route painted, then
  // something replaced the document before observation). Reporting that as 'ok'
  // would be a false green, so it is reported as unknown.
  // Only LCP treats 0 as 'not captured'. CLS 0 and TBT 0 are genuinely good:
  // no layout shift, no long task. A green on missing LCP would be a false green.
  const verdict = (value, limit, zeroIsMissing = false) =>
    value === null || (zeroIsMissing && value === 0) ? 'n/a' : value <= limit ? 'ok' : 'OVER';
  console.log(`Core Web Vitals — ${BASE_URL} · ${RUNS} runs · ${VIEWPORT.width}x${VIEWPORT.height}`);
  console.log('');
  console.log(
    `${'route'.padEnd(14)}${'FCP'.padStart(8)}${'LCP'.padStart(8)}${'CLS'.padStart(7)}${'TBT'.padStart(8)}${'INP'.padStart(8)}${'JS'.padStart(10)}${'total'.padStart(10)}`,
  );
  for (const r of results) {
    console.log(
      `${r.route.padEnd(14)}${`${r.fcp}ms`.padStart(8)}${`${r.lcp === 0 ? 'n/a' : r.lcp + 'ms'}`.padStart(8)}${`${r.cls}`.padStart(7)}${`${r.tbt}ms`.padStart(8)}${
        `${r.inp ?? '—'}ms`.padStart(8)
      }${`${r.jsKb}KB`.padStart(10)}${`${r.totalKb}KB`.padStart(10)}`,
    );
  }
  // Why a number may not describe a user: a redirect or a page that only renders
  // a shell until hydration means the paint metrics below are not representative.
  const caveats = results.filter((r) => r.caveat !== null);
  if (caveats.length > 0) {
    console.log('');
    console.log('Caveats — paint metrics for these routes are NOT a user experience:');
    for (const r of caveats) console.log(`  ${r.route}: ${r.caveat} (textLen ${r.textLen})`);
  }
  console.log('');
  console.log(`Thresholds: LCP < ${THRESHOLDS.lcp} ms · CLS < ${THRESHOLDS.cls} · TBT < ${THRESHOLDS.tbt} ms · INP < ${THRESHOLDS.inp} ms`);
  console.log(
    results
      .map(
        (r) =>
          `${r.route}: LCP ${verdict(r.lcp, THRESHOLDS.lcp, true)} · CLS ${verdict(r.cls, THRESHOLDS.cls)} · TBT ${verdict(
            r.tbt,
            THRESHOLDS.tbt,
          )}`,
      )
      .join('\n'),
  );
}

/** Per-run detail, so a single outlier cannot hide behind the median. */
function Runs(runs) {
  return runs.map((r) => ({ lcp: r.lcp, cls: r.cls, tbt: r.tbt, inp: r.inp }));
}

await main();
