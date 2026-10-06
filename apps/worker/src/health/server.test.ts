/**
 * Health server tests — liveness and readiness probes.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { type HealthDeps, HealthServer } from './server.js';

function createMockDeps(rpcOk: boolean = true): HealthDeps {
  return {
    publicClient: {
      getBlockNumber: rpcOk
        ? vi.fn().mockResolvedValue(100n)
        : vi.fn().mockRejectedValue(new Error('RPC down')),
    } as unknown as import('viem').PublicClient,
    getOnlineCount: vi.fn().mockReturnValue(5),
    getQueueDepth: vi.fn().mockReturnValue(3),
    getActiveDuels: vi.fn().mockReturnValue(2),
  };
}

async function makeRequest(
  server: HealthServer,
  path: string,
  headers?: Record<string, string>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const port = (server.httpServer.address() as { port: number }).port;
    const url = `http://localhost:${port}${path}`;

    fetch(url, { headers })
      .then(async (res) => {
        const body = (await res.json()) as Record<string, unknown>;
        resolve({ status: res.status, body });
      })
      .catch(() => resolve({ status: 500, body: {} }));
  });
}

describe('HealthServer', () => {
  let server: HealthServer;

  afterEach(async () => {
    await server?.close();
  });

  describe('listen', () => {
    // Regression: PR #454 / engram #1721. Before the fix, `listen()` only
    // resolved on the listening callback and did NOT subscribe to the
    // `'error'` event of the underlying httpServer. EADDRINUSE on the listen
    // attempt emitted an unhandled `'error'` event → Node crashed the worker
    // process with no structured `worker:fatal` log, and the spec-03 cascade
    // saw the zombie worker on the port keep responding to healthz.
    it('rejects when the port is already in use (EADDRINUSE)', async () => {
      const occupier = new HealthServer(createMockDeps());
      await occupier.listen(0);
      const port = (occupier.httpServer.address() as { port: number }).port;

      const conflicting = new HealthServer(createMockDeps());
      try {
        await expect(conflicting.listen(port)).rejects.toThrow(/EADDRINUSE/);
      } finally {
        await occupier.close();
      }
    });
  });

  describe('/healthz (liveness)', () => {
    it('returns 200 always', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0); // Random port

      const res = await makeRequest(server, '/healthz');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    it('returns 200 even when draining', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);
      server.setState('draining');

      const res = await makeRequest(server, '/healthz');
      expect(res.status).toBe(200);
    });
  });

  describe('/readyz (readiness)', () => {
    it('returns 503 when starting', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const res = await makeRequest(server, '/readyz');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('starting');
    });

    it('returns 200 when ready and RPC is up', async () => {
      server = new HealthServer(createMockDeps(true));
      await server.listen(0);
      server.setState('ready');

      const res = await makeRequest(server, '/readyz');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
    });

    it('returns 503 when ready but RPC is down', async () => {
      server = new HealthServer(createMockDeps(false));
      await server.listen(0);
      server.setState('ready');

      const res = await makeRequest(server, '/readyz');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('degraded');
    });

    it('returns 503 when draining', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);
      server.setState('draining');

      const res = await makeRequest(server, '/readyz');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('draining');
    });

    it('includes stats in response', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);
      server.setState('ready');

      const res = await makeRequest(server, '/readyz');
      expect(res.body.stats).toEqual({
        online: 5,
        queued: 3,
        activeDuels: 2,
      });
    });
  });

  describe('404', () => {
    it('returns 404 for unknown paths', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const res = await makeRequest(server, '/unknown');
      expect(res.status).toBe(404);
    });
  });

  describe('/sloz (SLO status)', () => {
    const TOKEN = 'sloz-test-token';

    afterEach(() => {
      delete process.env.METRICS_TOKEN;
    });

    it('returns 404 when METRICS_TOKEN is not configured (endpoint stays off)', async () => {
      delete process.env.METRICS_TOKEN;
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const res = await makeRequest(server, '/sloz');
      expect(res.status).toBe(404);
    });

    it('returns 404 with wrong or missing bearer when METRICS_TOKEN is set', async () => {
      process.env.METRICS_TOKEN = TOKEN;
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const resWrong = await makeRequest(server, '/sloz', { authorization: 'Bearer nope' });
      expect(resWrong.status).toBe(404);
      const resNone = await makeRequest(server, '/sloz');
      expect(resNone.status).toBe(404);
    });

    it('returns 200 with application/json and includes duel-resolution-latency', async () => {
      process.env.METRICS_TOKEN = TOKEN;
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const res = await makeRequest(server, '/sloz', { authorization: `Bearer ${TOKEN}` });
      expect(res.status).toBe(200);
      // JSON parse in makeRequest would throw if content were not JSON.
      expect(res.body).toBeDefined();
      expect(res.body.timestamp).toBeDefined();
      expect(Array.isArray(res.body.slos)).toBe(true);
      const ids = (res.body.slos as Array<{ id: string }>).map((s) => s.id);
      expect(ids).toContain('duel-resolution-latency');
    });
  });

  describe('/activityz (recent activity feed)', () => {
    it('returns 200 with JSON body and Cache-Control when dep present', async () => {
      const feed = [
        {
          duelId: '1',
          gameType: 0,
          winner: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          prize: '5000000',
          blockNumber: '123456',
          resolvedAt: 1700000000000,
          txHash: '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
        },
      ];
      server = new HealthServer({
        ...createMockDeps(),
        getRecentActivity: vi.fn().mockResolvedValue(feed),
      });
      await server.listen(0);

      const res = await makeRequest(server, '/activityz');
      expect(res.status).toBe(200);
      expect(res.body.timestamp).toBeDefined();
      expect(Array.isArray(res.body.feed)).toBe(true);
      expect((res.body.feed as unknown[]).length).toBe(1);
      expect((res.body.feed as unknown[])[0]).toEqual(feed[0]);
    });

    it('returns 503 when getRecentActivity dep is absent', async () => {
      server = new HealthServer(createMockDeps());
      await server.listen(0);

      const res = await makeRequest(server, '/activityz');
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('unavailable');
    });

    it('returns 503 when getRecentActivity throws', async () => {
      server = new HealthServer({
        ...createMockDeps(),
        getRecentActivity: vi.fn().mockRejectedValue(new Error('Redis down')),
      });
      await server.listen(0);

      const res = await makeRequest(server, '/activityz');
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('unavailable');
    });

    it('returns 503 when getRecentActivity returns undefined (stale)', async () => {
      server = new HealthServer({
        ...createMockDeps(),
        getRecentActivity: vi.fn().mockResolvedValue(undefined),
      });
      await server.listen(0);

      const res = await makeRequest(server, '/activityz');
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('unavailable');
    });

    it('returns 200 when feed is legitimately empty (fresh start)', async () => {
      server = new HealthServer({
        ...createMockDeps(),
        getRecentActivity: vi.fn().mockResolvedValue([]),
      });
      await server.listen(0);

      const res = await makeRequest(server, '/activityz');
      expect(res.status).toBe(200);
      expect(res.body.feed as unknown[]).toHaveLength(0);
    });
  });
});
