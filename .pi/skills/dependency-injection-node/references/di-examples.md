# DI Examples — CryptoDuels Worker

Full reference implementations for the dependency injection patterns in `SKILL.md`.

> **Legacy note (2026-10-12):** `types/deps.ts` no longer exists as a file. Interfaces have been distributed across `infra/interfaces.ts` (domain interfaces), `ws/types.ts` (handler deps), and co-located in service files. These examples preserve the conceptual patterns with the old import path for illustration. See `bootstrap.ts` for current composition root wiring.

---

## 1. `types/deps.ts` — All CryptoDuels Dependency Interfaces

```typescript
// apps/worker/src/types/deps.ts

// ── Redis ────────────────────────────────────────────────────────────────────
export interface IRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  set(key: string, value: string, expiryMode: string, time: number): Promise<unknown>;
  del(key: string | string[]): Promise<number>;
  setnx(key: string, value: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  smembers(key: string): Promise<string[]>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  quit(): Promise<"OK">;
}

// ── viem PublicClient ────────────────────────────────────────────────────────
export interface IPublicClient {
  readContract(args: {
    address: `0x${string}`;
    abi: unknown[];
    functionName: string;
    args?: unknown[];
  }): Promise<unknown>;
  getBlockNumber(): Promise<bigint>;
  waitForTransactionReceipt(args: { hash: `0x${string}` }): Promise<{
    status: "success" | "reverted";
    blockNumber: bigint;
    transactionHash: `0x${string}`;
  }>;
  watchContractEvent(args: {
    address: `0x${string}`;
    abi: unknown[];
    eventName: string;
    onLogs: (logs: unknown[]) => void;
  }): () => void;
}

// ── viem WalletClient ────────────────────────────────────────────────────────
export interface IWalletClient {
  writeContract(args: {
    address: `0x${string}`;
    abi: unknown[];
    functionName: string;
    args?: unknown[];
    account: `0x${string}`;
    maxFeePerGas?: bigint;
    maxPriorityFeePerGas?: bigint;
    gas?: bigint;
  }): Promise<`0x${string}`>;
  getAddresses(): Promise<`0x${string}`[]>;
}

// ── Event Bus ────────────────────────────────────────────────────────────────
export type EventListener = (...args: unknown[]) => void;

export interface IEventBus {
  emit(event: string, ...args: unknown[]): boolean;
  on(event: string, listener: EventListener): this;
  once(event: string, listener: EventListener): this;
  off(event: string, listener: EventListener): this;
}

// ── WebSocket Server ─────────────────────────────────────────────────────────
export interface IWsClient {
  send(data: string): void;
  close(): void;
  readonly readyState: number;
}

export interface IWsServer {
  on(event: "connection", listener: (ws: IWsClient, req: unknown) => void): this;
  on(event: "close", listener: () => void): this;
  clients: Set<IWsClient>;
  close(callback?: () => void): void;
}

// ── Logger ───────────────────────────────────────────────────────────────────
export interface ILogger {
  info(obj: object | string, msg?: string): void;
  warn(obj: object | string, msg?: string): void;
  error(obj: object | string, msg?: string): void;
  debug(obj: object | string, msg?: string): void;
  child(bindings: object): ILogger;
}
```

---

## 2. `composition-root.ts` — Full Wiring (`index.ts`)

```typescript
// apps/worker/src/index.ts

import Redis from "ioredis";
import { createPublicClient, createWalletClient, http, defineChain } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import EventEmitter from "eventemitter3";
import { WebSocketServer } from "ws";
import pino from "pino";

import { createMatchmaker } from "./services/matchmaker.js";
import { createOperatorSender } from "./services/operator-sender.js";
import { MatchmakingQueue } from "./services/matchmaking-queue.js";
import { createConnectionManager } from "./services/connection-manager.js";
import { createEventListener } from "./services/event-listener.js";

// ── Ronin chain definition ───────────────────────────────────────────────────
const ronin = defineChain({
  id: Number(process.env.CHAIN_ID ?? 2020),
  name: "Ronin",
  nativeCurrency: { name: "RON", symbol: "RON", decimals: 18 },
  rpcUrls: { default: { http: [process.env.RONIN_RPC_URL!] } },
});

// ── 1. Infrastructure — built once, passed everywhere ───────────────────────
const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  transport: process.env.NODE_ENV !== "production"
    ? { target: "pino-pretty" }
    : undefined,
});

const redis = new Redis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 100, 3000),
});

const publicClient = createPublicClient({
  chain: ronin,
  transport: http(process.env.RONIN_RPC_URL!),
});

const account = privateKeyToAccount(process.env.OPERATOR_PRIVATE_KEY as `0x${string}`);
const walletClient = createWalletClient({
  account,
  chain: ronin,
  transport: http(process.env.RONIN_RPC_URL!),
});

const eventBus = new EventEmitter();

const wss = new WebSocketServer({ port: Number(process.env.PORT ?? 3001) });

// ── 2. Services — each receives its deps via constructor / factory args ───────
const queue = new MatchmakingQueue(redis);

const matchmaker = createMatchmaker({
  redis,
  eventBus,
  logger: logger.child({ service: "matchmaker" }),
});

const operatorSender = createOperatorSender({
  walletClient,
  publicClient,
  logger: logger.child({ service: "operator-sender" }),
  vaultAddress: process.env.VAULT_ADDRESS as `0x${string}`,
  operatorAccount: account.address,
});

const connectionManager = createConnectionManager({
  wss,
  eventBus,
  logger: logger.child({ service: "connection-manager" }),
});

const eventListener = createEventListener({
  publicClient,
  eventBus,
  logger: logger.child({ service: "event-listener" }),
  vaultAddress: process.env.VAULT_ADDRESS as `0x${string}`,
});

// ── 3. Wire event bus ────────────────────────────────────────────────────────
eventBus.on("player:joined", (data: unknown) => matchmaker.handlePlayerJoined(data));
eventBus.on("duel:matched", (data: unknown) => operatorSender.handleDuelMatched(data));

// ── 4. Start ──────────────────────────────────────────────────────────────────
await eventListener.start();
connectionManager.start();
logger.info({ port: process.env.PORT ?? 3001 }, "worker started");

// ── 5. Graceful shutdown ──────────────────────────────────────────────────────
const shutdown = async (signal: string) => {
  logger.info({ signal }, "shutting down");
  wss.close();
  eventListener.stop();
  await redis.quit();
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
```

---

## 3. `services/matchmaker.ts` — Service with Injected Deps

```typescript
// apps/worker/src/services/matchmaker.ts

import type { IRedisClient, IEventBus, ILogger } from "../types/deps.js";

export interface MatchmakerDeps {
  redis: IRedisClient;
  eventBus: IEventBus;
  logger: ILogger;
}

export interface PlayerJoinedPayload {
  playerId: string;
  tier: number;
  gameType: string;
}

export interface DuelMatchedPayload {
  playerA: string;
  playerB: string;
  tier: number;
  gameType: string;
  entryAmount: bigint;
}

const QUEUE_KEY = (tier: number, gameType: string) => `queue:${gameType}:${tier}`;
const QUEUE_TTL_SECONDS = 120;

export function createMatchmaker(deps: MatchmakerDeps) {
  const { redis, eventBus, logger } = deps;

  async function handlePlayerJoined(payload: unknown): Promise<void> {
    const { playerId, tier, gameType } = payload as PlayerJoinedPayload;
    const key = QUEUE_KEY(tier, gameType);

    logger.debug({ playerId, tier, gameType }, "player joined queue");

    // Atomic: try to claim a waiting opponent
    const opponent = await redis.get(key);

    if (!opponent) {
      // No opponent — enqueue this player with TTL
      await redis.set(key, playerId, "EX", QUEUE_TTL_SECONDS);
      logger.info({ playerId, tier, gameType }, "player enqueued, waiting for opponent");
      return;
    }

    // Opponent found — remove from queue and emit match
    await redis.del(key);
    logger.info({ playerA: opponent, playerB: playerId, tier, gameType }, "duel matched");

    const event: DuelMatchedPayload = {
      playerA: opponent,
      playerB: playerId,
      tier,
      gameType,
      entryAmount: BigInt(tier) * 1_000_000n, // tier = USDC units (6 decimals)
    };

    eventBus.emit("duel:matched", event);
  }

  async function removeFromQueue(playerId: string, tier: number, gameType: string): Promise<void> {
    const key = QUEUE_KEY(tier, gameType);
    const waiting = await redis.get(key);
    if (waiting === playerId) {
      await redis.del(key);
      logger.info({ playerId, tier, gameType }, "player removed from queue");
    }
  }

  return { handlePlayerJoined, removeFromQueue };
}

export type Matchmaker = ReturnType<typeof createMatchmaker>;
```

---

## 4. `services/operator-sender.ts` — Service with Injected Deps

```typescript
// apps/worker/src/services/operator-sender.ts

import type { IWalletClient, IPublicClient, ILogger } from "../types/deps.js";
import { VAULT_ABI } from "../abi/vault.js";

export interface OperatorSenderDeps {
  walletClient: IWalletClient;
  publicClient: IPublicClient;
  logger: ILogger;
  vaultAddress: `0x${string}`;
  operatorAccount: `0x${string}`;
}

export interface DuelMatchedPayload {
  playerA: string;
  playerB: string;
  tier: number;
  gameType: string;
  entryAmount: bigint;
}

// Nonce managed externally (NonceStore), passed per-call to avoid races
export function createOperatorSender(deps: OperatorSenderDeps) {
  const { walletClient, publicClient, logger, vaultAddress, operatorAccount } = deps;

  async function handleDuelMatched(payload: unknown): Promise<void> {
    const { playerA, playerB, entryAmount, gameType } = payload as DuelMatchedPayload;

    logger.info({ playerA, playerB, entryAmount, gameType }, "sending createDuel tx");

    let txHash: `0x${string}`;
    try {
      txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: VAULT_ABI,
        functionName: "createDuel",
        args: [playerA, playerB, entryAmount, gameType],
        account: operatorAccount,
      });
    } catch (err) {
      logger.error({ err, playerA, playerB }, "createDuel tx failed");
      throw err;
    }

    logger.info({ txHash }, "createDuel tx submitted");

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

    if (receipt.status !== "success") {
      logger.error({ txHash, receipt }, "createDuel tx reverted");
      throw new Error(`createDuel reverted: ${txHash}`);
    }

    logger.info({ txHash, blockNumber: String(receipt.blockNumber) }, "createDuel confirmed");
  }

  return { handleDuelMatched };
}

export type OperatorSender = ReturnType<typeof createOperatorSender>;
```

---

## 5. `__tests__/matchmaker.test.ts` — Tests with Injected Mocks (No `jest.mock`)

```typescript
// apps/worker/src/__tests__/matchmaker.test.ts
import { describe, test, expect, beforeEach } from "vitest";
import { createMatchmaker } from "../services/matchmaker.js";
import type { IRedisClient, IEventBus, ILogger } from "../types/deps.js";

// ── Minimal fake implementations ─────────────────────────────────────────────

function makeRedis(initial: Record<string, string> = {}): IRedisClient {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get: async (key) => store.get(key) ?? null,
    set: async (key, value) => { store.set(key, value); return "OK"; },
    del: async (keys) => {
      const ks = Array.isArray(keys) ? keys : [keys];
      let count = 0;
      for (const k of ks) { if (store.delete(k)) count++; }
      return count;
    },
    setnx: async (key, value) => {
      if (store.has(key)) return 0;
      store.set(key, value);
      return 1;
    },
    expire: async () => 1,
    smembers: async () => [],
    sadd: async () => 0,
    srem: async () => 0,
    incr: async (key) => {
      const val = Number(store.get(key) ?? 0) + 1;
      store.set(key, String(val));
      return val;
    },
    quit: async () => "OK",
    // Expose store for assertions (not part of interface)
    _store: store,
  } as IRedisClient & { _store: Map<string, string> };
}

function makeEventBus() {
  const emitted: Array<{ event: string; args: unknown[] }> = [];
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  const bus: IEventBus = {
    emit(event, ...args) {
      emitted.push({ event, args });
      listeners.get(event)?.forEach((fn) => fn(...args));
      return true;
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event)!.push(listener);
      return bus;
    },
    once(event, listener) { return bus.on(event, listener); },
    off(event, listener) {
      const fns = listeners.get(event);
      if (fns) listeners.set(event, fns.filter((f) => f !== listener));
      return bus;
    },
  };

  return { bus, emitted };
}

const noopLogger: ILogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  child: () => noopLogger,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Matchmaker", () => {
  let redis: IRedisClient & { _store: Map<string, string> };
  let busState: ReturnType<typeof makeEventBus>;

  beforeEach(() => {
    redis = makeRedis() as IRedisClient & { _store: Map<string, string> };
    busState = makeEventBus();
  });

  test("enqueues player when no opponent in queue", async () => {
    const matchmaker = createMatchmaker({ redis, eventBus: busState.bus, logger: noopLogger });

    await matchmaker.handlePlayerJoined({ playerId: "player-a", tier: 1, gameType: "coin-flip" });

    expect(redis._store.get("queue:coin-flip:1")).toBe("player-a");
    expect(busState.emitted).toHaveLength(0);
  });

  test("emits duel:matched when opponent is waiting", async () => {
    redis = makeRedis({ "queue:coin-flip:1": "player-a" }) as typeof redis;
    const matchmaker = createMatchmaker({ redis, eventBus: busState.bus, logger: noopLogger });

    await matchmaker.handlePlayerJoined({ playerId: "player-b", tier: 1, gameType: "coin-flip" });

    expect(busState.emitted).toHaveLength(1);
    expect(busState.emitted[0]!.event).toBe("duel:matched");

    const payload = busState.emitted[0]!.args[0] as { playerA: string; playerB: string };
    expect(payload.playerA).toBe("player-a");
    expect(payload.playerB).toBe("player-b");
  });

  test("removes opponent from queue after matching", async () => {
    redis = makeRedis({ "queue:coin-flip:1": "player-a" }) as typeof redis;
    const matchmaker = createMatchmaker({ redis, eventBus: busState.bus, logger: noopLogger });

    await matchmaker.handlePlayerJoined({ playerId: "player-b", tier: 1, gameType: "coin-flip" });

    expect(redis._store.has("queue:coin-flip:1")).toBe(false);
  });

  test("two players on different tiers do not match", async () => {
    const matchmaker = createMatchmaker({ redis, eventBus: busState.bus, logger: noopLogger });

    await matchmaker.handlePlayerJoined({ playerId: "player-a", tier: 1, gameType: "coin-flip" });
    await matchmaker.handlePlayerJoined({ playerId: "player-b", tier: 2, gameType: "coin-flip" });

    expect(busState.emitted).toHaveLength(0);
    expect(redis._store.get("queue:coin-flip:1")).toBe("player-a");
    expect(redis._store.get("queue:coin-flip:2")).toBe("player-b");
  });

  test("removeFromQueue only removes the correct player", async () => {
    redis = makeRedis({ "queue:coin-flip:1": "player-a" }) as typeof redis;
    const matchmaker = createMatchmaker({ redis, eventBus: busState.bus, logger: noopLogger });

    // Player B tries to remove themselves — but player A is queued
    await matchmaker.removeFromQueue("player-b", 1, "coin-flip");

    expect(redis._store.get("queue:coin-flip:1")).toBe("player-a");
  });
});
```
