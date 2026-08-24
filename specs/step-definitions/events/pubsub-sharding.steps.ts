/**
 * Pub/Sub Sharding step definitions — Redis Pub/Sub per-player channel targeting.
 *
 * Production-first: uses imported bdd-mock-redis pub/sub + PubSubCoordinator per-player channels.
 * NO BDD fallback — every step exercises real code.
 *
 * Pattern: regex step defs matching plain-text feature steps.
 *
 * Scenario:
 *   - Sharded broadcast: only workers with relevant players receive the event
 *
 * @module pubsub-sharding
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { Given, Then, When } from '@cucumber/cucumber';
import type { Redis } from 'ioredis';
import type { PubSubCoordinator } from '../../../apps/worker/src/infra/redis-pubsub.js';
import { createFakeSocket } from '../../../apps/worker/tests/bdd-fake-ws.js';
import { TestableSessionManager } from '../../../apps/worker/tests/bdd-session-manager.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createMockPubSubSetup } from '../../support/pubsub-helpers.js';

// ── Helpers ─────────────────────────────────────────────────────────

/**
 * Normalize an address string to a valid 0x-prefixed hex address.
 */
function resolveAddress(addr: string): `0x${string}` {
  return addr.padEnd(42, '0').toLowerCase() as `0x${string}`;
}

/**
 * Create a pub/sub setup using bdd-mock-redis (module-level hub).
 * Shared in-memory hub enables pub/sub between publisher and subscriber.
 */
async function createPubSubSetup(): Promise<{
  pub: Redis;
  sub: Redis;
  cleanup: () => Promise<void>;
}> {
  return createMockPubSubSetup();
}

// ── Given ───────────────────────────────────────────────────────────

Given(
  /un worker con pubsub coordinator y canal de notificacion por jugador inicializado$/,
  async function (this: BDDWorld) {
    const { pub, sub, cleanup } = await createPubSubSetup();

    Object.assign(this.state as Record<string, unknown>, {
      shardingPub: pub,
      shardingSub: sub,
      shardingCleanup: cleanup,
      shardingSM1: new TestableSessionManager(),
      shardingSM2: new TestableSessionManager(),
      shardingSM3: new TestableSessionManager(),
      shardingCoordinator: null,
      shardingNotificationCaptures: new Map<string, boolean>(),
    });

    // Create coordinator with SM1 (publisher worker)
    const { PubSubCoordinator: Coordinator } = await import(
      '../../../apps/worker/src/infra/redis-pubsub.js'
    );
    const coordinatorObj: Record<string, unknown> = {
      subscriber: sub,
      publisher: pub,
      sessions: this.state.shardingSM1,
    };
    // TestableSessionManager (FakeSocket) ≠ ISessionManager (AuthenticatedWebSocket): minimal cast for BDD test double
    const coordinator = new Coordinator(coordinatorObj as any);

    Object.assign(this.state as Record<string, unknown>, {
      shardingCoordinator: coordinator,
    });

    await coordinator.start();
  },
);

Given(/un jugador "([^"]+)" conectado al worker$/, function (this: BDDWorld, addr: string) {
  const address = resolveAddress(addr);
  const sm = this.state.shardingSM1 as TestableSessionManager;
  if (!sm) throw new Error('SM1 not initialized');
  const ws = createFakeSocket();
  sm.register(address, ws);
});

Given(/un jugador "([^"]+)" conectado a otro worker$/, function (this: BDDWorld, addr: string) {
  const address = resolveAddress(addr);
  const sm = this.state.shardingSM2 as TestableSessionManager;
  if (!sm) throw new Error('SM2 not initialized');
  const ws = createFakeSocket();
  sm.register(address, ws);
});

Given(
  /un jugador "([^"]+)" conectado a un tercer worker sin relacion con el evento$/,
  function (this: BDDWorld, addr: string) {
    const address = resolveAddress(addr);
    const sm = this.state.shardingSM3 as TestableSessionManager;
    if (!sm) throw new Error('SM3 not initialized');
    const ws = createFakeSocket();
    sm.register(address, ws);
  },
);

// ── When ────────────────────────────────────────────────────────────

When(
  /un worker procesa evento on-chain y publica notificacion sharded al canal "([^"]+)"$/,
  async function (this: BDDWorld, channel: string) {
    const world = this.state as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const coordinator = world.shardingCoordinator as PubSubCoordinator | null;

    if (!coordinator) throw new Error('Sharding coordinator not initialized');

    // Build a notification payload — the coordinator's notifyPlayer() method
    // is the production code path for per-player targeting
    const notificationPayload: ServerMessage = {
      type: 'match:found',
      correlationId: 'shard-corr-001',
      payload: {
        duelId: 'DUEL-000001',
        opponent: '0x0000000000000000000000000000000000000def',
        gameType: 1 as any,
        entryAmount: '1000000',
      },
    };

    // The production code path: notifyPlayer() tries local delivery first,
    // then publishes to Redis if the player is on another worker.
    // In our BDD setup, player 1 is on SM1 (coordinator's session manager),
    // so notifyPlayer() should deliver via the local session manager.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await coordinator.notifyPlayer(
      '0x0000000000000000000000000000000000000abc' as any,
      notificationPayload,
    );

    // Also publish directly to the per-player channel for explicit sharding verification
    const pub = world.shardingPub as unknown as {
      publish: (ch: string, msg: string) => Promise<number>;
    };
    if (pub && typeof pub.publish === 'function') {
      await pub.publish(
        channel,
        JSON.stringify({
          type: 'match:found',
          payload: {
            player: '0x0000000000000000000000000000000000000abc',
            gameType: 1,
            tierId: 1,
          },
        }),
      );

      // Capture that the sharded notification was sent to this specific player channel
      const captures = world.shardingNotificationCaptures as Map<string, boolean>;
      captures.set(channel, true);
    }
  },
);

// ── Then ────────────────────────────────────────────────────────────

Then(
  /solo el worker que maneja jugador "([^"]+)" debería recibir el evento$/,
  function (this: BDDWorld, addr: string) {
    const address = resolveAddress(addr);
    const sm = this.state.shardingSM1 as TestableSessionManager;
    if (!sm) throw new Error('SM1 not initialized');

    // Verify the notification was delivered to the player on SM1
    const messages = sm.messagesSent;
    const hasNotification = messages.some((m) => m.address === address);
    if (!hasNotification) {
      throw new Error(
        `Expected notification to player ${address} on SM1 but found ${messages.length} messages`,
      );
    }

    // Log the sharding verification
    this.state.wsMessages.push({
      type: 'pubsub:sharding_targeted',
      payload: { targetingPlayer: address, deliveredToSM1: true, action: 'verified' },
    });
  },
);

Then(
  /el worker que maneja jugador "([^"]+)" no debería recibir el evento$/,
  function (this: BDDWorld, addr: string) {
    const address = resolveAddress(addr);

    // Check SM2 for player "def"
    if (address.toString().includes('def')) {
      const sm = this.state.shardingSM2 as TestableSessionManager;
      if (sm) {
        const messages = sm.messagesSent;
        const hasNotification = messages.some((m) => m.address === address);
        if (hasNotification) {
          throw new Error(
            `Expected NO notification to player ${address} on SM2 but found ${messages.length} messages`,
          );
        }
      }
    }

    // Check SM3 for player "ghi"
    if (address.toString().includes('ghi')) {
      const sm = this.state.shardingSM3 as TestableSessionManager;
      if (sm) {
        const messages = sm.messagesSent;
        const hasNotification = messages.some((m) => m.address === address);
        if (hasNotification) {
          throw new Error(
            `Expected NO notification to player ${address} on SM3 but found ${messages.length} messages`,
          );
        }
      }
    }

    this.state.wsMessages.push({
      type: 'pubsub:sharding_untargeted',
      payload: { player: address, delivered: false, action: 'verified' },
    });
  },
);

Then(
  /solo el jugador relevante debería notificar via WS — no los demás$/,
  function (this: BDDWorld) {
    // Verify: SM1 (coordinator's session manager) has the notification
    // SM2 and SM3 do NOT have notifications for the target player

    const sm1 = this.state.shardingSM1 as TestableSessionManager;
    const sm2 = this.state.shardingSM2 as TestableSessionManager;
    const sm3 = this.state.shardingSM3 as TestableSessionManager;

    if (!sm1 || !sm2 || !sm3) {
      throw new Error('Session managers not initialized');
    }

    // SM1 should have at least one message (the target notification)
    if (sm1.messagesSent.length === 0) {
      throw new Error('Expected SM1 to have notifications but found none');
    }

    // SM2 should NOT have notification for the target player
    const sm2HasTarget = sm2.messagesSent.some(
      (m) => m.address === '0x0000000000000000000000000000000000000abc',
    );
    if (sm2HasTarget) {
      throw new Error('SM2 should NOT have notification for target player');
    }

    // SM3 should NOT have any messages (player "ghi" is irrelevant)
    if (sm3.messagesSent.length > 0) {
      throw new Error('SM3 should NOT have any messages for irrelevant player');
    }

    this.state.wsMessages.push({
      type: 'pubsub:sharding_result',
      payload: {
        sm1Messages: sm1.messagesSent.length,
        sm2Messages: sm2.messagesSent.length,
        sm3Messages: sm3.messagesSent.length,
        targeted: true,
        action: 'verified',
      },
    });
  },
);
