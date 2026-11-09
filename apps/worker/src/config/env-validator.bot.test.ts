/**
 * env-validator — bot variable wiring.
 *
 * `workerEnvSchema` (packages/shared) has no production consumer; the worker's
 * boot gate is `config/env-validator.ts`, which routes BOT_PRIVATE_KEY and
 * BOT_ADDRESS through validatePrivateKey/validateAddress. This file pins that
 * wiring: if the ternary is ever reduced to a bare read, these tests go red.
 *
 * Module-level `config = buildConfig()` runs on import, so each case sets a
 * complete env and then imports the module (pool: forks gives each file its
 * own process).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE_ENV: Record<string, string> = {
  RONIN_RPC_URL: 'https://test-rpc.example.com',
  OPERATOR_PRIVATE_KEY: `0x${'ab'.repeat(32)}`,
  VAULT_ADDRESS: `0x${'11'.repeat(20)}`,
  USDC_ADDRESS: `0x${'22'.repeat(20)}`,
  VRF_ADDRESS: `0x${'33'.repeat(20)}`,
};

function setEnv(overrides: Record<string, string> = {}): void {
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    process.env[key] = value;
  }
}

describe('env-validator — bot variables', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('boots when both bot variables are empty (bot disabled)', async () => {
    setEnv({ BOT_PRIVATE_KEY: '', BOT_ADDRESS: '' });
    await expect(import('./env-validator.js')).resolves.toBeDefined();
  });

  it('refuses to boot on a truncated BOT_PRIVATE_KEY', async () => {
    setEnv({ BOT_PRIVATE_KEY: `0x${'ab'.repeat(16)}`, BOT_ADDRESS: '' });
    await expect(import('./env-validator.js')).rejects.toThrow('process.exit called');
  });

  it('refuses to boot on a malformed BOT_ADDRESS', async () => {
    setEnv({ BOT_PRIVATE_KEY: '', BOT_ADDRESS: 'not-an-address' });
    await expect(import('./env-validator.js')).rejects.toThrow('process.exit called');
  });
});
