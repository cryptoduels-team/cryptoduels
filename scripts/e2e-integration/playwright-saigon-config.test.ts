/**
 * TDD RED tests — Finding #3: Saigon Playwright config missing globalTeardown.
 *
 * Current state: `apps/web/playwright.integration.saigon.config.ts` defines
 * `globalSetup` but NOT `globalTeardown`. The test below asserts that
 * `globalTeardown` is present — it fails on the current codebase (RED state).
 *
 * Run: pnpm exec tsx --test scripts/e2e-integration/playwright-saigon-config.test.ts
 *
 * When GREEN:
 *   - `playwright.integration.saigon.config.ts` exports a config object with
 *     a non-empty `globalTeardown` string (require.resolve path).
 *   - `global-teardown.ts` also unlinks `.env.integration.saigon` when it exists
 *     (verified visually; unit-testing the unlink would require stubbing __dirname
 *     and fs at module-load time — out of scope for this RED phase).
 *
 * Note: the config file uses `require.resolve(...)` in globalSetup. We import
 * via tsx (CommonJS-compatible) to evaluate it without side-effects beyond the
 * config object export.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const CONFIG_PATH = resolve(
  __dirname,
  '..',
  '..',
  'apps',
  'web',
  'playwright.integration.saigon.config.ts',
);

test('PLC-01 playwright.integration.saigon.config.ts defines globalTeardown', async () => {
  // Dynamic import — tsx transpiles the TS config on the fly.
  // The config module exports `default` (defineConfig result).
  const mod = (await import(pathToFileURL(CONFIG_PATH).href)) as {
    default: Record<string, unknown>;
  };
  const config = mod.default;

  assert.ok(
    typeof config.globalTeardown === 'string' && config.globalTeardown.length > 0,
    `Expected config.globalTeardown to be a non-empty string, got: ${JSON.stringify(config.globalTeardown)}`,
  );
});
