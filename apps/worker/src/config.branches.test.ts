/**
 * Branch-coverage tests for config.ts — env loading and validation.
 *
 * config.ts evaluates at import time and calls process.exit(1) on missing
 * or invalid env vars. We use vi.spyOn(process, 'exit') with a throw to
 * convert the exit into a catchable error, and vi.resetModules() + dynamic
 * import() per test to re-evaluate the module with different env per case.
 *
 * Setup is intentionally INDEPENDENT from config.test.ts (which uses a
 * shared beforeAll env). This file owns its own env per test via beforeEach
 * wipe+restore.
 *
 * Pattern reference: engram #1360 — closure singleton reset via resetModules.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

const VALID_PK = `0x${'a'.repeat(64)}` as const;
const VALID_ADDR_A = `0x${'a'.repeat(40)}` as const;
const VALID_ADDR_B = `0x${'b'.repeat(40)}` as const;
const VALID_ADDR_C = `0x${'c'.repeat(40)}` as const;

function setValidEnv(): void {
  process.env.RONIN_RPC_URL = 'https://test.rpc';
  process.env.OPERATOR_PRIVATE_KEY = VALID_PK;
  process.env.VAULT_ADDRESS = VALID_ADDR_A;
  process.env.USDC_ADDRESS = VALID_ADDR_B;
  process.env.VRF_ADDRESS = VALID_ADDR_C;
}

describe('config.ts — env loading and validation', () => {
  let originalEnv: NodeJS.ProcessEnv;
  let processExitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    originalEnv = { ...process.env };
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }
    processExitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => {
      throw new Error('PROCESS_EXIT');
    }) as never);
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
    processExitSpy.mockRestore();
  });

  describe('happy path', () => {
    it('CFG-01 loads with all required env vars present and defaults applied', async () => {
      setValidEnv();

      const { config } = await import('./config.js');

      expect(config.port).toBe(8080);
      expect(config.chainId).toBe(202601);
      expect(config.roninRpcUrl).toBe('https://test.rpc');
      expect(config.vaultAddress).toBe(VALID_ADDR_A);
      expect(config.usdcAddress).toBe(VALID_ADDR_B);
      expect(config.vrfAddress).toBe(VALID_ADDR_C);
      expect(config.nodeEnv).toBe('development');
      expect(config.drainingSeconds).toBe(30);
      expect(config.botEnabled).toBe(false);
      expect(config.botPrivateKey).toBe('');
      expect(config.botAddress).toBe('');
    });
  });

  describe('required() — missing var triggers process.exit', () => {
    it('CFG-02 exits if RONIN_RPC_URL is missing', async () => {
      setValidEnv();
      delete process.env.RONIN_RPC_URL;

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });

    it('CFG-02b exits if OPERATOR_PRIVATE_KEY is missing', async () => {
      setValidEnv();
      delete process.env.OPERATOR_PRIVATE_KEY;

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });

    // CFG-21/22 pin the RONIN_POLLING_INTERVAL_MS contract so the fallback/min
    // argument order can never regress silently (review finding
    // R3-env-poll-interval-arg-swap, refuter inconclusive).
    it('CFG-21 defaults RONIN_POLLING_INTERVAL_MS to 250ms when unset', async () => {
      setValidEnv();

      const { config } = await import('./config.js');

      expect(config.roninPollingIntervalMs).toBe(250);
    });

    it('CFG-22 honours an explicit RONIN_POLLING_INTERVAL_MS and rejects values below the 50ms floor', async () => {
      setValidEnv();
      process.env.RONIN_POLLING_INTERVAL_MS = '100';

      const { config } = await import('./config.js');
      expect(config.roninPollingIntervalMs).toBe(100);

      // Same module cache is reset per test; a below-floor value must abort boot.
      vi.resetModules();
      process.env.RONIN_POLLING_INTERVAL_MS = '49';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });

    // CFG-23/24 pin the WS_REQUEST_ID_REPLAY_WINDOW_MS contract (idem dedup window).
    it('CFG-23 defaults WS_REQUEST_ID_REPLAY_WINDOW_MS to 300000ms when unset', async () => {
      setValidEnv();

      const { config } = await import('./config.js');

      expect(config.wsRequestIdReplayWindowMs).toBe(300_000);
    });

    it('CFG-24 honours an explicit WS_REQUEST_ID_REPLAY_WINDOW_MS and rejects values below 1000ms', async () => {
      setValidEnv();
      process.env.WS_REQUEST_ID_REPLAY_WINDOW_MS = '60000';

      const { config } = await import('./config.js');
      expect(config.wsRequestIdReplayWindowMs).toBe(60_000);

      // Same module cache is reset per test; a below-floor value must abort boot.
      vi.resetModules();
      process.env.WS_REQUEST_ID_REPLAY_WINDOW_MS = '999';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });
  });

  describe('required() / optional() — whitespace and quote stripping', () => {
    it('CFG-03 strips surrounding quotes and whitespace from required values', async () => {
      setValidEnv();
      process.env.RONIN_RPC_URL = '  "https://stripped.rpc"  ';

      const { config } = await import('./config.js');

      expect(config.roninRpcUrl).toBe('https://stripped.rpc');
    });

    it('CFG-04 strips quotes from optional values', async () => {
      setValidEnv();
      process.env.NODE_ENV = "'production'";

      const { config } = await import('./config.js');

      expect(config.nodeEnv).toBe('production');
    });

    it('CFG-05 uses fallback when optional var is undefined', async () => {
      setValidEnv();
      // NODE_ENV intentionally not set

      const { config } = await import('./config.js');

      expect(config.nodeEnv).toBe('development');
    });
  });

  describe('validatePrivateKey() — format enforcement', () => {
    it('CFG-06 exits when OPERATOR_PRIVATE_KEY is not 0x + 64 hex chars', async () => {
      setValidEnv();
      process.env.OPERATOR_PRIVATE_KEY = '0xdeadbeef';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });

    it('CFG-06b exits when OPERATOR_PRIVATE_KEY lacks 0x prefix', async () => {
      setValidEnv();
      process.env.OPERATOR_PRIVATE_KEY = 'a'.repeat(64);

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });
  });

  describe('validateAddress() — format enforcement', () => {
    it('CFG-07 exits when VAULT_ADDRESS is not 0x + 40 hex chars', async () => {
      setValidEnv();
      process.env.VAULT_ADDRESS = '0xnotanaddress';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });
  });

  describe('optionalInt() — parsing and validation', () => {
    it('CFG-08 exits when PORT is set but not a valid number', async () => {
      setValidEnv();
      process.env.PORT = 'not-a-number';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });

    it('CFG-09 uses fallback when PORT is undefined', async () => {
      setValidEnv();

      const { config } = await import('./config.js');

      expect(config.port).toBe(8080);
    });

    it('CFG-10 parses valid PORT value as a number', async () => {
      setValidEnv();
      process.env.PORT = '3000';

      const { config } = await import('./config.js');

      expect(config.port).toBe(3000);
    });

    it('CFG-10b strips quotes around an integer before parsing', async () => {
      setValidEnv();
      process.env.PORT = '"4000"';

      const { config } = await import('./config.js');

      expect(config.port).toBe(4000);
    });

    it('CFG-18 defaults eventsPollIntervalMs to 2000ms (one poll per measured Ronin L2 ~2s block)', async () => {
      setValidEnv();
      // EVENTS_POLL_INTERVAL_MS intentionally not set — exercises the fallback.

      const { config } = await import('./config.js');

      expect(config.eventsPollIntervalMs).toBe(2000);
    });

    it('CFG-19 parses an explicit EVENTS_POLL_INTERVAL_MS override', async () => {
      setValidEnv();
      process.env.EVENTS_POLL_INTERVAL_MS = '5000';

      const { config } = await import('./config.js');

      expect(config.eventsPollIntervalMs).toBe(5000);
    });

    it('CFG-20 rejects precision-losing integers (above Number.MAX_SAFE_INTEGER)', async () => {
      setValidEnv();
      // 2^53 + 1 — Number() parses it but loses precision, so it must be rejected.
      process.env.PORT = '9007199254740993';

      await expect(import('./config.js')).rejects.toThrow('PROCESS_EXIT');
    });
  });

  describe('bot configuration — IIFE branches', () => {
    it('CFG-11 BOT_PRIVATE_KEY empty preserves empty string literal', async () => {
      setValidEnv();

      const { config } = await import('./config.js');

      expect(config.botPrivateKey).toBe('');
      expect(config.botAddress).toBe('');
    });

    it('CFG-12 BOT_PRIVATE_KEY set validates and casts as 0x-prefixed string', async () => {
      setValidEnv();
      const BOT_PK = `0x${'b'.repeat(64)}`;
      process.env.BOT_PRIVATE_KEY = BOT_PK;

      const { config } = await import('./config.js');

      expect(config.botPrivateKey).toBe(BOT_PK);
    });

    it('CFG-13 botEnabled coerces "true" string to boolean true', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'true';

      const { config } = await import('./config.js');

      expect(config.botEnabled).toBe(true);
    });

    it('CFG-13b botEnabled stays false for any non-"true" value', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'yes';

      const { config } = await import('./config.js');

      expect(config.botEnabled).toBe(false);
    });
  });

  describe('bot mainnet guard — bot:disabled_by_network_gate', () => {
    it('CFG-14 BOT_ENABLED=true + CHAIN_ID=2020 → botEnabled false (mainnet gate)', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'true';
      process.env.CHAIN_ID = '2020';

      const { config } = await import('./config.js');

      expect(config.botEnabled).toBe(false);
    });

    it('CFG-15 BOT_ENABLED=true + CHAIN_ID=2020 → structured warn log emitted with action bot:disabled_by_network_gate', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'true';
      process.env.CHAIN_ID = '2020';

      const { logger } = await import('./logger.js');

      await import('./config.js');

      expect(logger.warn).toHaveBeenCalledWith(
        'bot:disabled_by_network_gate',
        expect.objectContaining({
          action: 'bot:disabled_by_network_gate',
          chainId: 2020,
          reason: 'bot is testnet-QA-only',
        }),
      );
    });

    it('CFG-16 BOT_ENABLED=true + CHAIN_ID=202601 (saigon) → botEnabled remains true', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'true';
      process.env.CHAIN_ID = '202601';

      const { config } = await import('./config.js');

      expect(config.botEnabled).toBe(true);
    });

    it('CFG-17 BOT_ENABLED=false + CHAIN_ID=2020 → botEnabled false (no log emitted)', async () => {
      setValidEnv();
      process.env.BOT_ENABLED = 'false';
      process.env.CHAIN_ID = '2020';

      const { logger } = await import('./logger.js');
      const { config } = await import('./config.js');

      expect(config.botEnabled).toBe(false);
      expect(logger.warn).not.toHaveBeenCalledWith(
        'bot:disabled_by_network_gate',
        expect.anything(),
      );
    });
  });
});
