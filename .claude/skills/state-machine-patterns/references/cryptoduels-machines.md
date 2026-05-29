# CryptoDuels Domain State Machines — Referencia Completa

> TypeScript completo (types, guards, side effects, diagramas Mermaid) para las 5 machines del proyecto.
> Resumen + invariants en el SKILL.md padre.

---

## 1. Duel Lifecycle

### States & Transitions

```typescript
// packages/shared/src/duel-lifecycle.ts

export const DUEL_LIFECYCLE_STATES = [
  'IDLE',            // sin duelo asignado
  'MATCHED',         // par encontrado, esperando depósitos
  'DEPOSITED_BOTH',  // ambos depositaron USDC, esperando startDuel
  'ACTIVE',          // duelo iniciado por operator
  'VRF_PENDING',     // seed VRF solicitado, esperando callback
  'RESOLVED',        // ganador determinado por VRF
  'CLAIMED',         // ganador reclamó premio
  'CANCELLED',       // cancelado (timeout o cancelación explícita)
  'REFUNDED',        // devuelto (cancelación antes de ACTIVE)
] as const

export type DuelLifecycleState = typeof DUEL_LIFECYCLE_STATES[number]

export const DUEL_LIFECYCLE_TRANSITIONS: Record<DuelLifecycleState, DuelLifecycleState[]> = {
  IDLE:           ['MATCHED'],
  MATCHED:        ['DEPOSITED_BOTH', 'REFUNDED'],
  DEPOSITED_BOTH: ['ACTIVE', 'REFUNDED'],
  ACTIVE:         ['VRF_PENDING', 'CANCELLED'],
  VRF_PENDING:    ['RESOLVED'],
  RESOLVED:       ['CLAIMED'],
  CLAIMED:        [],   // terminal
  CANCELLED:      [],   // terminal
  REFUNDED:       [],   // terminal
}
```

### Guards

```typescript
export const duelLifecycleGuards = {
  canMatch(ctx: { balance1: bigint; balance2: bigint; tierAmount: bigint; inDuel1: boolean; inDuel2: boolean }): boolean {
    return ctx.balance1 >= ctx.tierAmount &&
           ctx.balance2 >= ctx.tierAmount &&
           !ctx.inDuel1 && !ctx.inDuel2
  },

  bothDeposited(ctx: { escrow: bigint; tierAmount: bigint }): boolean {
    return ctx.escrow >= ctx.tierAmount * 2n
  },

  canCancel(ctx: { currentBlock: bigint; createdBlock: bigint; timeoutBlocks: bigint }): boolean {
    return ctx.currentBlock - ctx.createdBlock >= ctx.timeoutBlocks
  },

  vrfCallbackValid(ctx: { duelStatus: string; requestId: string | null }): boolean {
    // Double-check worker side antes de enviar tx
    return ctx.duelStatus === 'ACTIVE' && ctx.requestId !== null
  },
} as const
```

### Side Effects

```typescript
type DuelCtx = { duelId: bigint; winner?: string; player1: string; player2: string }

const DUEL_LIFECYCLE_EFFECTS: Record<string, (ctx: DuelCtx) => Promise<void>> = {
  'VRF_PENDING_RESOLVED': async (ctx) => {
    // Sólo después de DuelResolved on-chain
    await notifyPlayers(ctx.duelId, 'duel_resolved', { winner: ctx.winner! })
    await updateLeaderboard(ctx.duelId)
    // Log crítico estructurado (JSON) — obligatorio para movimientos de fondos
    logger.info({ action: 'duel_resolved', duelId: ctx.duelId.toString(), winner: ctx.winner, timestamp: Date.now() })
  },
  'ACTIVE_CANCELLED': async (ctx) => {
    await notifyPlayers(ctx.duelId, 'duel_cancelled', {})
    logger.info({ action: 'duel_cancelled', duelId: ctx.duelId.toString(), timestamp: Date.now() })
  },
  'MATCHED_REFUNDED': async (ctx) => {
    await notifyPlayers(ctx.duelId, 'duel_refunded', {})
  },
}
```

### Mermaid

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> MATCHED : matchmaking pair
  MATCHED --> DEPOSITED_BOTH : both deposit USDC
  MATCHED --> REFUNDED : timeout / cancel before active
  DEPOSITED_BOTH --> ACTIVE : operator startDuel tx
  DEPOSITED_BOTH --> REFUNDED : timeout
  ACTIVE --> VRF_PENDING : operator requestVRF
  ACTIVE --> CANCELLED : timeout
  VRF_PENDING --> RESOLVED : _fulfillRandomSeed callback
  RESOLVED --> CLAIMED : winner claimPrize
  CLAIMED --> [*]
  CANCELLED --> [*]
  REFUNDED --> [*]
```

---

## 2. Player Session

### States & Transitions

```typescript
// packages/shared/src/player-session.ts

export const PLAYER_SESSION_STATES = [
  'ANONYMOUS',     // sin wallet conectada
  'AUTHED',        // SIWE completado, saldo conocido
  'IN_QUEUE',      // en cola de matchmaking (sub-state: joining/queued/matched)
  'IN_DUEL',       // duelo activo en curso
  'IDLE',          // autenticado, sin duelo ni cola
] as const

export type PlayerSessionState = typeof PLAYER_SESSION_STATES[number]

export const PLAYER_SESSION_TRANSITIONS: Record<PlayerSessionState, PlayerSessionState[]> = {
  ANONYMOUS: ['AUTHED'],
  AUTHED:    ['IN_QUEUE', 'IDLE'],
  IN_QUEUE:  ['IN_DUEL', 'AUTHED'],    // matched → IN_DUEL; leave/disconnect → AUTHED
  IN_DUEL:   ['IDLE'],                 // duel resuelto/cancelado → IDLE
  IDLE:      ['IN_QUEUE', 'ANONYMOUS'],
}
```

**Invariante crítica**: `IN_DUEL ⇒ inDuel[player] == true on-chain`. El worker debe verificar esto antes de permitir la transición `IN_QUEUE → IN_DUEL`.

### Guards

```typescript
export const playerSessionGuards = {
  canAuth(ctx: { siweSignature: string | null; address: string | null }): boolean {
    return ctx.siweSignature !== null && ctx.address !== null
  },
  canJoinQueue(ctx: { balance: bigint; tierAmount: bigint; inDuel: boolean; currentQueue: string | null }): boolean {
    return ctx.balance >= ctx.tierAmount && !ctx.inDuel && ctx.currentQueue === null
  },
  inDuelOnChain(ctx: { inDuel: boolean }): boolean {
    return ctx.inDuel // mapping on-chain confirmado
  },
  duelFinished(ctx: { duelStatus: string }): boolean {
    return ctx.duelStatus === 'RESOLVED' || ctx.duelStatus === 'CANCELLED' || ctx.duelStatus === 'REFUNDED'
  },
} as const
```

### XState v5 Worker Implementation

```typescript
// apps/worker/src/player/player-session-machine.ts
import { setup, assign, createActor } from 'xstate'

const playerSessionMachine = setup({
  types: {
    context: {} as {
      address: string | null
      balance: bigint
      currentDuelId: bigint | null
      currentQueue: string | null
    },
    events: {} as
      | { type: 'SIWE_VERIFIED'; address: string; balance: bigint }
      | { type: 'JOIN_QUEUE'; tierId: number; gameType: string }
      | { type: 'DUEL_STARTED'; duelId: bigint }
      | { type: 'DUEL_ENDED' }
      | { type: 'LEFT_QUEUE' }
      | { type: 'DISCONNECTED' }
      | { type: 'RECONNECTED' },
  },
  guards: {
    hasBalance: ({ context, event }) =>
      event.type === 'JOIN_QUEUE' ? context.balance >= 0n : false,
    duelOnChain: ({ context }) => context.currentDuelId !== null,
  },
  actions: {
    setAddress: assign(({ event }) =>
      event.type === 'SIWE_VERIFIED' ? { address: event.address, balance: event.balance } : {}
    ),
    setDuel: assign(({ event }) =>
      event.type === 'DUEL_STARTED' ? { currentDuelId: event.duelId } : {}
    ),
    clearDuel: assign({ currentDuelId: null, currentQueue: null }),
  },
}).createMachine({
  id: 'playerSession',
  initial: 'anonymous',
  context: { address: null, balance: 0n, currentDuelId: null, currentQueue: null },
  states: {
    anonymous: {
      on: { SIWE_VERIFIED: { target: 'authed', actions: 'setAddress' } },
    },
    authed: {
      on: {
        JOIN_QUEUE:    { target: 'inQueue', guard: 'hasBalance' },
        DISCONNECTED:  { target: 'anonymous' },
      },
    },
    inQueue: {
      on: {
        DUEL_STARTED: { target: 'inDuel', guard: 'duelOnChain', actions: 'setDuel' },
        LEFT_QUEUE:   { target: 'authed' },
        DISCONNECTED: { target: 'authed' }, // grace period manejado en matchmaking machine
      },
    },
    inDuel: {
      on: {
        DUEL_ENDED: { target: 'idle', actions: 'clearDuel' },
      },
    },
    idle: {
      on: {
        JOIN_QUEUE:    { target: 'inQueue', guard: 'hasBalance' },
        DISCONNECTED:  { target: 'anonymous' },
      },
    },
  },
})
```

---

## 3. VRF Request

### States & Transitions

```typescript
// packages/shared/src/vrf-request.ts

export const VRF_REQUEST_STATES = [
  'REQUESTED',          // requestRandomSeed enviado, requestId conocido
  'PENDING_CALLBACK',   // esperando _fulfillRandomSeed
  'FULFILLED',          // seed recibido, duelo resuelto
  'TIMED_OUT',          // timeout sin callback
] as const

export type VrfRequestState = typeof VRF_REQUEST_STATES[number]

export const VRF_REQUEST_TRANSITIONS: Record<VrfRequestState, VrfRequestState[]> = {
  REQUESTED:        ['PENDING_CALLBACK'],
  PENDING_CALLBACK: ['FULFILLED', 'TIMED_OUT'],
  FULFILLED:        [],  // terminal
  TIMED_OUT:        [],  // terminal — worker puede disparar cancelDuel
}
```

### Guards

```typescript
export const vrfRequestGuards = {
  requestIdValid(ctx: { requestId: string | null }): boolean {
    return ctx.requestId !== null && ctx.requestId !== '0x0000000000000000000000000000000000000000000000000000000000000000'
  },
  // Double-check obligatorio antes de resolver
  duelStillActive(ctx: { duelStatus: string }): boolean {
    return ctx.duelStatus === 'ACTIVE'
  },
  callbackTimedOut(ctx: { requestedAtMs: number; vrfTimeoutMs: number }): boolean {
    return Date.now() - ctx.requestedAtMs > ctx.vrfTimeoutMs
  },
} as const
```

### XState v5 con delayed transition

```typescript
// apps/worker/src/vrf/vrf-request-machine.ts
import { setup, assign, createActor } from 'xstate'

const vrfRequestMachine = setup({
  types: {
    context: {} as { duelId: bigint; requestId: string | null; seed: bigint | null },
    events: {} as
      | { type: 'REQUEST_SENT'; requestId: string }
      | { type: 'CALLBACK_RECEIVED'; seed: bigint }
      | { type: 'TIMEOUT' },
  },
  guards: {
    duelIsActive: ({ context }) => context.duelId > 0n, // worker pre-check
    seedValid: ({ event }) => event.type === 'CALLBACK_RECEIVED' ? event.seed > 0n : false,
  },
  actions: {
    storeRequestId: assign(({ event }) =>
      event.type === 'REQUEST_SENT' ? { requestId: event.requestId } : {}
    ),
    storeSeed: assign(({ event }) =>
      event.type === 'CALLBACK_RECEIVED' ? { seed: event.seed } : {}
    ),
    logTimeout: () => {
      // logger.warn(...)
    },
  },
  delays: {
    VRF_TIMEOUT: 30_000, // 30s configurable
  },
}).createMachine({
  id: 'vrfRequest',
  initial: 'requested',
  context: { duelId: 0n, requestId: null, seed: null },
  states: {
    requested: {
      on: {
        REQUEST_SENT: { target: 'pendingCallback', actions: 'storeRequestId' },
      },
    },
    pendingCallback: {
      after: { VRF_TIMEOUT: { target: 'timedOut', actions: 'logTimeout' } },
      on: {
        CALLBACK_RECEIVED: {
          target: 'fulfilled',
          guard: 'duelIsActive',
          actions: 'storeSeed',
        },
      },
    },
    fulfilled: { type: 'final' },
    timedOut:  { type: 'final' },
  },
})
```

---

> Máquinas 4 (Operator Transaction), 5 (Wallet UI) y apéndice Commit-Reveal en
> [`cryptoduels-machines-operator-wallet.md`](cryptoduels-machines-operator-wallet.md).
