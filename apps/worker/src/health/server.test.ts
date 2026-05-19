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
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const port = (server.httpServer.address() as { port: number }).port;
    const url = `http://localhost:${port}${path}`;

    fetch(url)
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
});
