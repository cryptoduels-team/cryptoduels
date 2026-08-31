/**
 * Health server unit tests as BDD scenarios — uses real HealthServer.
 *
 * Run: pnpm test -- health-server.bdd.test.ts
 *
 * Production code: apps/worker/src/health/server.ts
 */

import type { PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { HealthServer, type HealthState } from './server.js';

const _createServer = (overrides?: {
  rpcOk?: boolean;
  redisOk?: boolean;
  draining?: boolean;
}): { server: HealthServer; state: HealthServer } => {
  const mockClient = {
    getBlockNumber: async () => {
      if (!overrides?.rpcOk) throw new Error('RPC connection failed');
      return 100n;
    },
  } as unknown as PublicClient;

  const server = new HealthServer({
    publicClient: mockClient,
    getOnlineCount: async () => 0,
    getQueueDepth: async () => 0,
    getActiveDuels: async () => 0,
    checkRedis:
      overrides && Object.hasOwn(overrides, 'redisOk')
        ? overrides.redisOk
          ? async () => true
          : async () => false
        : undefined,
    isMatchmakingPaused: overrides?.draining ? () => true : () => false,
    getPauseReason: () => null,
  });
  return { server, state: server };
};

describe('BDD Health Checks — Liveness and Readiness', () => {
  it('HC-01: liveness /healthz returns 200 OK', async () => {
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/healthz`);
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('ok');
    expect(body.state).toBe('starting');

    server.setState('ready');
    const res2 = await fetch(`http://localhost:${port}/healthz`);
    expect(res2.status).toBe(200);
    const body2 = JSON.parse(await res2.text());
    expect(body2.state).toBe('ready');

    server.httpServer.close();
  });

  it('HC-02: liveness /healthz returns 200 even when draining', async () => {
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    server.setState('draining');
    const res = await fetch(`http://localhost:${port}/healthz`);
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.state).toBe('draining');

    server.httpServer.close();
  });

  it('HC-03: readiness /readyz returns 200 when RPC OK', async () => {
    const { server } = _createServer({ rpcOk: true });
    server.setState('ready');
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('ready');
    expect(body.checks.rpc).toBe(true);

    server.httpServer.close();
  });

  it('HC-04: readiness /readyz returns 503 when RPC fails', async () => {
    const { server } = _createServer({ rpcOk: false });
    server.setState('ready');
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(503);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('degraded');
    expect(body.checks.rpc).toBe(false);

    server.httpServer.close();
  });

  it('HC-05: readiness /readyz returns 503 when draining', async () => {
    const { server } = _createServer({ rpcOk: true });
    server.setState('draining');
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(503);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('draining');

    server.httpServer.close();
  });

  it('HC-06: readiness /readyz returns 503 when starting', async () => {
    const { server } = _createServer({ rpcOk: true });
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(503);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('starting');

    server.httpServer.close();
  });

  it('HC-07: readiness includes Redis check when configured', async () => {
    const { server } = _createServer({ rpcOk: true, redisOk: true });
    server.setState('ready');
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.checks.redis).toBe(true);

    server.httpServer.close();
  });

  it('HC-08: readiness returns 503 when Redis fails', async () => {
    const { server } = _createServer({ rpcOk: true, redisOk: false });
    server.setState('ready');
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/readyz`);
    expect(res.status).toBe(503);
    const body = JSON.parse(await res.text());
    expect(body.checks.redis).toBe(false);

    server.httpServer.close();
  });

  it('HC-09a: metrics /metricsz disabled by default returns 404', async () => {
    process.env.METRICS_TOKEN = '';
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/metricsz`);
    expect(res.status).toBe(404);
    await res.text(); // consume body so undici's pending read settles

    server.httpServer.close();
  });

  it('HC-09b: metrics /metricsz with METRICS_TOKEN and correct bearer returns 200 JSON', async () => {
    process.env.METRICS_TOKEN = 'test-token-abc';
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/metricsz`, {
      headers: { authorization: 'Bearer test-token-abc' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('timestamp');
    expect(body).toHaveProperty('rpc');

    server.httpServer.close();
  });

  it('HC-09c: metrics /metricsz wrong or missing bearer returns 404', async () => {
    process.env.METRICS_TOKEN = 'test-token-abc';
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/metricsz`, {
      headers: { authorization: 'Bearer wrong-token' },
    });
    expect(res.status).toBe(404);
    await res.text(); // consume body so undici's pending read settles

    const resNoAuth = await fetch(`http://localhost:${port}/metricsz`);
    expect(resNoAuth.status).toBe(404);
    await resNoAuth.text(); // consume body so undici's pending read settles

    server.httpServer.close();
  });

  it('HC-10: unknown endpoint returns 404', async () => {
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/unknown`);
    expect(res.status).toBe(404);
    const body = JSON.parse(await res.text());
    expect(body.error).toBe('Not found');

    server.httpServer.close();
  });

  it('HC-12: liveness /healthz remains public 200 when METRICS_TOKEN is set', async () => {
    process.env.METRICS_TOKEN = 'test-token';
    const { server } = _createServer();
    await server.listen(0);
    const port = (server.httpServer.address() as { port: number }).port;

    const res = await fetch(`http://localhost:${port}/healthz`);
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.status).toBe('ok');

    server.httpServer.close();
  });

  it('HC-11: health state transitions (starting -> ready -> draining)', () => {
    const { server } = _createServer();
    expect(server.getState()).toBe('starting');
    server.setState('ready');
    expect(server.getState()).toBe('ready');
    server.setState('draining');
    expect(server.getState()).toBe('draining');
  });
});
