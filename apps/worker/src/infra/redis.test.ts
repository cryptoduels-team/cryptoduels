/** redis.ts — singleton Redis client + subscriber factories + health check +
 *  graceful disconnect. ioredis se mockea con una FakeRedis class que captura
 *  el constructor (url + options) y expone `on`, `ping`, `quit` controlables
 *  desde tests. vi.resetModules() + dynamic import por test para resetear el
 *  closure module-level (`client`, `subscriber`). */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { instances, loggerMock } = vi.hoisted(() => {
  const list: FakeRedis[] = [];

  // biome-ignore lint/suspicious/noExplicitAny: FakeRedis ctor accepts ioredis options
  class FakeRedis {
    readonly url: string;
    // biome-ignore lint/suspicious/noExplicitAny: ioredis options shape
    readonly options: any;
    handlers: Record<string, (arg?: unknown) => void> = {};
    pingResult: 'PONG' | 'OTHER' | 'throw' = 'PONG';
    // biome-ignore lint/suspicious/noExplicitAny: quit is variadic
    quit = vi.fn(() => Promise.resolve('OK' as any));

    // biome-ignore lint/suspicious/noExplicitAny: ioredis options shape
    constructor(url: string, options: any) {
      this.url = url;
      this.options = options;
      list.push(this);
    }

    on(event: string, handler: (arg?: unknown) => void): this {
      this.handlers[event] = handler;
      return this;
    }

    ping(): Promise<string> {
      if (this.pingResult === 'throw') {
        return Promise.reject(new Error('redis_down'));
      }
      return Promise.resolve(this.pingResult);
    }
  }

  return {
    instances: list as FakeRedis[],
    loggerMock: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
  };
});

type FakeRedis = {
  url: string;
  // biome-ignore lint/suspicious/noExplicitAny: test capture
  options: any;
  handlers: Record<string, (arg?: unknown) => void>;
  pingResult: 'PONG' | 'OTHER' | 'throw';
  quit: ReturnType<typeof vi.fn>;
  on: (event: string, handler: (arg?: unknown) => void) => unknown;
  ping: () => Promise<string>;
};

vi.mock('ioredis', () => {
  return {
    Redis: vi.fn().mockImplementation(function (
      // biome-ignore lint/suspicious/noExplicitAny: ioredis ctor
      this: FakeRedis,
      url: string,
      // biome-ignore lint/suspicious/noExplicitAny: options shape
      options: any,
    ) {
      const FakeRedisCtor = instances.constructor as new (
        u: string,
        o: unknown,
      ) => FakeRedis;
      // Use the FakeRedis class via the shared hoisted instances array
      const inst = Object.create(null) as FakeRedis;
      inst.url = url;
      inst.options = options;
      inst.handlers = {};
      inst.pingResult = 'PONG';
      inst.quit = vi.fn(() => Promise.resolve('OK'));
      inst.on = function (event: string, handler: (arg?: unknown) => void) {
        inst.handlers[event] = handler;
        return inst;
      };
      inst.ping = function () {
        if (inst.pingResult === 'throw') {
          return Promise.reject(new Error('redis_down'));
        }
        return Promise.resolve(inst.pingResult);
      };
      instances.push(inst);
      // biome-ignore lint/suspicious/noExplicitAny: ctor return type
      return inst as any;
    }),
  };
});

vi.mock('../logger.js', () => ({ logger: loggerMock }));

beforeEach(() => {
  vi.resetModules();
  instances.length = 0;
  loggerMock.info.mockReset();
  loggerMock.warn.mockReset();
  loggerMock.error.mockReset();
  loggerMock.debug.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

async function fresh() {
  return await import('./redis.js');
}

const config = { url: 'redis://localhost:6379' };

describe('redis — getRedisClient singleton', () => {
  it('R.1 — first call creates Redis with lazyConnect+autoPipelining and registers handlers', async () => {
    const { getRedisClient } = await fresh();
    const client = getRedisClient(config);
    expect(instances).toHaveLength(1);
    expect(instances[0]?.url).toBe(config.url);
    expect(instances[0]?.options.lazyConnect).toBe(true);
    expect(instances[0]?.options.enableAutoPipelining).toBe(true);
    expect(instances[0]?.options.maxRetriesPerRequest).toBe(3);
    // Handlers registered
    expect(typeof instances[0]?.handlers.error).toBe('function');
    expect(typeof instances[0]?.handlers.connect).toBe('function');
    expect(typeof instances[0]?.handlers.close).toBe('function');
    expect(client).toBeTruthy();
  });

  it('R.1b — client uses family: 0 (dual-stack) — required for Railway IPv6-only network', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    // family: 0 is mandatory on Railway. ioredis defaults to family: 4 which
    // silently fails to connect on Railway's IPv6-only internal network.
    // family: 0 lets the DNS resolver choose AAAA/A records (prefers IPv6,
    // falls back to IPv4). Skill: railway-general-knowledge (Q2 2026 refresh).
    expect(instances[0]?.options.family).toBe(0);
  });

  it('R.2 — second call returns the SAME singleton (no second Redis instance)', async () => {
    const { getRedisClient } = await fresh();
    const a = getRedisClient(config);
    const b = getRedisClient(config);
    expect(a).toBe(b);
    expect(instances).toHaveLength(1);
  });

  it('R.3 — maxRetriesPerRequest override propagates to options', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient({ ...config, maxRetriesPerRequest: 7 });
    expect(instances[0]?.options.maxRetriesPerRequest).toBe(7);
  });
});

describe('redis — getRedisSubscriber singleton', () => {
  it('R.4 — subscriber created separately with autoPipelining=false', async () => {
    const { getRedisClient, getRedisSubscriber } = await fresh();
    getRedisClient(config);
    const sub = getRedisSubscriber(config);
    expect(instances).toHaveLength(2);
    expect(instances[1]?.options.enableAutoPipelining).toBe(false);
    expect(sub).toBe(instances[1]);
  });

  it('R.4b — subscriber also uses family: 0 (dual-stack) for Railway IPv6 compat', async () => {
    const { getRedisSubscriber } = await fresh();
    getRedisSubscriber(config);
    expect(instances[0]?.options.family).toBe(0);
  });

  it('R.5 — second getRedisSubscriber call returns same singleton', async () => {
    const { getRedisSubscriber } = await fresh();
    const a = getRedisSubscriber(config);
    const b = getRedisSubscriber(config);
    expect(a).toBe(b);
  });
});

describe('redis — retryStrategy branches', () => {
  it('R.6 — times in [1, 10] returns delay (times * 200) + logs warn', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    const strategy = instances[0]?.options.retryStrategy as (n: number) => number | null;
    expect(strategy(1)).toBe(200);
    expect(strategy(10)).toBe(2_000); // upper boundary before null
    expect(loggerMock.warn).toHaveBeenCalledWith(
      'redis:reconnecting',
      expect.objectContaining({ attempt: 1, delayMs: 200 }),
    );
  });

  it('R.7 — times > 10 returns null + logs error connection_exhausted', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    const strategy = instances[0]?.options.retryStrategy as (n: number) => number | null;
    expect(strategy(11)).toBeNull();
    expect(loggerMock.error).toHaveBeenCalledWith(
      'redis:connection_exhausted',
      expect.objectContaining({ attempts: 11 }),
    );
  });

  it('R.8 — reconnectOnError true if message contains READONLY, false otherwise', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    const reconnect = instances[0]?.options.reconnectOnError as (e: Error) => boolean;
    expect(reconnect(new Error('READONLY You cant write'))).toBe(true);
    expect(reconnect(new Error('ECONNRESET'))).toBe(false);
  });

  it('R.9 — subscriber retryStrategy also caps and gives up after 10', async () => {
    const { getRedisSubscriber } = await fresh();
    getRedisSubscriber(config);
    const strategy = instances[0]?.options.retryStrategy as (n: number) => number | null;
    expect(strategy(5)).toBe(1000);
    expect(strategy(11)).toBeNull();
  });
});

describe('redis — client event handlers', () => {
  it('R.10 — error handler logs structured', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    instances[0]?.handlers.error?.(new Error('boom'));
    expect(loggerMock.error).toHaveBeenCalledWith(
      'redis:error',
      expect.objectContaining({ message: 'boom' }),
    );
  });

  it('R.11 — connect handler logs redis:connected', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    instances[0]?.handlers.connect?.();
    expect(loggerMock.info).toHaveBeenCalledWith('redis:connected', {});
  });

  it('R.12 — close handler logs redis:disconnected', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);
    instances[0]?.handlers.close?.();
    expect(loggerMock.warn).toHaveBeenCalledWith('redis:disconnected', {});
  });

  it('R.13 — subscriber error handler logs redis:subscriber:error', async () => {
    const { getRedisSubscriber } = await fresh();
    getRedisSubscriber(config);
    instances[0]?.handlers.error?.(new Error('sub-fail'));
    expect(loggerMock.error).toHaveBeenCalledWith(
      'redis:subscriber:error',
      expect.objectContaining({ message: 'sub-fail' }),
    );
  });
});

describe('redis — redisHealthCheck', () => {
  it('R.14 — no client initialized → false', async () => {
    const { redisHealthCheck } = await fresh();
    expect(await redisHealthCheck()).toBe(false);
  });

  it('R.15 — PING returns "PONG" → true', async () => {
    const mod = await fresh();
    mod.getRedisClient(config);
    expect(await mod.redisHealthCheck()).toBe(true);
  });

  it('R.16 — PING throws → warn + false', async () => {
    const mod = await fresh();
    mod.getRedisClient(config);
    // biome-ignore lint/style/noNonNullAssertion: instance just created
    instances[0]!.pingResult = 'throw';
    expect(await mod.redisHealthCheck()).toBe(false);
    expect(loggerMock.warn).toHaveBeenCalledWith(
      'redis:health_check_failed',
      expect.objectContaining({ error: 'redis_down' }),
    );
  });
});

describe('redis — disconnectRedis', () => {
  it('R.17 — no clients → resolves no-op (still logs disconnected_gracefully)', async () => {
    const { disconnectRedis } = await fresh();
    await disconnectRedis();
    expect(loggerMock.info).toHaveBeenCalledWith('redis:disconnected_gracefully', {});
  });

  it('R.18 — both clients alive → quit called on each', async () => {
    const mod = await fresh();
    mod.getRedisClient(config);
    mod.getRedisSubscriber(config);
    await mod.disconnectRedis();
    expect(instances[0]?.quit).toHaveBeenCalled();
    expect(instances[1]?.quit).toHaveBeenCalled();
  });
});
