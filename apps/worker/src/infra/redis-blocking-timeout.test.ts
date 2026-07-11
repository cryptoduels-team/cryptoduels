/**
 * Redis client — blockingTimeout config option.
 *
 * Tests verify that the Redis client includes `blockingTimeout: 30_000`
 * in its constructor options to prevent XREAD/xautoclaim from hanging
 * indefinitely. Uses the same spy-on-constructor pattern as redis.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeRedis = {
  url: string;
  options: Record<string, unknown>;
  handlers: Record<string, (arg?: unknown) => void>;
  pingResult: 'PONG' | 'OTHER' | 'throw';
  quit: ReturnType<typeof vi.fn>;
  on: (event: string, handler: (arg?: unknown) => void) => unknown;
  ping: () => Promise<string>;
};

const { instances, loggerMock } = vi.hoisted(() => {
  const list: FakeRedis[] = [];
  return {
    instances: list,
    loggerMock: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
  };
});

// Capture the real ioredis module for type reference only.
// We mock the constructor to capture options.
vi.mock('ioredis', () => {
  return {
    // biome-ignore lint/suspicious/noExplicitAny: test mock
    Redis: vi.fn().mockImplementation(function (
      this: FakeRedis,
      url: string,
      options: any,
    ) {
      const inst: FakeRedis = Object.create(null) as FakeRedis;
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
      return inst as unknown as {
        on: (event: string, handler: (arg?: unknown) => void) => void;
        ping: () => Promise<string>;
        quit: () => Promise<string>;
      };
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

async function fresh(): Promise<typeof import('./redis.js')> {
  return import('./redis.js');
}

const config = { url: 'redis://localhost:6379' };

describe('Redis client — blockingTimeout config', () => {
  it('BD.1 — getRedisClient includes blockingTimeout: 30_000', async () => {
    const { getRedisClient } = await fresh();
    getRedisClient(config);

    expect(instances).toHaveLength(1);
    // Desired: blockingTimeout prevents XREAD/XAUTOCLAIM from hanging
    // indefinitely when the Redis server becomes unresponsive.
    // Item 9: Redis client config includes blockingTimeout: 30_000.
    expect(instances[0]!.options.blockingTimeout).toBe(30_000);
  });

  it('BD.2 — getRedisSubscriber also includes blockingTimeout: 30_000', async () => {
    const { getRedisSubscriber } = await fresh();
    getRedisSubscriber(config);

    expect(instances).toHaveLength(1);
    // Subscriber also uses blocking ops (XREAD in subscribe mode),
    // so it also needs blockingTimeout.
    expect(instances[0]!.options.blockingTimeout).toBe(30_000);
  });

  it('BD.3 — both client and subscriber created, both have blockingTimeout', async () => {
    const { getRedisClient, getRedisSubscriber } = await fresh();
    getRedisClient(config);
    getRedisSubscriber(config);

    expect(instances).toHaveLength(2);
    expect(instances[0]?.options.blockingTimeout).toBe(30_000);
    expect(instances[1]?.options.blockingTimeout).toBe(30_000);
  });
});
