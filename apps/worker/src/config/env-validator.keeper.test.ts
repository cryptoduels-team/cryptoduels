/**
 * env-validator — ORPHAN_KEEPER_ENABLED wiring.
 *
 * Only an EXPLICIT 'false' disables the orphan keeper (the funds-stuck safety
 * net). A preserved-but-unset Railway variable materializes as '' — a read of
 * `=== 'true'` would silently disable the keeper on such a deploy (R2 finding),
 * so the schema direction is `!== 'false'`. These tests pin that direction:
 * flipping to `=== 'true'` goes red here.
 *
 * Module-level `config = buildConfig()` runs on import, so each case sets a
 * complete env and then re-imports the module.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE_ENV: Record<string, string> = {
  RONIN_RPC_URL: 'https://test-rpc.example.com',
  OPERATOR_PRIVATE_KEY: `0x${'ab'.repeat(32)}`,
  VAULT_ADDRESS: `0x${'11'.repeat(20)}`,
  USDC_ADDRESS: `0x${'22'.repeat(20)}`,
  CHAIN_ID: '202601',
  VRF_ADDRESS: `0x${'33'.repeat(20)}`,
};

function setEnv(overrides: Record<string, string> = {}): void {
  delete process.env.ORPHAN_KEEPER_ENABLED;
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    process.env[key] = value;
  }
}

async function importConfig(): Promise<{ orphanKeeperEnabled: boolean }> {
  const mod = (await import('./env-validator.js')) as unknown as {
    config: { orphanKeeperEnabled: boolean };
  };
  return mod.config;
}

describe('env-validator — ORPHAN_KEEPER_ENABLED (fail toward enabled)', () => {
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

  it('unset → keeper ENABLED (the safety net default)', async () => {
    setEnv();
    const config = await importConfig();
    expect(config.orphanKeeperEnabled).toBe(true);
  });

  it("'' (preserved-but-unset Railway variable) → keeper ENABLED", async () => {
    setEnv({ ORPHAN_KEEPER_ENABLED: '' });
    const config = await importConfig();
    expect(config.orphanKeeperEnabled).toBe(true);
  });

  it('explicit "false" → keeper disabled (the incident/off switch)', async () => {
    setEnv({ ORPHAN_KEEPER_ENABLED: 'false' });
    const config = await importConfig();
    expect(config.orphanKeeperEnabled).toBe(false);
  });

  it('explicit "true" → keeper enabled', async () => {
    setEnv({ ORPHAN_KEEPER_ENABLED: 'true' });
    const config = await importConfig();
    expect(config.orphanKeeperEnabled).toBe(true);
  });
});
