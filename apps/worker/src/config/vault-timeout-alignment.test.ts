import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as loggerModule from '../logger.js';
import {
  type VaultTimeoutWatchDeps,
  verifyAndWatchVaultTimeoutAlignment,
  verifyVaultTimeoutAlignment,
} from './vault-timeout-alignment.js';

// ── Fixtures ───────────────────────────────────────────────────────────

const loggerErrorSpy = vi.spyOn(loggerModule.logger, 'error');
const loggerWarnSpy = vi.spyOn(loggerModule.logger, 'warn');

const VAULT_ADDR = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const OPERATOR_ADDR = '0x2222222222222222222222222222222222222222';
const EXPECTED_TIMEOUT = 300;

function makeReadContractMock(defaultReturn: bigint = BigInt(500)) {
  return vi.fn().mockReturnValue(Promise.resolve(defaultReturn)) as ReturnType<typeof vi.fn>;
}

function makeDeps(overrides: Partial<VaultTimeoutWatchDeps> = {}): VaultTimeoutWatchDeps {
  const readFn = overrides.publicClient?.readContract ?? makeReadContractMock();
  return {
    publicClient: { readContract: readFn } as unknown as VaultTimeoutWatchDeps['publicClient'],
    vaultAddress: VAULT_ADDR,
    operatorAddress: OPERATOR_ADDR,
    expectedEmergencyTimeoutBlocks: overrides.expectedEmergencyTimeoutBlocks ?? EXPECTED_TIMEOUT,
    onDrift: overrides.onDrift ?? vi.fn(),
    intervalMs: overrides.intervalMs,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('vault-timeout-alignment', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  describe('verifyVaultTimeoutAlignment', () => {
    it('no error log when values match', async () => {
      const deps = makeDeps({ expectedEmergencyTimeoutBlocks: 500 });
      (deps.publicClient.readContract as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(Promise.resolve(BigInt(500)))
        .mockReturnValueOnce(Promise.resolve(BigInt(7200)));

      await verifyVaultTimeoutAlignment(deps);

      const errorCalls = loggerErrorSpy.mock.calls.filter(
        (c) => c[0] === 'vault:timeout_alignment_drift',
      );
      expect(errorCalls).toHaveLength(0);
    });

    it('logs drift and calls onDrift on mismatch', async () => {
      const onDrift = vi.fn();
      const readFn = vi
        .fn()
        .mockReturnValueOnce(Promise.resolve(BigInt(500)))
        .mockReturnValueOnce(Promise.resolve(BigInt(7200)));
      const deps = makeDeps({ onDrift, publicClient: { readContract: readFn } });

      await verifyVaultTimeoutAlignment(deps);

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        'vault:timeout_alignment_drift',
        expect.objectContaining({ expected: EXPECTED_TIMEOUT, onChain: '500' }),
      );
      expect(onDrift).toHaveBeenCalledWith(
        expect.objectContaining({ expected: EXPECTED_TIMEOUT, onChain: BigInt(500) }),
      );
    });

    it('swallows a throwing onDrift callback', async () => {
      const onDrift = vi.fn(() => {
        throw new Error('boom');
      });
      const readFn = vi
        .fn()
        .mockReturnValueOnce(Promise.resolve(BigInt(500)))
        .mockReturnValueOnce(Promise.resolve(BigInt(7200)));
      const deps = makeDeps({ onDrift, publicClient: { readContract: readFn } });

      await expect(verifyVaultTimeoutAlignment(deps)).resolves.toBeUndefined();

      expect(onDrift).toHaveBeenCalled();
      const errorCalls = loggerErrorSpy.mock.calls;
      expect(errorCalls.some((c) => c[0] === 'vault:timeout_alignment_drift_callback_failed')).toBe(
        true,
      );
    });

    it('logs warning on read failure, does not throw', async () => {
      const deps = makeDeps({
        publicClient: {
          readContract: () => {
            throw new Error('RPC timeout');
          },
        } as VaultTimeoutWatchDeps['publicClient'],
      });

      await expect(verifyVaultTimeoutAlignment(deps)).resolves.toBeUndefined();

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        'vault:timeout_alignment_read_failed',
        expect.any(Object),
      );
    });
  });

  describe('verifyAndWatchVaultTimeoutAlignment', () => {
    it('returns idempotent stop function', async () => {
      const readFn = vi.fn().mockReturnValue(Promise.resolve(BigInt(500)));
      const deps = makeDeps({ publicClient: { readContract: readFn } });

      const stop = await verifyAndWatchVaultTimeoutAlignment(deps);
      expect(typeof stop).toBe('function');
      // Should be safe to call multiple times (idempotent).
      stop();
      stop();
    });

    it('does not throw on initial drift (non-fatal)', async () => {
      const onDrift = vi.fn();
      const readFn = vi
        .fn()
        .mockReturnValueOnce(Promise.resolve(BigInt(500))) // drift: 500 ≠ 300
        .mockReturnValueOnce(Promise.resolve(BigInt(7200)));
      const deps = makeDeps({ onDrift, publicClient: { readContract: readFn } });

      // Must not throw — transient RPC failure must not block boot.
      await expect(verifyAndWatchVaultTimeoutAlignment(deps)).resolves.toBeDefined();
      expect(onDrift).toHaveBeenCalledTimes(1);
    });

    it('drift re-logs when watch check fails (read error)', async () => {
      let callCount = 0;
      const readFn = vi.fn(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve(BigInt(500)); // initial drift
        throw new Error('RPC timeout on watch tick'); // watch tick fails
      }) as VaultTimeoutWatchDeps['publicClient']['readContract'];
      const deps = makeDeps({ publicClient: { readContract: readFn } });

      const stop = await verifyAndWatchVaultTimeoutAlignment(deps);
      // Initial drift logged.
      const driftCount1 = loggerErrorSpy.mock.calls.filter(
        (c) => c[0] === 'vault:timeout_alignment_drift',
      ).length;
      expect(driftCount1).toBeGreaterThanOrEqual(1);

      // Watch tick fails — read_failed logged (not thrown), drift NOT re-logged.
      vi.advanceTimersByTime(60_000);
      const checkFailedCount = loggerWarnSpy.mock.calls.filter(
        (c) => c[0] === 'vault:timeout_alignment_read_failed',
      ).length;
      expect(checkFailedCount).toBeGreaterThanOrEqual(1);

      stop();
    });
  });
});
