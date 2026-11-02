/**
 * `logEvent` — the browser's only path to Axiom.
 *
 * The point of these tests is the contract, not the transport: whatever happens
 * down there, the caller carries on. A lost log line costs less than a deposit
 * that fails because telemetry threw.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logEvent } from './log-event';

type Beacon = (url: string, data: Blob) => boolean;

function stubBeacon(impl: Beacon): ReturnType<typeof vi.fn> {
  const fn = vi.fn(impl);
  Object.defineProperty(navigator, 'sendBeacon', { value: fn, configurable: true });
  return fn;
}

/** The payload the browser handed to the endpoint. */
async function bodyOf(blob: Blob): Promise<Record<string, unknown>> {
  return JSON.parse(await blob.text()) as Record<string, unknown>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('logEvent', () => {
  it('LE.1 — sends the event and its fields to our own endpoint', async () => {
    const beacon = stubBeacon(() => true);

    logEvent('ui:deposit_flow_error', { error: 'boom', attempt: 2 });

    expect(beacon).toHaveBeenCalledTimes(1);
    const [url, blob] = beacon.mock.calls[0] as [string, Blob];
    expect(url).toBe('/api/log');
    expect(await bodyOf(blob)).toEqual({
      event: 'ui:deposit_flow_error',
      level: 'error',
      fields: { error: 'boom', attempt: 2 },
    });
  });

  it('LE.2 — an undefined field is omitted, not sent as null', async () => {
    const beacon = stubBeacon(() => true);

    logEvent('deposit:approve_revoke_failed', { playerId: '0xabc', error: undefined });

    const [, blob] = beacon.mock.calls[0] as [string, Blob];
    expect(await bodyOf(blob)).toMatchObject({ fields: { playerId: '0xabc' } });
  });

  it('LE.3 — falls back to a keepalive fetch when the beacon refuses the event', async () => {
    stubBeacon(() => false);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    logEvent('vault_log_parse_error', { error: 'nope' }, 'warn');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/log',
      expect.objectContaining({ method: 'POST', keepalive: true }),
    );
  });

  it('LE.4 — a failing request never reaches the caller', async () => {
    stubBeacon(() => false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    expect(() => logEvent('ui:deposit_step_failed', { error: 'x' })).not.toThrow();
    // The rejection is swallowed asynchronously; let it settle to be sure.
    await Promise.resolve();
  });

  it('LE.5 — a throwing beacon never reaches the caller', () => {
    stubBeacon(() => {
      throw new Error('beacon exploded');
    });

    expect(() => logEvent('ui:deposit_step_failed', { error: 'x' })).not.toThrow();
  });
});
