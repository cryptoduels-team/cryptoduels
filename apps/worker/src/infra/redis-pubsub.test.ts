import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { ISessionManager } from './interfaces.js';
import { PubSubCoordinator, type PubSubCoordinatorDeps } from './redis-pubsub.js';

// --- Mock logger to silence output ---
vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// --- In-memory mock Redis ---

type MessageHandler = (channel: string, message: string) => void;

function createMockRedis() {
  const subscriptions = new Set<string>();
  const handlers: MessageHandler[] = [];

  return {
    subscribe: vi.fn(async (channel: string) => {
      subscriptions.add(channel);
    }),
    unsubscribe: vi.fn(async (channel?: string) => {
      if (channel) {
        subscriptions.delete(channel);
      } else {
        subscriptions.clear();
      }
    }),
    publish: vi.fn(async (_channel: string, _message: string) => 1),
    on: vi.fn((event: string, handler: MessageHandler) => {
      if (event === 'message') {
        handlers.push(handler);
      }
    }),
    // Test helper: simulate an incoming message
    _simulateMessage(channel: string, message: string) {
      for (const h of handlers) {
        h(channel, message);
      }
    },
    _subscriptions: subscriptions,
  };
}

function createMockSessions(): ISessionManager {
  const notified: Array<{ address: `0x${string}`; payload: ServerMessage }> = [];
  return {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
    notifyPlayer: vi.fn((_addr: `0x${string}`, _payload: ServerMessage) => {
      notified.push({ address: _addr, payload: _payload });
      return false; // default: player not on this instance
    }),
    notifyPlayers: vi.fn(),
    get onlineCount() {
      return 0;
    },
    values: vi.fn(),
    entries: vi.fn(),
    closeAll: vi.fn(),
    _notified: notified,
  } as unknown as ISessionManager & { _notified: typeof notified };
}

// --- Tests ---

describe('PubSubCoordinator', () => {
  let subscriber: ReturnType<typeof createMockRedis>;
  let publisher: ReturnType<typeof createMockRedis>;
  let sessions: ReturnType<typeof createMockSessions>;
  let coordinator: PubSubCoordinator;

  beforeEach(() => {
    subscriber = createMockRedis();
    publisher = createMockRedis();
    sessions = createMockSessions();
    coordinator = new PubSubCoordinator({
      subscriber: subscriber as unknown as PubSubCoordinatorDeps['subscriber'],
      publisher: publisher as unknown as PubSubCoordinatorDeps['publisher'],
      sessions,
    });
  });

  afterEach(async () => {
    await coordinator.stop();
    vi.restoreAllMocks();
  });

  it('subscribes to broadcast channel on start and registers message handler', async () => {
    await coordinator.start();

    expect(subscriber.subscribe).toHaveBeenCalledWith('worker:broadcast');
    expect(subscriber.on).toHaveBeenCalledWith('message', expect.any(Function));
  });

  it('start is idempotent — calling twice does not double-subscribe', async () => {
    await coordinator.start();
    await coordinator.start();

    // subscribe called only once for the broadcast channel
    expect(subscriber.subscribe).toHaveBeenCalledTimes(1);
  });

  it('subscribePlayer subscribes to the player channel and unsubscribePlayer removes it', async () => {
    const addr = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
    await coordinator.start();

    await coordinator.subscribePlayer(addr);
    expect(subscriber.subscribe).toHaveBeenCalledWith(`worker:notify:${addr}`);

    await coordinator.unsubscribePlayer(addr);
    expect(subscriber.unsubscribe).toHaveBeenCalledWith(`worker:notify:${addr}`);
  });

  it('subscribePlayer is a no-op when coordinator is stopped', async () => {
    const addr = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
    // Not started → isRunning = false
    await coordinator.subscribePlayer(addr);
    // Only called 0 times because we never started
    expect(subscriber.subscribe).not.toHaveBeenCalled();
  });

  it('notifyPlayer delivers locally when session exists, skips Redis publish', async () => {
    const addr = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
    const payload: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'c1',
      payload: { tier: 1 },
    } as unknown as ServerMessage;

    // Session manager returns true = local delivery succeeded
    (sessions.notifyPlayer as ReturnType<typeof vi.fn>).mockReturnValueOnce(true);

    await coordinator.notifyPlayer(addr, payload);

    expect(sessions.notifyPlayer).toHaveBeenCalledWith(addr, payload);
    // Should NOT publish to Redis since local delivery succeeded
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('notifyPlayer publishes to Redis when local delivery fails (player on another instance)', async () => {
    const addr = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;
    const payload: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'c2',
      payload: { tier: 2 },
    } as unknown as ServerMessage;

    // Session manager returns false = not on this instance
    (sessions.notifyPlayer as ReturnType<typeof vi.fn>).mockReturnValueOnce(false);

    await coordinator.notifyPlayer(addr, payload);

    expect(publisher.publish).toHaveBeenCalledWith(
      `worker:notify:${addr}`,
      JSON.stringify(payload),
    );
  });

  it('incoming per-player message on subscriber triggers session delivery', async () => {
    const addr = '0xCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC' as `0x${string}`;
    const payload: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'c3',
      payload: { tier: 1 },
    } as unknown as ServerMessage;

    await coordinator.start();

    // Simulate a message arriving on the subscriber
    subscriber._simulateMessage(`worker:notify:${addr}`, JSON.stringify(payload));

    expect(sessions.notifyPlayer).toHaveBeenCalledWith(addr, payload);
  });

  it('broadcast publishes to the broadcast channel', async () => {
    const payload: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'c4',
      payload: { tier: 1 },
    } as unknown as ServerMessage;

    await coordinator.broadcast(payload);

    expect(publisher.publish).toHaveBeenCalledWith(
      'worker:broadcast',
      JSON.stringify(payload),
    );
  });

  it('stop unsubscribes from all channels and prevents further subscriptions', async () => {
    const addr = '0xDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD' as `0x${string}`;
    await coordinator.start();
    await coordinator.subscribePlayer(addr);

    await coordinator.stop();

    // unsubscribe() called with no args = unsubscribe all
    expect(subscriber.unsubscribe).toHaveBeenCalledWith();

    // After stop, subscribe attempts are no-ops
    await coordinator.subscribePlayer(addr);
    // subscribe was called twice before stop (broadcast + player), should not have been called again
    expect(subscriber.subscribe).toHaveBeenCalledTimes(2);
  });

  it('handles malformed JSON in per-player message without crashing', async () => {
    await coordinator.start();

    // Should not throw
    subscriber._simulateMessage('worker:notify:0xEEEE', 'not-json{{{');

    // Sessions should not have been called with invalid data
    // The error handler in the coordinator catches the parse error
    const { logger } = await import('../logger.js');
    expect(logger.error).toHaveBeenCalledWith(
      'pubsub:message_error',
      expect.objectContaining({ channel: 'worker:notify:0xEEEE' }),
    );
  });
});
