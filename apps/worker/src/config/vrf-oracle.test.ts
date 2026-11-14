import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The keeper's enable/disable decision and its watch-client choice.
 *
 * These existed without any test, and both failure modes were silent: a keeper
 * that never started because a variable was missing, and a keeper that never
 * subscribed because the deployment had no WebSocket client. Neither produced an
 * error, so the first evidence was a duel that expired.
 */

const createVrfOracleService = vi.hoisted(() => vi.fn());

vi.mock('../vrf/oracle-service.js', () => ({
  createVrfOracleService: (...args: unknown[]) => createVrfOracleService(...args),
}));

const { resolveVrfOracleEnabled, startVrfOracleIfConfigured } = await import('./vrf-oracle.js');

const COORDINATOR = '0x997021d723f3d91fa6491e34c1f980c6352d144b';
const KEY = `0x${'ab'.repeat(32)}`;

function clients(wsPublicClient: unknown = null) {
  return {
    publicClient: { id: 'http' },
    walletClient: { id: 'wallet' },
    wsPublicClient,
  } as never;
}

describe('resolveVrfOracleEnabled', () => {
  it('requires both variables', () => {
    expect(resolveVrfOracleEnabled('', COORDINATOR)).toBe(false);
    expect(resolveVrfOracleEnabled(KEY, '')).toBe(false);
  });

  it('rejects whitespace-only values', () => {
    expect(resolveVrfOracleEnabled('   ', COORDINATOR)).toBe(false);
    expect(resolveVrfOracleEnabled(KEY, '  ')).toBe(false);
  });

  it('rejects a malformed coordinator address', () => {
    expect(resolveVrfOracleEnabled(KEY, '0x1234')).toBe(false);
    expect(resolveVrfOracleEnabled(KEY, `0x${'zz'.repeat(20)}`)).toBe(false);
  });

  it('enables when both are present and the address is well formed', () => {
    expect(resolveVrfOracleEnabled(KEY, COORDINATOR)).toBe(true);
  });
});

describe('startVrfOracleIfConfigured', () => {
  const originalKey = process.env.VRF_ORACLE_KEY;
  const originalCoordinator = process.env.VRF_COORDINATOR_ADDRESS;
  const stop = vi.fn();

  beforeEach(() => {
    createVrfOracleService.mockReset();
    stop.mockReset();
    createVrfOracleService.mockReturnValue({ start: async () => {}, stop });
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.VRF_ORACLE_KEY;
    else process.env.VRF_ORACLE_KEY = originalKey;
    if (originalCoordinator === undefined) delete process.env.VRF_COORDINATOR_ADDRESS;
    else process.env.VRF_COORDINATOR_ADDRESS = originalCoordinator;
  });

  it('does nothing when the environment is incomplete', async () => {
    delete process.env.VRF_ORACLE_KEY;
    delete process.env.VRF_COORDINATOR_ADDRESS;
    expect(await startVrfOracleIfConfigured(clients())).toBeUndefined();
    expect(createVrfOracleService).not.toHaveBeenCalled();
  });

  it('starts the keeper and returns its stop handle when configured', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    expect(await startVrfOracleIfConfigured(clients())).toBe(stop);
    expect(createVrfOracleService).toHaveBeenCalledOnce();
  });

  it('falls back to the HTTP client when the deployment has no WebSocket', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    const http = { id: 'http' };
    await startVrfOracleIfConfigured({ ...(clients() as object), publicClient: http } as never);
    expect(createVrfOracleService).toHaveBeenCalledWith(
      expect.objectContaining({ wsPublicClient: http }),
    );
  });

  it('prefers the WebSocket client when one exists', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    const ws = { id: 'ws' };
    await startVrfOracleIfConfigured(clients(ws));
    expect(createVrfOracleService).toHaveBeenCalledWith(
      expect.objectContaining({ wsPublicClient: ws }),
    );
  });
});
