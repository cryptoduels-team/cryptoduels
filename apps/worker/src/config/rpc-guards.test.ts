/**
 * Unit tests for startRpcGuards — the RPC-guard extraction from bootstrap.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import * as loggerModule from '../logger.js';
import { startRpcGuards } from './rpc-guards.js';

// ── Module-level mocks ─────────────────────────────────────────────────

const loggerInfoSpy = vi.spyOn(loggerModule.logger, 'info');
const _loggerErrorSpy = vi.spyOn(loggerModule.logger, 'error');

vi.mock('../operator/clients.js', () => ({
  verifyChainId: vi.fn().mockResolvedValue(undefined),
  startChainIdWatch: vi.fn().mockReturnValue({ stop: vi.fn() }),
}));

vi.mock('../duels/vrf-coordinator-guard.js', () => ({
  verifyAndWatchVrfCoordinatorAlignment: vi.fn().mockResolvedValue(() => {}),
}));

const { verifyChainId } = await import('../operator/clients.js');
const { startChainIdWatch: startChainIdWatchMock } = await import('../operator/clients.js');
const { verifyAndWatchVrfCoordinatorAlignment: mockVrfAlignment } = await import(
  '../duels/vrf-coordinator-guard.js'
);

// ── Fixtures ───────────────────────────────────────────────────────────

const CONFIG: Pick<Config, 'chainId' | 'vaultAddress' | 'testnetVrfAddress' | 'vrfAddress'> = {
  chainId: 202601,
  vaultAddress: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  testnetVrfAddress: '0x2222222222222222222222222222222222222222' as `0x${string}`,
  vrfAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
};

const PAUSE_FN = vi.fn();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MOCK_PUBLIC_CLIENT: Record<string, any> = {
  getChainId: vi.fn().mockResolvedValue(202601),
  // ADR-0033: boot also proves the settle ladder can finish before expiration.
  // A reachable ladder (300 + 50 < 900) keeps every other guard test unaffected.
  readContract: vi.fn(async ({ functionName }: { functionName: string }) => {
    if (functionName === 'FALLBACK_MIN_AGE') return 300n;
    if (functionName === 'FALLBACK_REVEAL_DISTANCE') return 50n;
    if (functionName === 'duelExpirationBlocks') return 900n;
    return 0n;
  }),
  getBlockNumber: vi.fn().mockResolvedValue(BigInt(123456789)),
  getBlock: vi.fn(),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeDeps(overrides?: { chainId?: number; testnetVrfAddress?: `0x${string}` | '' }) {
  return {
    config: {
      chainId: overrides?.chainId ?? CONFIG.chainId,
      vaultAddress: CONFIG.vaultAddress,
      testnetVrfAddress: overrides?.testnetVrfAddress ?? CONFIG.testnetVrfAddress,
      vrfAddress: CONFIG.vrfAddress,
    },
    clients: { publicClient: MOCK_PUBLIC_CLIENT } as Parameters<
      typeof startRpcGuards
    >[0]['clients'],
    pause: PAUSE_FN,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('startRpcGuards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.clearAllTimers();
    (verifyChainId as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockReturnValue({ stop: vi.fn() });
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockResolvedValue(() => {});
    PAUSE_FN.mockClear();
  });

  it('returns blockNumber and stopAll on success', async () => {
    const { blockNumber, stopAll } = await startRpcGuards(makeDeps());

    expect(blockNumber).toBe(BigInt(123456789));
    expect(typeof stopAll).toBe('function');
  });

  it('calls verifyChainId, VRF alignment watch, and chain-id watch in order', async () => {
    await startRpcGuards(makeDeps());

    expect(verifyChainId).toHaveBeenCalledWith(MOCK_PUBLIC_CLIENT, 202601);
    expect(mockVrfAlignment).toHaveBeenCalledWith(
      expect.objectContaining({
        publicClient: MOCK_PUBLIC_CLIENT,
        vaultAddress: CONFIG.vaultAddress,
        expectedCoordinator: CONFIG.testnetVrfAddress,
      }),
    );
    expect(startChainIdWatchMock).toHaveBeenCalledWith(
      MOCK_PUBLIC_CLIENT,
      202601,
      expect.objectContaining({ intervalMs: 60_000 }),
    );
  });

  it('pauses on VRF coordinator drift', async () => {
    let onDriftCallback: ((arg: string) => void) | undefined;
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockImplementation(async (deps) => {
      onDriftCallback = deps.onDrift;
      return () => {};
    });

    await startRpcGuards(makeDeps());

    // eslint-disable-next-line @typescript-eslint/no-base-to-string
    onDriftCallback?.('0xdead' as unknown as string);

    expect(PAUSE_FN).toHaveBeenCalledWith('VRF_COORDINATOR_MISMATCH');
  });

  it('pauses on chain-id drift', async () => {
    let onDriftCallback: ((actual: number) => void) | undefined;
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockImplementation(
      (_client, _expected, opts) => {
        onDriftCallback = opts.onDrift;
        return { stop: vi.fn() };
      },
    );

    await startRpcGuards(makeDeps());

    onDriftCallback?.(999999);

    expect(PAUSE_FN).toHaveBeenCalledWith('RPC_CHAIN_MISMATCH');
  });

  it('logs rpc:connected with block number', async () => {
    await startRpcGuards(makeDeps());

    expect(loggerInfoSpy).toHaveBeenCalledWith('rpc:connected', {
      blockNumber: '123456789',
    });
  });

  it('re-throws on chain ID mismatch', async () => {
    (verifyChainId as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('chain mismatch'));

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('chain mismatch');
  });

  it('re-throws on VRF alignment mismatch', async () => {
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('VRF mismatch'));

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('VRF mismatch');
  });

  it('re-throws on getBlockNumber failure', async () => {
    (MOCK_PUBLIC_CLIENT.getBlockNumber as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('RPC error'),
    );

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('RPC error');
  });

  it('stopAll shuts down both chain watch and VRF alignment watch', async () => {
    const chainStop = vi.fn();
    const vrfStop = vi.fn();
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockReturnValue({ stop: chainStop });
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockResolvedValue(vrfStop);

    const { stopAll } = await startRpcGuards(makeDeps());

    stopAll();

    expect(chainStop).toHaveBeenCalledTimes(1);
    expect(vrfStop).toHaveBeenCalledTimes(1);
  });

  it('passes vrfAddress as expectedCoordinator when testnetVrfAddress is empty', async () => {
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockReset();

    await startRpcGuards(makeDeps({ testnetVrfAddress: '' }));

    expect(mockVrfAlignment).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedCoordinator: CONFIG.vrfAddress,
      }),
    );
  });
});

describe('startRpcGuards — a failed bootstrap must not leak its watchers', () => {
  // This describe is separate from the first one, so it needs the same reset:
  // without it, call counts and mock implementations leak between tests and a
  // "was not called" assertion fails for reasons unrelated to the code.
  beforeEach(() => {
    vi.clearAllMocks();
    (verifyChainId as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockReturnValue({ stop: vi.fn() });
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockResolvedValue(() => {});
    (MOCK_PUBLIC_CLIENT.getBlockNumber as ReturnType<typeof vi.fn>).mockResolvedValue(
      BigInt(123456789),
    );
  });

  it('stops both watches when getBlockNumber fails after they were started', async () => {
    // getBlockNumber runs AFTER the VRF and chain-id watches exist. If it throws,
    // nothing stops them: the intervals keep firing against a process that is
    // about to exit(1), and in a supervised restart they pile up per attempt.
    const stopVrf = vi.fn();
    const stopChain = vi.fn();
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockResolvedValue(stopVrf);
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockReturnValue({ stop: stopChain });
    (MOCK_PUBLIC_CLIENT.getBlockNumber as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('rpc down'),
    );

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('rpc down');

    expect(stopVrf).toHaveBeenCalledTimes(1);
    expect(stopChain).toHaveBeenCalledTimes(1);
  });

  it('stops the VRF watch when the chain-id watch fails after it started', async () => {
    // Partial start: the VRF watch is already up when startChainIdWatch throws,
    // so chainWatch is still undefined. The catch must stop what exists.
    const stopVrf = vi.fn();
    (mockVrfAlignment as ReturnType<typeof vi.fn>).mockResolvedValue(stopVrf);
    (startChainIdWatchMock as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('watch setup failed');
    });

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('watch setup failed');

    expect(stopVrf).toHaveBeenCalledTimes(1);
  });

  it('re-throws on verifyChainId failure without starting any watch', async () => {
    (verifyChainId as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('chain mismatch'));

    await expect(startRpcGuards(makeDeps())).rejects.toThrow('chain mismatch');

    expect(mockVrfAlignment).not.toHaveBeenCalled();
    expect(startChainIdWatchMock).not.toHaveBeenCalled();
  });
});
