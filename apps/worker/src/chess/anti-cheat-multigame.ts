import type { Redis } from 'ioredis';

export interface AntiCheatScore {
  total: number;
  suspectCount: number;
  normalCount: number;
}

interface ScoreEntry {
  total: number;
  suspectCount: number;
  normalCount: number;
  lastDecay: number;
}

const FLAG_THRESHOLD = 10;
const RESTRICT_THRESHOLD = 20;
const DECAY_RATE = 0.95;
const SCORE_TTL_SECONDS = 2592000; // 30 days

/** Contract for anti-cheat score storage. */
interface AntiCheatStoreContract {
  update(wallet: `0x${string}`, delta: number): Promise<void>;
  get(wallet: `0x${string}`): Promise<AntiCheatScore>;
  checkThreshold(
    wallet: `0x${string}`,
  ): Promise<{ flagged: boolean; restricted: boolean; banned: boolean }>;
}

/** AntiCheatStore backed by Redis (hash per wallet). */
export class AntiCheatStore implements AntiCheatStoreContract {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  private key(addr: string): string {
    return `cryptoduels:anticheat:stats:${addr.toLowerCase()}`;
  }

  async update(wallet: `0x${string}`, delta: number): Promise<void> {
    const addr = wallet.toLowerCase();
    try {
      await this.redis.hincrby(this.key(addr), 'total', delta);
      if (delta > 0) {
        await this.redis.hincrby(this.key(addr), 'suspectCount', 1);
      } else {
        await this.redis.hincrby(this.key(addr), 'normalCount', 1);
      }
      const exists = await this.redis.hexists(this.key(addr), 'lastDecay');
      if (!exists) {
        await this.redis.hset(this.key(addr), 'lastDecay', String(Date.now()));
      }
      await this.redis.expire(this.key(addr), SCORE_TTL_SECONDS);
    } catch {
      // D1.4: degrade gracefully — frozen scores
    }
  }

  async get(wallet: `0x${string}`): Promise<AntiCheatScore> {
    const addr = wallet.toLowerCase();
    try {
      const fields = await this.redis.hgetall(this.key(addr));
      if (!fields || Object.keys(fields).length === 0) {
        return { total: 0, suspectCount: 0, normalCount: 0 };
      }
      const entry: ScoreEntry = {
        total: Number(fields.total) || 0,
        suspectCount: Number(fields.suspectCount) || 0,
        normalCount: Number(fields.normalCount) || 0,
        lastDecay: Number(fields.lastDecay) || 0,
      };
      const preTotal = entry.total;
      applyDecay(entry);
      if (entry.total !== preTotal) {
        // Persist decay atomically: hincrby delta cannot lose concurrent
        // hincrby updates from other workers (an absolute hset would).
        const delta = Math.round(entry.total) - Math.round(preTotal);
        await this.redis.hincrby(this.key(addr), 'total', delta);
        await this.redis.hset(this.key(addr), 'lastDecay', String(entry.lastDecay));
      }
      return {
        total: entry.total,
        suspectCount: entry.suspectCount,
        normalCount: entry.normalCount,
      };
    } catch {
      return { total: 0, suspectCount: 0, normalCount: 0 };
    }
  }

  async checkThreshold(
    wallet: `0x${string}`,
  ): Promise<{ flagged: boolean; restricted: boolean; banned: boolean }> {
    const score = await this.get(wallet);
    return {
      flagged: score.total > FLAG_THRESHOLD,
      restricted: score.total > RESTRICT_THRESHOLD,
      banned: false,
    };
  }
}

/** In-memory store for tests / bootstrap fallback. */
export class InMemoryAntiCheatStore implements AntiCheatStoreContract {
  private readonly store: Record<string, ScoreEntry> = {};

  async update(wallet: `0x${string}`, delta: number): Promise<void> {
    const addr = wallet.toLowerCase();
    const entry = this.store[addr] ?? {
      total: 0,
      suspectCount: 0,
      normalCount: 0,
      lastDecay: Date.now(),
    };
    entry.total += delta;
    if (delta > 0) entry.suspectCount++;
    else entry.normalCount++;
    entry.lastDecay = Date.now();
    this.store[addr] = entry;
  }

  async get(wallet: `0x${string}`): Promise<AntiCheatScore> {
    const entry = this.store[wallet.toLowerCase()];
    if (!entry) return { total: 0, suspectCount: 0, normalCount: 0 };
    applyDecay(entry);
    return { total: entry.total, suspectCount: entry.suspectCount, normalCount: entry.normalCount };
  }

  async checkThreshold(
    wallet: `0x${string}`,
  ): Promise<{ flagged: boolean; restricted: boolean; banned: boolean }> {
    const score = await this.get(wallet);
    return {
      flagged: score.total > FLAG_THRESHOLD,
      restricted: score.total > RESTRICT_THRESHOLD,
      banned: false,
    };
  }
}

function applyDecay(entry: ScoreEntry): void {
  const daysSinceDecay = (Date.now() - entry.lastDecay) / 86400000;
  if (daysSinceDecay >= 1) {
    const decayed = DECAY_RATE ** Math.floor(daysSinceDecay);
    entry.total *= decayed;
    entry.lastDecay = Date.now();
  }
}

// ── Delegate functions (backward compat) ─────────────────────────────

const _defaultStore = new InMemoryAntiCheatStore();
let _store: AntiCheatStoreContract | undefined;

export function getAntiCheatStore(): AntiCheatStoreContract {
  return _store ?? _defaultStore;
}

export function setAntiCheatStore(store: AntiCheatStoreContract): void {
  _store = store;
}

export async function updateAntiCheatScore(wallet: `0x${string}`, delta: number): Promise<void> {
  await getAntiCheatStore().update(wallet, delta);
}

export async function getAntiCheatScore(wallet: `0x${string}`): Promise<AntiCheatScore> {
  return getAntiCheatStore().get(wallet);
}

export async function checkAntiCheatThreshold(
  wallet: `0x${string}`,
): Promise<{ flagged: boolean; restricted: boolean; banned: boolean }> {
  return getAntiCheatStore().checkThreshold(wallet);
}
