/**
 * BDD Mock Redis — Pub/Sub hub (module-level, shared between instances).
 *
 * Simulates ioredis-mock in-process pub/sub cross-instance behavior.
 */

type EmitFn = (event: string, ...args: unknown[]) => boolean;

interface ChannelSub {
  instanceId: number;
  handler: (channel: string, message: string) => void;
}

const channelSubs = new Map<string, ChannelSub[]>();

export function createPubSubHub(): {
  subscribe(instanceId: number, channels: string[], emitFn: EmitFn): number;
  unsubscribe(instanceId: number, channel?: string): number;
  publish(channel: string, message: string): number;
  flushSubscribers(instanceId: number): void;
} {
  return {
    subscribe(instanceId, channels, emitFn) {
      for (const channel of channels) {
        if (!channelSubs.has(channel)) {
          channelSubs.set(channel, []);
        }
        const subs = channelSubs.get(channel)!;
        if (subs.some((s) => s.instanceId === instanceId)) continue;
        subs.push({
          instanceId,
          handler: (ch, msg) => {
            emitFn('message', ch, msg);
          },
        });
      }
      return channels.length;
    },

    unsubscribe(instanceId, channel) {
      if (channel) {
        const subs = channelSubs.get(channel);
        if (subs) {
          const before = subs.length;
          const filtered = subs.filter((s) => s.instanceId !== instanceId);
          channelSubs.set(channel, filtered);
          return before - filtered.length;
        }
      } else {
        let removed = 0;
        for (const [ch, subs] of channelSubs) {
          const filtered = subs.filter((s) => s.instanceId !== instanceId);
          removed += subs.length - filtered.length;
          if (filtered.length === 0) {
            channelSubs.delete(ch);
          } else {
            channelSubs.set(ch, filtered);
          }
        }
        return removed;
      }
      return 0;
    },

    publish(channel, message) {
      const subs = channelSubs.get(channel);
      if (!subs || subs.length === 0) return 0;
      for (const sub of subs) {
        sub.handler(channel, message);
      }
      return subs.length;
    },

    flushSubscribers(instanceId) {
      for (const [ch, subs] of channelSubs) {
        const filtered = subs.filter((s) => s.instanceId !== instanceId);
        if (filtered.length === 0) {
          channelSubs.delete(ch);
        } else {
          channelSubs.set(ch, filtered);
        }
      }
    },
  };
}
