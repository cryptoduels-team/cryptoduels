# CryptoDuels Domain State Machines — Referencia Completa

> TypeScript completo (types, guards, side effects, diagramas Mermaid) para las 5 machines del proyecto.
> Resumen + invariants en el SKILL.md padre.

---

## 1. Duel Lifecycle

> **Aclaración medida 2026-10-27.** Esta sección describe la máquina **off-chain de orquestación**
> (IDLE/MATCHED/DEPOSITED_BOTH/ACTIVE/VRF_PENDING/RESOLVED/CLAIMED/CANCELLED/REFUNDED). El **contrato**
> usa 5 estados —`PENDING/ACTIVE/RESOLVED/CANCELLED/EXPIRED`— y su mapa real está en
> `packages/shared/src/types/duel-state-machine.ts:15-21`. No confundir: `EXPIRED` existe on-chain
> (ADR-0021) y en el modelo off-chain se corresponde con `REFUNDED`.

### States & Transitions

```typescript
// packages/shared/src/duel-lifecycle.ts — NO EXISTE: modelo de orquestación off-chain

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
// packages/shared/src/player-session.ts — NO EXISTE: la implementación real es packages/shared/src/types/player-session-machine.ts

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
// apps/worker/src/player/player-session-machine.ts — NO EXISTE: ver packages/shared/src/types/player-session-machine.ts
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
// packages/shared/src/vrf-request.ts — NO EXISTE: la implementación real es packages/shared/src/types/vrf-request-machine.ts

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

## 4. Operator Transaction

### States & Transitions

```typescript
// packages/shared/src/operator-tx.ts — NO EXISTE: la implementación real es packages/shared/src/types/operator-transaction-machine.ts

export const OPERATOR_TX_STATES = [
  'PENDING_NONCE',  // esperando nonce de la queue
  'SIGNED',         // tx firmada, lista para broadcast
  'BROADCAST',      // enviada a la red
  'MINING',         // en mempool, esperando inclusión
  'CONFIRMED',      // receipt con status==1, N confirmaciones
  'FAILED',         // revert on-chain o timeout de mining
] as const

export type OperatorTxState = typeof OPERATOR_TX_STATES[number]

export const OPERATOR_TX_TRANSITIONS: Record<OperatorTxState, OperatorTxState[]> = {
  PENDING_NONCE: ['SIGNED'],
  SIGNED:        ['BROADCAST'],
  BROADCAST:     ['MINING'],
  MINING:        ['CONFIRMED', 'FAILED'],
  CONFIRMED:     [],  // terminal
  FAILED:        [],  // terminal — retry logic externa a la machine
}
```

### Guards

```typescript
export const operatorTxGuards = {
  nonceAcquired(ctx: { nonce: number | null }): boolean {
    return ctx.nonce !== null
  },
  txBroadcast(ctx: { txHash: string | null }): boolean {
    return ctx.txHash !== null
  },
  receiptSuccess(ctx: { receiptStatus: number | null }): boolean {
    return ctx.receiptStatus === 1
  },
  receiptFailed(ctx: { receiptStatus: number | null }): boolean {
    return ctx.receiptStatus === 0
  },
  miningTimedOut(ctx: { broadcastAtMs: number; miningTimeoutMs: number }): boolean {
    return Date.now() - ctx.broadcastAtMs > ctx.miningTimeoutMs
  },
  sufficientConfirmations(ctx: { confirmations: number; minConfirmations: number }): boolean {
    return ctx.confirmations >= ctx.minConfirmations
  },
} as const
```

### Anti-Patrones

| Anti-patrón | Correcto |
|---|---|
| Reutilizar nonce sin reset explícito | Cola de nonces serializada; 1 tx por nonce |
| Retry en revert de negocio | Solo retry en timeout de red o gas. Revert = bug a investigar |
| Ignorar `receipt.status == 0` | Siempre verificar status del receipt; no asumir éxito por txHash |
| `FAILED → SIGNED` sin incrementar gas | Si fue timeout de mining, retry con gas bump + mismo nonce |
| Múltiples workers enviando txs en paralelo | Un operador por chain; mutex o queue serializada |

---

## 5. Wallet UI

### States & Transitions (useReducer)

```typescript
// apps/web/src/wallet/use-wallet-machine.ts — NO EXISTE (aspiracional)

type WalletState =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'APPROVING'
  | 'APPROVE_CONFIRMED'
  | 'DEPOSITING'
  | 'DEPOSITED'

type WalletEvent =
  | { type: 'CONNECT_REQUESTED' }
  | { type: 'CONNECTED'; address: string; balance: bigint }
  | { type: 'CONNECT_FAILED' }
  | { type: 'APPROVE_SUBMITTED' }
  | { type: 'APPROVE_CONFIRMED' }
  | { type: 'APPROVE_FAILED' }
  | { type: 'DEPOSIT_SUBMITTED' }
  | { type: 'DEPOSIT_CONFIRMED' }
  | { type: 'DEPOSIT_FAILED' }
  | { type: 'DISCONNECT' }

type WalletContext = { address: string | null; balance: bigint; error: string | null }
type WalletMachineState = { state: WalletState; context: WalletContext }

const WALLET_TRANSITIONS: Record<WalletState, WalletState[]> = {
  DISCONNECTED:      ['CONNECTING'],
  CONNECTING:        ['CONNECTED', 'DISCONNECTED'],
  CONNECTED:         ['APPROVING', 'DISCONNECTED'],
  APPROVING:         ['APPROVE_CONFIRMED', 'CONNECTED'],  // CONNECTED en caso de fallo
  APPROVE_CONFIRMED: ['DEPOSITING'],
  DEPOSITING:        ['DEPOSITED', 'APPROVE_CONFIRMED'],  // APPROVE_CONFIRMED en caso de fallo
  DEPOSITED:         ['DISCONNECTED'],
}

function walletReducer(state: WalletMachineState, event: WalletEvent): WalletMachineState {
  const { state: current, context } = state
  const allowed = WALLET_TRANSITIONS[current]

  switch (event.type) {
    case 'CONNECT_REQUESTED':
      if (!allowed.includes('CONNECTING')) return state
      return { state: 'CONNECTING', context: { ...context, error: null } }

    case 'CONNECTED':
      if (!allowed.includes('CONNECTED')) return state
      return { state: 'CONNECTED', context: { ...context, address: event.address, balance: event.balance } }

    case 'CONNECT_FAILED':
      return { state: 'DISCONNECTED', context: { ...context, error: 'Connection failed' } }

    case 'APPROVE_SUBMITTED':
      if (!allowed.includes('APPROVING')) return state
      return { state: 'APPROVING', context: { ...context, error: null } }

    case 'APPROVE_CONFIRMED':
      if (!allowed.includes('APPROVE_CONFIRMED')) return state
      return { state: 'APPROVE_CONFIRMED', context }

    case 'APPROVE_FAILED':
      return { state: 'CONNECTED', context: { ...context, error: 'Approval failed' } }

    case 'DEPOSIT_SUBMITTED':
      if (!allowed.includes('DEPOSITING')) return state
      return { state: 'DEPOSITING', context: { ...context, error: null } }

    case 'DEPOSIT_CONFIRMED':
      if (!allowed.includes('DEPOSITED')) return state
      return { state: 'DEPOSITED', context }

    case 'DEPOSIT_FAILED':
      return { state: 'APPROVE_CONFIRMED', context: { ...context, error: 'Deposit failed' } }

    case 'DISCONNECT':
      return { state: 'DISCONNECTED', context: { address: null, balance: 0n, error: null } }

    default:
      return state
  }
}

// Hook
export function useWalletMachine() {
  const [{ state, context }, dispatch] = useReducer(walletReducer, {
    state: 'DISCONNECTED',
    context: { address: null, balance: 0n, error: null },
  })
  return { state, context, dispatch }
}
```

### Guards específicos

```typescript
export const walletGuards = {
  // APPROVE_CONFIRMED es prerequisito para DEPOSITING — invariante wallet
  canDeposit(state: WalletState): boolean {
    return state === 'APPROVE_CONFIRMED'
  },
  // Exact approval (no unlimited) — USDC requirement
  exactApprovalAmount(ctx: { approvalAmount: bigint; tierAmount: bigint }): boolean {
    return ctx.approvalAmount === ctx.tierAmount
  },
} as const
```

### Mermaid

```mermaid
stateDiagram-v2
  [*] --> DISCONNECTED
  DISCONNECTED --> CONNECTING : connect wallet
  CONNECTING --> CONNECTED : wallet connected
  CONNECTING --> DISCONNECTED : connect failed
  CONNECTED --> APPROVING : submit USDC approve
  CONNECTED --> DISCONNECTED : disconnect
  APPROVING --> APPROVE_CONFIRMED : approve tx confirmed
  APPROVING --> CONNECTED : approve failed
  APPROVE_CONFIRMED --> DEPOSITING : submit deposit
  DEPOSITING --> DEPOSITED : deposit tx confirmed
  DEPOSITING --> APPROVE_CONFIRMED : deposit failed
  DEPOSITED --> DISCONNECTED : disconnect
```

---

## Commit-Reveal (Post-MVP)

> Game-specific, no es una machine de sesión/infraestructura. Documentado aquí como apéndice para no perder el detalle previo.

Máquina de 2 fases on-chain para juegos tipo RPS. Ver estado completo en [`references/domain-state-machines.md`](domain-state-machines.md) (archivo legacy, preservado para referencia histórica).

Estados principales: `idle → selecting → committing → committed → waiting-opponent → revealing → revealed → resolving → resolved` (+ timeouts: `commit-timeout`, `reveal-timeout`, `salt-lost`).

**Recordatorio crítico**: salt vía `crypto.getRandomValues(32 bytes)`, NUNCA `Math.random()`. Sin `duelId` en el commitment hash = replay attack.
