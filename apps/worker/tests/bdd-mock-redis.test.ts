import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBDDMockRedis } from './bdd-mock-redis.js';

describe('BDDMockRedis — pub/sub module-level hub', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('publish', () => {
    it('returns 0 when no subscribers on the channel', async () => {
      const redis = createBDDMockRedis();

      expect(redis.publish).toBeDefined();
      expect(typeof redis.publish).toBe('function');

      const result = redis.publish('channel:x', 'hello');

      await expect(result).resolves.toBe(0);
    });
  });

  describe('cross-instance message delivery', () => {
    it('subscriber on instance B receives message published from instance A', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: Array<[string, string]> = [];
      redisB.on('message', (channel: string, message: string) => {
        received.push([channel, message]);
      });

      // Subscribe B before publishing from A
      await redisB.subscribe('channel:players');

      // Publish from A
      await redisA.publish('channel:players', JSON.stringify({ type: 'match:found' }));

      // B should have received the message via 'message' event
      expect(received).toHaveLength(1);
      expect(received[0][0]).toBe('channel:players');
      expect(received[0][1]).toBe(JSON.stringify({ type: 'match:found' }));
    });

    it('multiple subscribers on different instances all receive the publish', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();
      const redisC = createBDDMockRedis();

      const receivedB: string[] = [];
      const receivedC: string[] = [];

      redisB.on('message', (_channel: string, message: string) => {
        receivedB.push(message);
      });
      redisC.on('message', (_channel: string, message: string) => {
        receivedC.push(message);
      });

      await redisB.subscribe('broadcast');
      await redisC.subscribe('broadcast');

      await redisA.publish('broadcast', 'hello all');

      expect(receivedB).toHaveLength(1);
      expect(receivedB[0]).toBe('hello all');
      expect(receivedC).toHaveLength(1);
      expect(receivedC[0]).toBe('hello all');
    });

    it('publish does NOT cross channels', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: string[] = [];
      redisB.on('message', (_channel: string, message: string) => {
        received.push(message);
      });

      await redisB.subscribe('channel:alpha');
      await redisA.publish('channel:beta', 'wrong channel');

      expect(received).toHaveLength(0);
    });
  });

  describe('subscribe / unsubscribe', () => {
    it('subscribe method exists and is callable', () => {
      const redis = createBDDMockRedis();
      expect(redis.subscribe).toBeDefined();
      expect(typeof redis.subscribe).toBe('function');
    });

    it('unsubscribe method exists and is callable', () => {
      const redis = createBDDMockRedis();
      expect(redis.unsubscribe).toBeDefined();
      expect(typeof redis.unsubscribe).toBe('function');
    });

    it('unsubscribed instance no longer receives publishes', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: string[] = [];
      redisB.on('message', (_channel: string, message: string) => {
        received.push(message);
      });

      await redisB.subscribe('ch');
      await redisB.unsubscribe('ch');

      await redisA.publish('ch', 'should not arrive');

      expect(received).toHaveLength(0);
    });

    it('double subscribe is idempotent — one handler per instance per channel', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: string[] = [];
      redisB.on('message', (_channel: string, message: string) => {
        received.push(message);
      });

      await redisB.subscribe('ch');
      await redisB.subscribe('ch');

      await redisA.publish('ch', 'once only');

      expect(received).toHaveLength(1);
      expect(received[0]).toBe('once only');
    });

    it('unsubscribe without channel argument unsubscribes from all channels', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: string[] = [];
      redisB.on('message', (_channel: string, message: string) => {
        received.push(message);
      });

      await redisB.subscribe('ch1');
      await redisB.subscribe('ch2');
      await redisB.unsubscribe(); // all

      await redisA.publish('ch1', 'msg1');
      await redisA.publish('ch2', 'msg2');

      expect(received).toHaveLength(0);
    });
  });

  describe('flushall clears subscribers', () => {
    it('after flushall, previously subscribed instance no longer receives', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      const received: string[] = [];
      redisB.on('message', (_channel: string, message: string) => {
        received.push(message);
      });

      await redisB.subscribe('channel:flush-test');
      await redisA.publish('channel:flush-test', 'before flush');
      expect(received).toHaveLength(1);

      await redisB.flushall();

      // After flushall, the hub's subscribers should be cleared.
      await redisA.publish('channel:flush-test', 'after flush');

      // The second message should NOT arrive (subscribers were flushed)
      expect(received).toHaveLength(1);
    });
  });

  describe('message handler argument order', () => {
    it('on("message", cb) receives (channel, message) in correct order', async () => {
      const redisA = createBDDMockRedis();
      const redisB = createBDDMockRedis();

      let capturedChannel = '';
      let capturedMessage = '';

      redisB.on('message', (channel: string, message: string) => {
        capturedChannel = channel;
        capturedMessage = message;
      });

      await redisB.subscribe('my:channel');
      await redisA.publish('my:channel', 'payload-body');

      expect(capturedChannel).toBe('my:channel');
      expect(capturedMessage).toBe('payload-body');
    });
  });
});
