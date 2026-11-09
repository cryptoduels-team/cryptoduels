import { describe, expect, it, vi } from 'vitest';
import { loadWebEnv, parseEnv, webEnvSchema } from './env-schema.js';

// ---------------------------------------------------------------------------
// Minimal valid fixtures
// ---------------------------------------------------------------------------

const WEB_MINIMAL = {};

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
// Helpers
// ---------------------------------------------------------------------------

describe('parseEnv', () => {
  it('returns parsed data on valid input', () => {
    const data = parseEnv(WEB_MINIMAL, webEnvSchema);
    expect(data.NEXT_PUBLIC_CHAIN_ID).toBe(2020);
  });

  it('calls process.exit(1) on invalid input', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    parseEnv({ NEXT_PUBLIC_RPC_URL: 'not-a-url' }, webEnvSchema);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});

describe('loadWebEnv', () => {
  it('returns typed config', () => {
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
