/**
 * /statsz — public product counters for the lobby ticker.
 *
 * Rules this pins, in risk order:
 *   1. Never report a number we did not measure: a missing counter is a 503,
 *      not a zero (HANDOFF-v2 §6.7 — an invented figure on a money platform is
 *      trust debt).
 *   2. Never expose the internal health surface: only the four aggregates.
 *   3. Never crash the server: a rejecting dep is a 503, not a stack trace.
 */

import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { type HealthDeps, HealthServer } from './server.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

function createMockDeps(): HealthDeps {
  return {
    publicClient: {
      getBlockNumber: vi.fn().mockResolvedValue(100n),
    } as unknown as import('viem').PublicClient,
    getOnlineCount: vi.fn().mockReturnValue(5),
    getQueueDepth: vi.fn().mockReturnValue(3),
    getActiveDuels: vi.fn().mockReturnValue(2),
    getEscrowUsdc: vi.fn().mockReturnValue(38),
    getAvgResolutionMs: vi.fn().mockReturnValue(8400),
  };
}

function redisWithResolved(value: string | null): Redis {
  return { get: vi.fn().mockResolvedValue(value) } as unknown as Redis;
}

async function makeRequest(
  server: HealthServer,
  path: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const port = (server.httpServer.address() as { port: number }).port;
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process — not a process spawn
    fetch(`http://127.0.0.1:${port}${path}`).then(async (res) => {
      resolve({ status: res.status, body: (await res.json()) as Record<string, unknown> });
    });
  });
}

describe('/statsz (public product counters)', () => {
  let server: HealthServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it('returns the four aggregates when the counter exists', async () => {
    server = new HealthServer({
      ...createMockDeps(),
      redis: redisWithResolved('1234'),
    });
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.status).toBe(200);
    expect(res.body.stats).toEqual({
      activeDuels: 2,
      queued: 3,
      escrowUsdc: 38,
      resolvedToday: 1234,
      avgResolutionMs: 8400,
    });
    expect(typeof res.body.timestamp).toBe('number');
  });

  it('fails closed with 503 when the resolved counter is missing', async () => {
    server = new HealthServer({ ...createMockDeps(), redis: redisWithResolved(null) });
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('unavailable');
    // The point: no zero invented in place of the missing number.
    expect(res.body.stats).toBeUndefined();
  });

  it('fails closed with 503 when there is no Redis at all', async () => {
    server = new HealthServer(createMockDeps());
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('unavailable');
  });

  it('answers 503 instead of crashing when the counter read rejects', async () => {
    server = new HealthServer({
      ...createMockDeps(),
      redis: { get: vi.fn().mockRejectedValue(new Error('Redis down')) } as unknown as Redis,
    });
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.status).toBe(503);
    expect(logger.error).toBeDefined();
  });

  it('answers 503 instead of crashing when a count dep rejects', async () => {
    const deps = createMockDeps();
    deps.getActiveDuels = vi.fn().mockRejectedValue(new Error('redis gone'));
    server = new HealthServer({ ...deps, redis: redisWithResolved('7') });
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.status).toBe(503);
  });

  it('exposes only aggregates, never the readiness checks', async () => {
    server = new HealthServer({ ...createMockDeps(), redis: redisWithResolved('9') });
    await server.listen(0);

    const res = await makeRequest(server, '/statsz');
    expect(res.body.checks).toBeUndefined();
    expect(res.body.pauseReason).toBeUndefined();
    expect(Object.keys(res.body.stats as Record<string, unknown>).sort()).toEqual([
      'activeDuels',
      'avgResolutionMs',
      'escrowUsdc',
      'queued',
      'resolvedToday',
    ]);
  });
});
