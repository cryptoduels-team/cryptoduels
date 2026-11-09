import { describe, expect, it, vi } from 'vitest';
import {
  envSchema,
  loadWebEnv,
  loadWorkerEnv,
  parseEnv,
  webEnvSchema,
  workerEnvSchema,
} from './env-schema.js';

// ---------------------------------------------------------------------------
// Minimal valid fixtures
// ---------------------------------------------------------------------------

const WORKER_MINIMAL = {
  RONIN_RPC_URL: 'https://saigon-testnet.roninchain.com/rpc',
  OPERATOR_PRIVATE_KEY: `0x${'a'.repeat(64)}`,
  VAULT_ADDRESS: `0x${'b'.repeat(40)}`,
  USDC_ADDRESS: `0x${'c'.repeat(40)}`,
  VRF_ADDRESS: `0x${'d'.repeat(40)}`,
};

const WEB_MINIMAL = {};

// ---------------------------------------------------------------------------
// Worker schema
// ---------------------------------------------------------------------------

describe('workerEnvSchema', () => {
  it('parses valid minimal input with defaults', () => {
    const result = workerEnvSchema.safeParse(WORKER_MINIMAL);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.PORT).toBe(8080);
    expect(result.data.CHAIN_ID).toBe(202601);
    expect(result.data.NODE_ENV).toBe('development');
    expect(result.data.RONIN_RPC_URL).toBe('https://saigon-testnet.roninchain.com/rpc');
  });

  it('applies custom values over defaults', () => {
    const result = workerEnvSchema.safeParse({
      ...WORKER_MINIMAL,
      PORT: '3000',
      CHAIN_ID: '2020',
      NODE_ENV: 'production',
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.PORT).toBe(3000);
    expect(result.data.CHAIN_ID).toBe(2020);
    expect(result.data.NODE_ENV).toBe('production');
  });

  it('fails on invalid private key format', () => {
    const result = workerEnvSchema.safeParse({
      ...WORKER_MINIMAL,
      OPERATOR_PRIVATE_KEY: 'not-a-key',
    });
    expect(result.success).toBe(false);
  });

  it('fails on invalid address format', () => {
    const result = workerEnvSchema.safeParse({
      ...WORKER_MINIMAL,
      VAULT_ADDRESS: 'not-an-address',
    });
    expect(result.success).toBe(false);
  });

  it('parses stringbool fields correctly', () => {
    const result = workerEnvSchema.safeParse({
      ...WORKER_MINIMAL,
      BOT_ENABLED: 'true',
      TRUST_PROXY: '1',
      VRF_AUTO_FULFILL_QA: 'yes',
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.BOT_ENABLED).toBe(true);
    expect(result.data.TRUST_PROXY).toBe(true);
    expect(result.data.VRF_AUTO_FULFILL_QA).toBe(true);
  });

  it('defaults stringbool to false when absent', () => {
    const result = workerEnvSchema.safeParse(WORKER_MINIMAL);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.BOT_ENABLED).toBe(false);
    expect(result.data.TRUST_PROXY).toBe(false);
  });

  it('coerces numeric strings to numbers', () => {
    const result = workerEnvSchema.safeParse({
      ...WORKER_MINIMAL,
      CHESS_TIME_LIMIT_MS: '120000',
      REAPER_INTERVAL_MS: '60000',
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.CHESS_TIME_LIMIT_MS).toBe(120_000);
    expect(result.data.REAPER_INTERVAL_MS).toBe(60_000);
  });

  it('fails on missing required fields', () => {
    const result = workerEnvSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // Bot env var format validation (S4)
  // ---------------------------------------------------------------------------

  describe('bot env var validation (S4)', () => {
    it('accepts empty BOT_PRIVATE_KEY (bot disabled)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_PRIVATE_KEY: '',
      });
      expect(result.success).toBe(true);
    });

    it('accepts empty BOT_ADDRESS (bot disabled)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_ADDRESS: '',
      });
      expect(result.success).toBe(true);
    });

    it('rejects BOT_PRIVATE_KEY that is a truncated hex key (too short)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_PRIVATE_KEY: `0x${'a'.repeat(32)}`,
      });
      expect(result.success).toBe(false);
    });

    it('rejects BOT_PRIVATE_KEY that contains non-hex characters', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_PRIVATE_KEY: `0x${'zzzz'.repeat(16)}`,
      });
      expect(result.success).toBe(false);
    });

    it('rejects BOT_ADDRESS without 0x prefix (40 hex chars)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_ADDRESS: 'b'.repeat(40),
      });
      expect(result.success).toBe(false);
    });

    it('rejects BOT_ADDRESS with the 0x prefix but one hex char too many', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_ADDRESS: `0x${'a'.repeat(41)}`,
      });
      expect(result.success).toBe(false);
    });

    it('accepts valid BOT_PRIVATE_KEY format (0x + 64 hex)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_PRIVATE_KEY: `0x${'de'.repeat(32)}`,
      });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.BOT_PRIVATE_KEY).toBe(`0x${'de'.repeat(32)}`);
    });

    it('accepts valid BOT_ADDRESS format (0x + 40 hex)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_ADDRESS: `0x${'a1'.repeat(20)}`,
      });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.BOT_ADDRESS).toBe(`0x${'a1'.repeat(20)}`);
    });

    it('accepts mixed-case hex in BOT_PRIVATE_KEY (A-F is in the allowed range)', () => {
      const result = workerEnvSchema.safeParse({
        ...WORKER_MINIMAL,
        BOT_PRIVATE_KEY: `0x${'DeAdBeEf'.repeat(8)}`,
      });
      expect(result.success).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Web schema
// ---------------------------------------------------------------------------

describe('webEnvSchema', () => {
  it('parses empty input with all defaults', () => {
    const result = webEnvSchema.safeParse(WEB_MINIMAL);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.NEXT_PUBLIC_CHAIN_ID).toBe(2020);
    expect(result.data.NEXT_PUBLIC_WS_URL).toBe('wss://ws.cryptoduels.gg');
    expect(result.data.NEXT_PUBLIC_MOCK_MODE).toBe(false);
  });

  it('applies custom NEXT_PUBLIC values', () => {
    const result = webEnvSchema.safeParse({
      NEXT_PUBLIC_CHAIN_ID: '202601',
      NEXT_PUBLIC_WS_URL: 'wss://custom.ws.example',
      NEXT_PUBLIC_MOCK_MODE: 'true',
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.NEXT_PUBLIC_CHAIN_ID).toBe(202601);
    expect(result.data.NEXT_PUBLIC_WS_URL).toBe('wss://custom.ws.example');
    expect(result.data.NEXT_PUBLIC_MOCK_MODE).toBe(true);
  });

  it('handles optional fields as undefined when absent', () => {
    const result = webEnvSchema.safeParse(WEB_MINIMAL);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.NEXT_PUBLIC_AGENTATION_ENDPOINT).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Combined schema
// ---------------------------------------------------------------------------

describe('envSchema (combined)', () => {
  it('contains both worker and web fields', () => {
    const workerKeys = Object.keys(workerEnvSchema.shape);
    const webKeys = Object.keys(webEnvSchema.shape);
    const combinedKeys = Object.keys(envSchema.shape);
    for (const key of workerKeys) expect(combinedKeys).toContain(key);
    for (const key of webKeys) expect(combinedKeys).toContain(key);
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

describe('parseEnv', () => {
  it('returns parsed data on valid input', () => {
    const data = parseEnv(WORKER_MINIMAL, workerEnvSchema);
    expect(data.RONIN_RPC_URL).toBe('https://saigon-testnet.roninchain.com/rpc');
  });

  it('calls process.exit(1) on invalid input', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    parseEnv({}, workerEnvSchema);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});

describe('loadWorkerEnv / loadWebEnv', () => {
  it('loadWorkerEnv returns typed config', () => {
    const data = loadWorkerEnv(WORKER_MINIMAL);
    expect(data.PORT).toBe(8080);
    expect(typeof data.OPERATOR_PRIVATE_KEY).toBe('string');
  });

  it('loadWebEnv returns typed config', () => {
    const data = loadWebEnv(WEB_MINIMAL);
    expect(data.NEXT_PUBLIC_CHAIN_ID).toBe(2020);
  });

  it('C8 — loadWebEnv throws when process has no exit (browser-like jsdom)', () => {
    vi.stubGlobal('process', { env: process.env });
    expect(() => loadWebEnv(WEB_MINIMAL)).toThrow('must not run in the browser');
    vi.unstubAllGlobals();
  });

  it('C8 — loadWebEnv throws when process is undefined (real browser)', () => {
    vi.stubGlobal('process', undefined);
    expect(() => loadWebEnv(WEB_MINIMAL)).toThrow('must not run in the browser');
    vi.unstubAllGlobals();
  });
});
