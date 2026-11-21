/**
 * Wiring assertions for the composition root.
 *
 * `bootstrap.ts` builds the whole worker runtime, so booting it in a test means
 * mocking forty collaborators — more machinery than the wiring is worth. What
 * actually regressed once already is a *disconnection*: the telemetry preload
 * started the SDK and nothing in the drain ever flushed it, so every redeploy
 * dropped the last window of spans and metrics without a single error.
 *
 * A source assertion is the cheap, honest barrier for that class: it fails the
 * moment the call is deleted, renamed, or moved out of the drain, which is
 * exactly the mistake a reviewer cannot see in a diff of a 400-line function.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./bootstrap.ts', import.meta.url), 'utf8');

describe('bootstrap drain wiring', () => {
  it('flushes telemetry during shutdown', () => {
    expect(source).toMatch(/await shutdownTelemetry\(\);/);
  });

  it('flushes telemetry after the WS server and the cache are closed', () => {
    const flushAt = source.indexOf('await shutdownTelemetry();');
    const wsCloseAt = source.indexOf('wsServer.close();');
    const redisAt = source.indexOf('await disconnectRedis();');
    expect(flushAt).toBeGreaterThan(-1);
    expect(wsCloseAt).toBeGreaterThan(-1);
    expect(redisAt).toBeGreaterThan(-1);
    // Producers first, exporter last: flushing earlier drops the spans the
    // drain itself creates.
    expect(flushAt).toBeGreaterThan(wsCloseAt);
    expect(flushAt).toBeGreaterThan(redisAt);
  });

  it('stops the slowlog reporter during shutdown', () => {
    expect(source).toMatch(/slowlogReporter\?\.stop\(\);/);
  });
});

describe('bootstrap VRF operator-nonce wiring', () => {
  // The operator-nonce allowlist entry for oracle-service.ts rests on the
  // injection below: if the queue ever stops reaching the oracle service or
  // the reaper, every CI stage stays green while keeper sends ride viem's
  // nonceManager on the operator EOA.
  it('the VRF oracle service override closure injects the operator nonce queue', () => {
    expect(source).toMatch(/createVrfOracleService\(\{\s*\.\.\.cfg,\s*nonceQueue\s*\}\)/);
  });

  it('startBackgroundServices receives the operator nonce queue (reaper path)', () => {
    expect(source).toMatch(/startBackgroundServices\(\{[^}]*\bnonceQueue,\n/);
  });
});
