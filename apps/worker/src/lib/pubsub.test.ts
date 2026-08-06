import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RedisPubSub } from './pubsub.js';

describe('RedisPubSub', () => {
  let pubsub: RedisPubSub;
  let mockPub: { publish: ReturnType<typeof vi.fn>; quit: ReturnType<typeof vi.fn> };
  let mockSub: {
    subscribe: ReturnType<typeof vi.fn>;
    unsubscribe: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    quit: ReturnType<typeof vi.fn>;
    removeListener: ReturnType<typeof vi.fn>;
    setMaxListeners: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockPub = {
      publish: vi.fn().mockResolvedValue(1),
      quit: vi.fn().mockResolvedValue(undefined),
    };
    mockSub = {
      subscribe: vi.fn().mockResolvedValue(undefined),
      unsubscribe: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      quit: vi.fn().mockResolvedValue(undefined),
      removeListener: vi.fn(),
      setMaxListeners: vi.fn(),
      emit: vi.fn(),
    };
    pubsub = new RedisPubSub(mockPub as any, mockSub as any);
  });

  afterEach(() => {
    pubsub.destroy();
  });

  it('publish sends message to channel', async () => {
    await pubsub.publish('cache:invalidate', { key: 'user:123' });
    expect(mockPub.publish).toHaveBeenCalledWith(
      'cache:invalidate',
      JSON.stringify({ key: 'user:123' }),
    );
  });

  it('subscribe registers handler for channel', () => {
    const handler = vi.fn();
    pubsub.subscribe('cache:invalidate', handler);
    expect(mockSub.subscribe).toHaveBeenCalledWith('cache:invalidate');
  });

  it('onMessage dispatches to registered handlers', () => {
    const handler = vi.fn();
    pubsub.subscribe('cache:invalidate', handler);

    // Simulate incoming message
    const messageHandler = mockSub.on.mock.calls.find((call: any[]) => call[0] === 'message')?.[1];
    expect(messageHandler).toBeDefined();

    messageHandler('cache:invalidate', JSON.stringify({ key: 'user:123' }));
    expect(handler).toHaveBeenCalledWith({ key: 'user:123' });
  });

  it('ignores messages for unsubscribed channels', () => {
    const handler = vi.fn();
    pubsub.subscribe('cache:invalidate', handler);

    const messageHandler = mockSub.on.mock.calls.find((call: any[]) => call[0] === 'message')?.[1];

    messageHandler('other:channel', JSON.stringify({ key: 'test' }));
    expect(handler).not.toHaveBeenCalled();
  });

  it('handles malformed JSON gracefully', () => {
    const handler = vi.fn();
    pubsub.subscribe('cache:invalidate', handler);

    const messageHandler = mockSub.on.mock.calls.find((call: any[]) => call[0] === 'message')?.[1];

    // Should not throw
    messageHandler('cache:invalidate', 'not-json');
    expect(handler).not.toHaveBeenCalled();
  });

  it('destroy removes all listeners and quits clients', async () => {
    pubsub.subscribe('ch1', vi.fn());
    pubsub.subscribe('ch2', vi.fn());
    await pubsub.destroy();
    expect(mockSub.removeListener).toHaveBeenCalled();
    expect(mockSub.quit).toHaveBeenCalled();
    expect(mockPub.quit).toHaveBeenCalled();
  });
});
