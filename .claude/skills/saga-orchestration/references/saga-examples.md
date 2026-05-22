# Saga Orchestration — Code Examples

> **DESIGN REFERENCE — NOT production code.** These examples show the step-array `SagaOrchestrator<TContext>` pattern for future multi-step flows (Deposit saga, etc.). The **currently implemented** saga is the flat function `createDuelSaga` at `apps/worker/src/ws/saga/create-duel-saga.ts`. All paths in this file are illustrative; adapt them to your target module.

## 1. `saga-orchestrator.ts` — Generic Orchestrator

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/saga-orchestrator.ts)

export type SagaStatus =
  | 'running'
  | 'compensating'
  | 'completed'
  | 'compensated'
  | 'failed';

export interface SagaState {
  sagaId: string;
  status: SagaStatus;
  currentStep: number;
  startedAt: string;
  updatedAt: string;
  error?: string;
}

export interface SagaStep<TContext> {
  name: string;
  execute(ctx: TContext): Promise<void>;
  compensate(ctx: TContext): Promise<void>;
}

export interface SagaStateStore {
  save(sagaId: string, state: Partial<SagaState>): Promise<void>;
  get(sagaId: string): Promise<SagaState | null>;
  scanPending(): Promise<SagaState[]>;
}

export class SagaOrchestrator<TContext> {
  constructor(
    private readonly steps: SagaStep<TContext>[],
    private readonly store: SagaStateStore,
    private readonly logger: { info: (msg: string, meta?: object) => void; error: (msg: string, meta?: object) => void },
  ) {}

  async execute(sagaId: string, ctx: TContext): Promise<void> {
    await this.store.save(sagaId, {
      sagaId,
      status: 'running',
      currentStep: 0,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const completedSteps: number[] = [];

    for (let i = 0; i < this.steps.length; i++) {
      const step = this.steps[i];
      this.logger.info(`[saga:${sagaId}] executing step ${i}: ${step.name}`);

      await this.store.save(sagaId, {
        currentStep: i,
        updatedAt: new Date().toISOString(),
      });

      try {
        await step.execute(ctx);
        completedSteps.push(i);
        this.logger.info(`[saga:${sagaId}] step ${i} (${step.name}) completed`);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        this.logger.error(`[saga:${sagaId}] step ${i} (${step.name}) failed`, { error });
        await this.store.save(sagaId, { error, updatedAt: new Date().toISOString() });
        await this.runCompensation(sagaId, completedSteps, ctx);
        throw err;
      }
    }

    await this.store.save(sagaId, {
      status: 'completed',
      updatedAt: new Date().toISOString(),
    });
    this.logger.info(`[saga:${sagaId}] completed successfully`);
  }

  async resume(sagaId: string, ctx: TContext): Promise<void> {
    const state = await this.store.get(sagaId);
    if (!state) throw new Error(`Saga ${sagaId} not found in store`);

    if (state.status === 'compensating' || state.status === 'running') {
      // Resume compensation from last known step
      const toCompensate = Array.from(
        { length: state.currentStep },
        (_, i) => i,
      );
      await this.runCompensation(sagaId, toCompensate, ctx);
    }
  }

  private async runCompensation(
    sagaId: string,
    completedSteps: number[],
    ctx: TContext,
  ): Promise<void> {
    await this.store.save(sagaId, {
      status: 'compensating',
      updatedAt: new Date().toISOString(),
    });

    for (const i of [...completedSteps].reverse()) {
      const step = this.steps[i];
      this.logger.info(`[saga:${sagaId}] compensating step ${i}: ${step.name}`);
      try {
        await step.compensate(ctx);
        this.logger.info(`[saga:${sagaId}] step ${i} (${step.name}) compensated`);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        this.logger.error(`[saga:${sagaId}] compensation step ${i} (${step.name}) FAILED`, { error });
        // Continue compensating remaining steps — never abort compensation loop
      }
    }

    await this.store.save(sagaId, {
      status: 'compensated',
      updatedAt: new Date().toISOString(),
    });
  }
}
```

---

## 2. `duel-saga.ts` — CryptoDuels Duel Saga Definition

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/duel-saga.ts)
// NOTE: Imports below are illustrative; paths resolve relative to the module directory you choose.

import { SagaOrchestrator } from './saga-orchestrator.js';
import { lockPlayersStep } from './steps/lock-players.js';
import { createDuelStep } from './steps/create-duel.js';
import { waitVrfStep } from './steps/wait-vrf.js';
import { resolveDuelStep } from './steps/resolve-duel.js';
import { notifyPlayersStep } from './steps/notify-players.js';
import { unlockPlayersStep } from './steps/unlock-players.js';
import type { RedisSagaStateStore } from './redis-saga-store.js';
import type { DuelContext } from './types.js';

export interface DuelContext {
  duelId: string;
  player1: string; // wallet address
  player2: string;
  entryAmount: bigint; // USDC in 6-decimal units
  gameType: 'coinflip' | 'dice' | 'higher-lower';
  vrfRequestId?: string; // set after createDuel tx
  winnerId?: string;     // set after resolveDuel
}

export function buildDuelSaga(deps: {
  store: RedisSagaStateStore;
  logger: { info: (msg: string, meta?: object) => void; error: (msg: string, meta?: object) => void };
  playerMutex: PlayerMutex;
  operatorWallet: OperatorWallet;
  vrfBus: VrfCallbackBus;
  wsBroadcaster: WsBroadcaster;
}): SagaOrchestrator<DuelContext> {
  return new SagaOrchestrator(
    [
      lockPlayersStep(deps.playerMutex),
      createDuelStep(deps.operatorWallet),
      waitVrfStep(deps.vrfBus),
      resolveDuelStep(),
      notifyPlayersStep(deps.wsBroadcaster),
      unlockPlayersStep(deps.playerMutex),
    ],
    deps.store,
    deps.logger,
  );
}

// Usage in matchmaker:
// const saga = buildDuelSaga(deps);
// await saga.execute(`duel:${duelId}`, ctx);
```

---

## 3. `saga-recovery.ts` — Startup Recovery

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/saga-recovery.ts)

import type { RedisSagaStateStore } from './redis-saga-store';
import type { SagaOrchestrator } from './saga-orchestrator';
import type { DuelContext } from './duel-saga';

export async function recoverPendingSagas(
  store: RedisSagaStateStore,
  saga: SagaOrchestrator<DuelContext>,
  logger: { info: (msg: string, meta?: object) => void; error: (msg: string, meta?: object) => void },
): Promise<void> {
  const pending = await store.scanPending();
  logger.info(`[saga-recovery] found ${pending.length} pending sagas`);

  for (const state of pending) {
    const ageMs = Date.now() - new Date(state.startedAt).getTime();
    const isStuck = ageMs > 5 * 60 * 1000; // 5 minutes

    if (state.status === 'compensating') {
      logger.info(`[saga-recovery] resuming compensation for ${state.sagaId}`);
      const ctx = await store.getContext<DuelContext>(state.sagaId);
      if (ctx) {
        await saga.resume(state.sagaId, ctx).catch((err) => {
          logger.error(`[saga-recovery] compensation resume failed for ${state.sagaId}`, {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    } else if (state.status === 'running' && isStuck) {
      logger.info(`[saga-recovery] stuck saga detected: ${state.sagaId} (age: ${ageMs}ms) — compensating`);
      const ctx = await store.getContext<DuelContext>(state.sagaId);
      if (ctx) {
        await saga.resume(state.sagaId, ctx).catch((err) => {
          logger.error(`[saga-recovery] stuck saga compensation failed for ${state.sagaId}`, {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }
  }
}
```

---

## 4. `steps/lock-players.ts` — Lock Players Step

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/steps/lock-players.ts)

import type { SagaStep } from '../saga-orchestrator';
import type { DuelContext } from '../duel-saga';

export interface PlayerMutex {
  acquire(playerId: string): Promise<() => void>;
  release(playerId: string): Promise<void>;
}

export function lockPlayersStep(mutex: PlayerMutex): SagaStep<DuelContext> {
  return {
    name: 'lockPlayers',

    async execute(ctx) {
      // Acquire in deterministic order (lower address first) to avoid deadlock
      const [first, second] = [ctx.player1, ctx.player2].sort();
      await mutex.acquire(first);
      try {
        await mutex.acquire(second);
      } catch (err) {
        await mutex.release(first);
        throw err;
      }
    },

    async compensate(ctx) {
      // Idempotent: release is safe even if not held
      await mutex.release(ctx.player1).catch(() => {});
      await mutex.release(ctx.player2).catch(() => {});
    },
  };
}
```

---

## 5. `steps/create-duel.ts` — Create Duel On-Chain

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/steps/create-duel.ts)

import type { SagaStep } from '../saga-orchestrator';
import type { DuelContext } from '../duel-saga';

export interface OperatorWallet {
  createDuel(params: {
    duelId: string;
    player1: string;
    player2: string;
    entryAmount: bigint;
    gameType: string;
  }): Promise<{ txHash: string; vrfRequestId: string }>;

  cancelDuel(duelId: string): Promise<{ txHash: string }>;
  getDuelStatus(duelId: string): Promise<'NONE' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'>;
}

export function createDuelStep(wallet: OperatorWallet): SagaStep<DuelContext> {
  return {
    name: 'createDuel',

    async execute(ctx) {
      // Idempotency check — duel may already exist from a crashed previous attempt
      const status = await wallet.getDuelStatus(ctx.duelId);
      if (status === 'ACTIVE' || status === 'COMPLETED') {
        // Already created — skip tx, saga continues
        return;
      }
      if (status === 'CANCELLED') {
        throw new Error(`Duel ${ctx.duelId} was already cancelled on-chain`);
      }

      const { vrfRequestId } = await wallet.createDuel({
        duelId: ctx.duelId,
        player1: ctx.player1,
        player2: ctx.player2,
        entryAmount: ctx.entryAmount,
        gameType: ctx.gameType,
      });

      // Write back to context (mutable — orchestrator owns ctx)
      ctx.vrfRequestId = vrfRequestId;
    },

    async compensate(ctx) {
      const status = await wallet.getDuelStatus(ctx.duelId);
      if (status === 'NONE' || status === 'CANCELLED') {
        // Nothing to cancel
        return;
      }
      await wallet.cancelDuel(ctx.duelId);
    },
  };
}
```

---

## 6. `redis-saga-store.ts` — Redis State Store

```typescript
// EXAMPLE PATH — illustrative; adapt to your module (e.g. apps/worker/src/deposits/saga/redis-saga-store.ts)

import type Redis from 'ioredis';
import type { SagaState, SagaStateStore } from './saga-orchestrator';

const SAGA_TTL_RUNNING = 24 * 60 * 60;    // 24h TTL for in-flight sagas
const SAGA_TTL_COMPLETED = 60 * 60;        // 1h TTL for completed sagas
const SAGA_KEY_PREFIX = 'saga:duel:';
const CONTEXT_KEY_SUFFIX = ':ctx';

export class RedisSagaStateStore implements SagaStateStore {
  constructor(private readonly redis: Redis) {}

  async save(sagaId: string, update: Partial<SagaState>): Promise<void> {
    const key = SAGA_KEY_PREFIX + sagaId;
    const existing = await this.redis.get(key);
    const current: SagaState = existing ? JSON.parse(existing) : {};
    const next = { ...current, ...update };

    const ttl =
      next.status === 'completed' || next.status === 'compensated'
        ? SAGA_TTL_COMPLETED
        : SAGA_TTL_RUNNING;

    await this.redis.setex(key, ttl, JSON.stringify(next));
  }

  async get(sagaId: string): Promise<SagaState | null> {
    const raw = await this.redis.get(SAGA_KEY_PREFIX + sagaId);
    return raw ? (JSON.parse(raw) as SagaState) : null;
  }

  async saveContext<T>(sagaId: string, ctx: T): Promise<void> {
    const key = SAGA_KEY_PREFIX + sagaId + CONTEXT_KEY_SUFFIX;
    // Serialize BigInt as string
    await this.redis.setex(
      key,
      SAGA_TTL_RUNNING,
      JSON.stringify(ctx, (_, v) => (typeof v === 'bigint' ? v.toString() : v)),
    );
  }

  async getContext<T>(sagaId: string): Promise<T | null> {
    const raw = await this.redis.get(SAGA_KEY_PREFIX + sagaId + CONTEXT_KEY_SUFFIX);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async scanPending(): Promise<SagaState[]> {
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, found] = await this.redis.scan(
        cursor,
        'MATCH',
        SAGA_KEY_PREFIX + '*',
        'COUNT',
        100,
      );
      cursor = nextCursor;
      // Exclude context keys
      keys.push(...found.filter((k) => !k.endsWith(CONTEXT_KEY_SUFFIX)));
    } while (cursor !== '0');

    const states: SagaState[] = [];
    for (const key of keys) {
      const raw = await this.redis.get(key);
      if (!raw) continue;
      const state = JSON.parse(raw) as SagaState;
      if (state.status === 'running' || state.status === 'compensating') {
        states.push(state);
      }
    }
    return states;
  }
}
```
