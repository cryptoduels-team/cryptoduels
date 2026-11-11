/**
 * The gate in front of the operational endpoints.
 *
 * This is the only security boundary on the health server: /healthz and
 * /readyz are public on purpose, everything else must stay closed. The cases
 * below are ordered by the damage a regression would do.
 */

import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { constantTimeMatch, metricsAuthorized, respondNotFound } from './access.js';

function request(authorization?: string): IncomingMessage {
  return { headers: authorization === undefined ? {} : { authorization } } as IncomingMessage;
}

describe('metricsAuthorized', () => {
  it('stays closed when no token is configured', () => {
    // Fail-closed: an unset METRICS_TOKEN must never mean "open to everyone".
    expect(metricsAuthorized(request('Bearer anything'), {})).toBe(false);
  });

  it('rejects a wrong bearer even when a token is configured', () => {
    expect(metricsAuthorized(request('Bearer nope'), { METRICS_TOKEN: 'secret' })).toBe(false);
  });

  it('rejects a missing or malformed header', () => {
    expect(metricsAuthorized(request(), { METRICS_TOKEN: 'secret' })).toBe(false);
    expect(metricsAuthorized(request('secret'), { METRICS_TOKEN: 'secret' })).toBe(false);
  });

  it('accepts the configured token', () => {
    expect(metricsAuthorized(request('Bearer secret'), { METRICS_TOKEN: 'secret' })).toBe(true);
  });
});

describe('constantTimeMatch', () => {
  it('is true only for equal strings', () => {
    expect(constantTimeMatch('abc', 'abc')).toBe(true);
    expect(constantTimeMatch('abc', 'abd')).toBe(false);
    expect(constantTimeMatch('abc', 'abcd')).toBe(false);
  });
});

describe('respondNotFound', () => {
  it('answers 404 without saying which half failed', () => {
    const calls: unknown[] = [];
    respondNotFound({
      writeHead: (code: number, headers: Record<string, string>) => calls.push([code, headers]),
      end: (body: string) => calls.push(body),
    });
    expect(calls[0]).toEqual([404, { 'Content-Type': 'application/json' }]);
    expect(calls[1]).toBe(JSON.stringify({ error: 'Not found' }));
  });
});
