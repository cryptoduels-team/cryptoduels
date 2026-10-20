#!/usr/bin/env node
/**
 * Guards the one failure mode that makes a wire-level suite worthless: it ran,
 * and it skipped everything.
 *
 * WHY THIS EXISTS
 * Every `*.wire.test.ts` probes Redis at module scope and uses `describe.skip`
 * when it cannot reach it. That is the right behaviour on a laptop without
 * Memurai and a silent false green in CI: the job goes green having executed
 * zero integration assertions, which is how the `integration-tests.yml` job would
 * rot the first time a service container changed its name.
 *
 * The gate fails when the suite produced no tests, when anything was skipped, or
 * when anything failed. It reads vitest's JSON reporter, so it also works for a
 * local run against a real Redis.
 *
 * Usage:
 *   vitest run --config vitest.integration.config.ts \
 *     --reporter=json --outputFile=wire-report.json
 *   node scripts/assert-wire-tier-ran.mjs apps/worker/wire-report.json
 *
 * Exit codes: 0 the tier really ran, 1 it did not (or failed), 2 usage or unreadable report.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * Reduce a vitest JSON report to `{ passed, failed, skipped, total }`.
 * Tolerates both the per-file `assertionResults` shape and the aggregate counters,
 * because reporters have moved these fields between major versions.
 */
export function summarize(report) {
  const results = (report.testResults ?? []).flatMap((file) => file.assertionResults ?? []);
  const count = (status) => results.filter((test) => test.status === status).length;
  return {
    passed: report.numPassedTests ?? count('passed'),
    failed: report.numFailedTests ?? count('failed'),
    skipped: report.numPendingTests ?? count('pending'),
    total: report.numTotalTests ?? results.length,
  };
}

/** Verdict for a summary: `{ ok, reason }`. */
export function verdict({ passed, failed, skipped, total }) {
  if (failed > 0) return { ok: false, reason: `${failed} wire test(s) failed` };
  // Skipped is checked before "no passing tests": it names the actual cause.
  if (skipped > 0)
    return {
      ok: false,
      reason: `${skipped} of ${total} wire test(s) skipped — Redis is not wired in`,
    };
  if (passed === 0) return { ok: false, reason: 'the wire tier produced no passing tests' };
  return { ok: true, reason: `${passed} wire test(s) ran` };
}

function main(argv) {
  const file = argv[0];
  if (!file) {
    console.error('usage: node scripts/assert-wire-tier-ran.mjs <vitest-json-report>');
    return 2;
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`assert-wire-tier-ran: cannot read ${file}: ${err.message}`);
    return 2;
  }
  const summary = summarize(report);
  const result = verdict(summary);
  const line = `wire tier: ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped`;
  if (result.ok) {
    console.log(`${line} — ${result.reason}`);
    return 0;
  }
  console.error(`${line} — ${result.reason}`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
