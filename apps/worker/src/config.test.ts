/**
 * Config module tests — env var validation, defaults, immutability.
 *
 * config.ts evaluates at import time and calls process.exit(1) on missing
 * required vars. We set the required env vars before import via vitest
 * pool:forks (each test file runs in its own process).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// ── Set required env vars BEFORE importing config ────────────────────

const ORIGINAL_ENV = { ...process.env };

// Minimum required env vars for config to load without process.exit(1)
const TEST_ENV: Record<string, string> = {
  RONIN_RPC_URL: 'https://test-rpc.example.com',
  OPERATOR_PRIVATE_KEY: `0x${'ab'.repeat(32)}`, // valid 64-hex-char key
  VAULT_ADDRESS: `0x${'11'.repeat(20)}`,
  USDC_ADDRESS: `0x${'22'.repeat(20)}`,
  VRF_ADDRESS: `0x${'33'.repeat(20)}`,
};

beforeAll(() => {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    process.env[key] = value;
  }
});

afterAll(() => {
  // Restore original env
  for (const key of Object.keys(TEST_ENV)) {
    if (ORIGINAL_ENV[key] !== undefined) {
      process.env[key] = ORIGINAL_ENV[key];
    } else {
      delete process.env[key];
    }
  }
});

describe('config', () => {
  describe('frozen config object', () => {
    it('D2.C1 — config object is frozen (immutable)', async () => {
      const { config } = await import('./config.js');
      expect(Object.isFrozen(config)).toBe(true);
    });

    it('D2.C2 — assigning to config properties throws in strict mode', async () => {
      const { config } = await import('./config.js');
      expect(() => {
        (config as Record<string, unknown>).port = 9999;
      }).toThrow();
    });

    it('D2.C3 — port defaults to 8080 when PORT env var not set', async () => {
      const { config } = await import('./config.js');
      expect(config.port).toBe(8080);
      expect(typeof config.port).toBe('number');
    });

    it('D2.C4 — chainId defaults to 202601 when CHAIN_ID env var not set', async () => {
      const { config } = await import('./config.js');
      expect(config.chainId).toBe(202601);
      expect(typeof config.chainId).toBe('number');
    });

    it('D2.C5 — numeric fields are numbers, not strings', async () => {
      const { config } = await import('./config.js');
      const numericFields = [
        'port',
        'chainId',
        'drainingSeconds',
        'maxQueueWaitMs',
        'vrfTimeoutMs',
        'vrfCheckIntervalMs',
        'reaperIntervalMs',
        'reaperInstantTimeoutMs',
        'reaperSkillTimeoutMs',
        'reaperEmergencyTimeoutBlocks',
        'chessTimeLimitMs',
        'chessMaxConcurrentGames',
        'chessBotDelayMinMs',
        'chessBotDelayMaxMs',
        'chessDisconnectGraceMs',
        'botMatchDelayMs',
        'vaultDeployBlock',
        'vrfEstimatorGasPriceFloorGwei',
        'vrfEstimatorBufferBps',
        'vrfCallbackGasLimit',
        'wsRequestIdReplayWindowMs',
      ] as const;

      for (const field of numericFields) {
        expect(typeof config[field], `${field} should be a number`).toBe('number');
        expect(Number.isFinite(config[field]), `${field} should be finite`).toBe(true);
      }
    });
  });
});
