/**
 * Tests for `IS_INTEGRATION` discriminator and `createIntegrationConfig` chain
 * selection. The module reads `process.env` at top-level, so each test mutates
 * env vars + `vi.resetModules()` and dynamically re-imports to observe the new
 * value.
 *
 * Backward compatibility: pre-existing F2-P0 hardhat specs only set
 * `NEXT_PUBLIC_CHAIN_ID='31337'` (no `NEXT_PUBLIC_INTEGRATION_MODE`). The legacy
 * branch in `IS_INTEGRATION` must keep them green.
 */

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const ORIG_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  // Strip all NEXT_PUBLIC_* that could leak between tests.
  delete process.env.NEXT_PUBLIC_INTEGRATION_MODE;
  delete process.env.NEXT_PUBLIC_CHAIN_ID;
  delete process.env.NEXT_PUBLIC_RPC_URL;
});

afterEach(() => {
  process.env = { ...ORIG_ENV };
});

describe('IS_INTEGRATION discriminator', () => {
  it('IS-1 — true when NEXT_PUBLIC_INTEGRATION_MODE=true (hardhat chain id)', async () => {
    process.env.NEXT_PUBLIC_INTEGRATION_MODE = 'true';
    process.env.NEXT_PUBLIC_CHAIN_ID = '31337';
    const { IS_INTEGRATION } = await import('./wagmi');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-2 — true when NEXT_PUBLIC_INTEGRATION_MODE=true and chain id is Saigon (202601)', async () => {
    process.env.NEXT_PUBLIC_INTEGRATION_MODE = 'true';
    process.env.NEXT_PUBLIC_CHAIN_ID = '202601';
    const { IS_INTEGRATION } = await import('./wagmi');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-3 — false in Saigon production (chain id 202601, no INTEGRATION_MODE flag)', async () => {
    process.env.NEXT_PUBLIC_CHAIN_ID = '202601';
    const { IS_INTEGRATION } = await import('./wagmi');
    expect(IS_INTEGRATION).toBe(false);
  });

  it('IS-4 — backward-compat: chain id 31337 alone activates integration mode (legacy hardhat specs)', async () => {
    process.env.NEXT_PUBLIC_CHAIN_ID = '31337';
    const { IS_INTEGRATION } = await import('./wagmi');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-5 — false in Ronin mainnet (chain id 2020)', async () => {
    process.env.NEXT_PUBLIC_CHAIN_ID = '2020';
    const { IS_INTEGRATION } = await import('./wagmi');
    expect(IS_INTEGRATION).toBe(false);
  });
});

describe('createIntegrationConfig chain selection', () => {
  it('CFG-1 — chain id 31337 selects Hardhat Local', async () => {
    process.env.NEXT_PUBLIC_INTEGRATION_MODE = 'true';
    process.env.NEXT_PUBLIC_CHAIN_ID = '31337';
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();
    expect(config.chains[0].id).toBe(31337);
  });

  it('CFG-2 — chain id 202601 selects Saigon Testnet (no multicall)', async () => {
    process.env.NEXT_PUBLIC_INTEGRATION_MODE = 'true';
    process.env.NEXT_PUBLIC_CHAIN_ID = '202601';
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();
    expect(config.chains[0].id).toBe(202601);
    // Multicall must be disabled on Saigon post OP Stack hardfork (engram #1561).
    expect(config.chains[0].contracts?.multicall3).toBeUndefined();
  });

  it('CFG-3 — unsupported chain id throws explicit error', async () => {
    process.env.NEXT_PUBLIC_INTEGRATION_MODE = 'true';
    process.env.NEXT_PUBLIC_CHAIN_ID = '99999';
    const { getWagmiConfig } = await import('./wagmi');
    expect(() => getWagmiConfig()).toThrow(/unsupported.*chain/i);
  });
});
