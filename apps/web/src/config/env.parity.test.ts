/**
 * Characterisation test for the client-side public environment.
 *
 * `@/config/env` is imported by client components through `contracts/addresses.ts`,
 * which means whatever it does at module scope runs in every browser tab. It used
 * to run the whole `webEnvSchema` through zod — 35 KB of validator for 18 values
 * that are inlined at build time — so it was rewritten without zod.
 *
 * The rewrite is only safe if the values are identical. `webEnvSchema` stays the
 * oracle: for every configuration below, each exported constant must equal what
 * the schema produces. The failure cases matter as much as the values: a bad chain
 * id or an unusable RPC URL must still fail loudly here rather than turn into NaN
 * or a dead endpoint inside viem.
 *
 * `vi.resetModules()` + a fresh dynamic import per case is required because the
 * module reads `process.env` once, at import time, exactly as Next inlines it.
 */

import { webEnvSchema } from '@cryptoduels/shared/env/env-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The NEXT_PUBLIC_* keys `@/config/env` exports, in export order. */
const CLIENT_KEYS = [
  'NEXT_PUBLIC_CHAIN_ID',
  'NEXT_PUBLIC_USDC_ADDRESS',
  'NEXT_PUBLIC_VAULT_ADDRESS',
  'NEXT_PUBLIC_RPC_URL',
  'NEXT_PUBLIC_RONIN_RPC_URL',
  'NEXT_PUBLIC_SAIGON_RPC_URL',
  'NEXT_PUBLIC_WS_URL',
  'NEXT_PUBLIC_WAYPOINT_CLIENT_ID',
  'NEXT_PUBLIC_WC_PROJECT_ID',
  'NEXT_PUBLIC_BOT_ADDRESS',
  'NEXT_PUBLIC_FEATURE_FLAGS',
  'NEXT_PUBLIC_MOCK_MODE',
  'NEXT_PUBLIC_AGENTATION_ENDPOINT',
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_API_URL',
  'NEXT_PUBLIC_INTEGRATION_MODE',
  'NEXT_PUBLIC_E2E',
  'NEXT_PUBLIC_VERCEL_ENV',
] as const;

/** Constant name exported by `@/config/env` for each env key. */
const EXPORT_NAME: Record<(typeof CLIENT_KEYS)[number], string> = {
  NEXT_PUBLIC_CHAIN_ID: 'CHAIN_ID',
  NEXT_PUBLIC_USDC_ADDRESS: 'USDC_ADDRESS',
  NEXT_PUBLIC_VAULT_ADDRESS: 'VAULT_ADDRESS',
  NEXT_PUBLIC_RPC_URL: 'RPC_URL',
  NEXT_PUBLIC_RONIN_RPC_URL: 'RONIN_RPC_URL',
  NEXT_PUBLIC_SAIGON_RPC_URL: 'SAIGON_RPC_URL',
  NEXT_PUBLIC_WS_URL: 'WS_URL',
  NEXT_PUBLIC_WAYPOINT_CLIENT_ID: 'WAYPOINT_CLIENT_ID',
  NEXT_PUBLIC_WC_PROJECT_ID: 'WC_PROJECT_ID',
  NEXT_PUBLIC_BOT_ADDRESS: 'BOT_ADDRESS',
  NEXT_PUBLIC_FEATURE_FLAGS: 'FEATURE_FLAGS',
  NEXT_PUBLIC_MOCK_MODE: 'MOCK_MODE',
  NEXT_PUBLIC_AGENTATION_ENDPOINT: 'AGENTATION_ENDPOINT',
  NEXT_PUBLIC_SITE_URL: 'SITE_URL',
  NEXT_PUBLIC_API_URL: 'API_URL',
  NEXT_PUBLIC_INTEGRATION_MODE: 'INTEGRATION_MODE',
  NEXT_PUBLIC_E2E: 'E2E',
  NEXT_PUBLIC_VERCEL_ENV: 'VERCEL_ENV',
};

const SAVED = Object.fromEntries(CLIENT_KEYS.map((k) => [k, process.env[k]]));

function applyEnv(values: Partial<Record<(typeof CLIENT_KEYS)[number], string>>): void {
  for (const key of CLIENT_KEYS) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

/** Fresh import of the client env module, after applying `values`. */
async function load(values: Partial<Record<(typeof CLIENT_KEYS)[number], string>> = {}) {
  applyEnv(values);
  vi.resetModules();
  return import('./env');
}

/**
 * The schema's verdict on exactly the environment `load()` will read.
 *
 * The oracle must see the same `process.env` the module sees: the test runner
 * loads `.env` files, so parsing a hand-built object while the module reads real
 * env compared two different worlds (and compared a default against a real
 * value).
 */
function oracle(values: Partial<Record<(typeof CLIENT_KEYS)[number], string>> = {}) {
  applyEnv(values);
  return webEnvSchema.safeParse(process.env);
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  for (const key of CLIENT_KEYS) {
    const value = SAVED[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

type Case = {
  readonly name: string;
  readonly env: Partial<Record<(typeof CLIENT_KEYS)[number], string>>;
};

const CASES: readonly Case[] = [
  { name: 'nothing set — every documented default applies', env: {} },
  {
    name: 'a fully configured production environment',
    env: {
      NEXT_PUBLIC_CHAIN_ID: '2020',
      NEXT_PUBLIC_USDC_ADDRESS: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc',
      NEXT_PUBLIC_VAULT_ADDRESS: '0x1111111111111111111111111111111111111111',
      NEXT_PUBLIC_RPC_URL: 'https://api.roninchain.com/rpc',
      NEXT_PUBLIC_RONIN_RPC_URL: 'https://api.roninchain.com/rpc',
      NEXT_PUBLIC_SAIGON_RPC_URL: 'https://saigon-testnet.roninchain.com/rpc',
      NEXT_PUBLIC_WS_URL: 'wss://ws.cryptoduels.gg',
      NEXT_PUBLIC_WAYPOINT_CLIENT_ID: 'wp-client',
      NEXT_PUBLIC_WC_PROJECT_ID: 'wc-project',
      NEXT_PUBLIC_BOT_ADDRESS: '0x2222222222222222222222222222222222222222',
      NEXT_PUBLIC_FEATURE_FLAGS: 'engine-detection=on,new-lobby=25%',
      NEXT_PUBLIC_MOCK_MODE: 'false',
      NEXT_PUBLIC_AGENTATION_ENDPOINT: 'https://agentation.example/webhook',
      NEXT_PUBLIC_SITE_URL: 'https://cryptoduels.gg',
      NEXT_PUBLIC_API_URL: 'https://api.cryptoduels.gg',
      NEXT_PUBLIC_INTEGRATION_MODE: 'false',
      NEXT_PUBLIC_E2E: 'false',
      NEXT_PUBLIC_VERCEL_ENV: 'production',
    },
  },
  {
    name: 'empty strings are values, not absences',
    env: { NEXT_PUBLIC_USDC_ADDRESS: '', NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_CHAIN_ID: '' },
  },
  {
    name: 'booleans accept the stringbool truthy set',
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'TRUE',
      NEXT_PUBLIC_INTEGRATION_MODE: '1',
      NEXT_PUBLIC_E2E: 'yes',
    },
  },
];

describe('@/config/env parity with webEnvSchema', () => {
  it.each(CASES)('$name', async ({ env }) => {
    const parsed = oracle(env);
    // Every case here must be valid for the schema; otherwise the oracle says
    // the app was never supposed to load and the comparison below is moot.
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const mod = await load(env);

    for (const key of CLIENT_KEYS) {
      const expected = parsed.data[key];
      const actual = (mod as Record<string, unknown>)[EXPORT_NAME[key]];
      expect(actual, `${EXPORT_NAME[key]} (${key})`).toEqual(expected);
    }
  });

  it('fails loudly on a chain id that is not an integer', async () => {
    // The schema rejects it, and parseEnv's process.exit is not available in a
    // browser — so the client must reject it with a message that names the cause.
    expect(oracle({ NEXT_PUBLIC_CHAIN_ID: 'not-a-number' }).success).toBe(false);
    await expect(load({ NEXT_PUBLIC_CHAIN_ID: 'not-a-number' })).rejects.toThrow(
      /NEXT_PUBLIC_CHAIN_ID/,
    );
  });

  it('fails loudly on an RPC URL that is not a URL', async () => {
    expect(oracle({ NEXT_PUBLIC_RPC_URL: 'not-a-url' }).success).toBe(false);
    await expect(load({ NEXT_PUBLIC_RPC_URL: 'not-a-url' })).rejects.toThrow(/NEXT_PUBLIC_RPC_URL/);
  });

  /**
   * Two divergences from the schema, both deliberate and both in the safe
   * direction. They are asserted rather than compared, because the oracle cannot
   * express them: in both cases `webEnvSchema` rejects the whole environment,
   * which in a browser means `parseEnv` calling a `process.exit` that does not
   * exist. A guard that cannot run is not a guard; these fail closed instead.
   */
  it('treats an unrecognised boolean as false instead of killing the page', async () => {
    expect(oracle({ NEXT_PUBLIC_MOCK_MODE: 'maybe' }).success).toBe(false);
    const mod = await load({ NEXT_PUBLIC_MOCK_MODE: 'maybe' });
    expect(mod.MOCK_MODE).toBe(false);
  });

  it('trims a trailing newline before reading a boolean', async () => {
    // `vercel env add` injects a trailing newline; the schema sees the raw value
    // and rejects it, which is the C2 bug already fixed for IS_MOCK_MODE.
    expect(oracle({ NEXT_PUBLIC_MOCK_MODE: 'true\n' }).success).toBe(false);
    const mod = await load({ NEXT_PUBLIC_MOCK_MODE: 'true\n' });
    expect(mod.MOCK_MODE).toBe(true);
  });
});

describe('@/config/env weight contract', () => {
  it('does not import zod', async () => {
    // The whole point of the rewrite: this module is in the browser bundle of
    // every route that reaches contracts/addresses.ts.
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const source = readFileSync(resolve(process.cwd(), 'src/config/env.ts'), 'utf8');
    // Import statements only: the module's documentation explains where zod went,
    // and that prose is not a dependency.
    expect(source).not.toMatch(/^import .*from 'zod'/m);
    expect(source).not.toMatch(/^import .*from '@cryptoduels\/shared\/env\/env-schema'/m);
  });
});
