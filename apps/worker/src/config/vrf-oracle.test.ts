import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NonceQueue } from '../operator/nonce-queue.js';
import type { VrfOracleFactory } from './vrf-oracle.js';

/**
 * The keeper's enable/disable decision and its watch-client choice.
 *
 * These existed without any test, and both failure modes were silent: a keeper
 * that never started because a variable was missing, and a keeper that never
 * subscribed because the deployment had no WebSocket client. Neither produced an
 * error, so the first evidence was a duel that expired.
 */

const { resolveVrfOracleEnabled, startVrfOracleIfConfigured } = await import('./vrf-oracle.js');

const COORDINATOR = '0x997021d723f3d91fa6491e34c1f980c6352d144b';
const KEY = `0x${'ab'.repeat(32)}`;

/** A stub queue for the factory wiring: identity, never used by the fake factory. */
const NONCE_QUEUE: NonceQueue = { enqueue: vi.fn() } as unknown as NonceQueue;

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

describe('resolveVrfOracleEnabled — oracle key format', () => {
  it('rejects a malformed oracle key', () => {
    // A key is a secp256k1 private key: 0x + 64 hex chars (32 bytes).
    expect(resolveVrfOracleEnabled('0x1234', COORDINATOR)).toBe(false); // too short
    expect(resolveVrfOracleEnabled(`0x${'ab'.repeat(16)}`, COORDINATOR)).toBe(false); // 16 bytes
    expect(resolveVrfOracleEnabled(`0x${'ab'.repeat(31)}a`, COORDINATOR)).toBe(false); // 63 hex
    expect(resolveVrfOracleEnabled(`0x${'ab'.repeat(32)}a`, COORDINATOR)).toBe(false); // 65 hex
    expect(resolveVrfOracleEnabled(`0x${'zz'.repeat(32)}`, COORDINATOR)).toBe(false); // non-hex
  });

  it('accepts a 0x + 64-hex key', () => {
    expect(resolveVrfOracleEnabled(`0x${'a1'.repeat(32)}`, COORDINATOR)).toBe(true);
  });
});

describe('startVrfOracleIfConfigured', () => {
  const originalKey = process.env.VRF_ORACLE_KEY;
  const originalCoordinator = process.env.VRF_COORDINATOR_ADDRESS;
  const stop = vi.fn();
  let oracleFactory: VrfOracleFactory;

  beforeEach(() => {
    stop.mockReset();
    oracleFactory = vi.fn().mockReturnValue({ start: async () => {}, stop });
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
    expect(await startVrfOracleIfConfigured(clients(), NONCE_QUEUE, oracleFactory)).toBeUndefined();
    expect(oracleFactory).not.toHaveBeenCalled();
  });

  it('starts the keeper and returns its stop handle when configured', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    expect(await startVrfOracleIfConfigured(clients(), NONCE_QUEUE, oracleFactory)).toBe(stop);
    expect(oracleFactory).toHaveBeenCalledOnce();
    // The queue must reach the factory config: a factory that drops it must not
    // be able to build a service — that is what the allowlist entry rests on.
    expect(oracleFactory).toHaveBeenCalledWith(
      expect.objectContaining({ nonceQueue: NONCE_QUEUE }),
    );
  });

  it('stays off and never starts when the key is malformed', async () => {
    process.env.VRF_ORACLE_KEY = '0x1234';
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    expect(await startVrfOracleIfConfigured(clients(), NONCE_QUEUE, oracleFactory)).toBeUndefined();
    expect(oracleFactory).not.toHaveBeenCalled();
  });

  it('falls back to the HTTP client when the deployment has no WebSocket', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    const http = { id: 'http' };
    await startVrfOracleIfConfigured(
      { ...(clients() as object), publicClient: http } as never,
      NONCE_QUEUE,
      oracleFactory,
    );
    expect(oracleFactory).toHaveBeenCalledWith(expect.objectContaining({ wsPublicClient: http }));
  });

  it('prefers the WebSocket client when one exists', async () => {
    process.env.VRF_ORACLE_KEY = KEY;
    process.env.VRF_COORDINATOR_ADDRESS = COORDINATOR;
    const ws = { id: 'ws' };
    await startVrfOracleIfConfigured(clients(ws), NONCE_QUEUE, oracleFactory);
    expect(oracleFactory).toHaveBeenCalledWith(expect.objectContaining({ wsPublicClient: ws }));
  });
});
