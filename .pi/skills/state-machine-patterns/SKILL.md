---
name: state-machine-patterns
description: State machines para flujos de negocio CryptoDuels — 5 domain machines (duel lifecycle, player session, VRF request, operator tx, wallet UI) + DuelStatus on-chain. Transition maps tipados, guards puros, side effects separados, cross-machine invariants. XState v5 para worker/duel complejo, useReducer para wallet UI lineal. Triggers on state-machine, transition-map, pipeline-states, workflow-lifecycle, guard-condition, duel-status, VRF, player-session, operator-tx, wallet-state, finite-state-machine, InvalidTransitionError.
trigger: "cuando implementes state machines, transitions, guards, lifecycle management o flujos multi-estado"
scope: shared
auto_invoke:
  - "implementar state machine"
  - "disenar transition maps"
  - "validar cambios de estado"
  - "gestionar lifecycle de duelos"
  - "VRF request lifecycle"
  - "player session states"
  - "operator transaction states"
  - "wallet UI states"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-10-27 (XState v5.33.3 stable — v6.0.0-alpha.70 existe pero NO migrar. TypeScript 6.0 con `types: []` default — CryptoDuels usa explicito, no afecta. Effect 4 STABLE released 2026-09-30 — `@effect-ts/core` → nuevo package model). State machines implementadas en `packages/shared/src/types/` (duel-state-machine.ts, vrf-request-machine.ts, operator-transaction-machine.ts, player-session-machine.ts).

# State Machine Patterns

> **Recontado 2026-10-27 contra el código.** El duelo on-chain tiene **5 estados**, no 4:
> `PENDING/ACTIVE/RESOLVED/CANCELLED/EXPIRED` (`packages/shared/src/types/duel.ts:2-6`, espejo del
> `enum DuelStatus` de `contracts/contracts/CryptoDuelsVaultAdmin.sol:48`), y `ACTIVE → EXPIRED` es
> transición válida (`packages/shared/src/types/duel-state-machine.ts:17`, terminal en `:21`, ADR-0021
> del reembolso sin permiso). Esta skill afirmaba 4 estados y omitía EXPIRED: ese drift quedó
> cerrado por `scripts/skills/check-state-machine-skill.mjs`, que se ejecuta en `pnpm test:skills`.
## Arbol de Decisión

```
¿Que complejidad tiene tu state machine?
  ├─ Simple (≤5 estados, transiciones lineales, solo frontend)
  │   └─ useReducer + Record<State, State[]> pattern
  │       → Wallet UI (7 estados pero todos lineales, un solo hilo)
  ├─ Medio (guards, side effects, optimistic UI, >5 estados frontend)
  │   └─ Record<State, State[]> + guards separados + side effect registry
  │       → Player session, Matchmaking
  └─ Complejo (async, delays, hierarchy, parallel, worker Node.js)
      └─ XState v5 (setup() + createMachine + createActor)
          → Duel lifecycle completo, VRF request, Operator tx
          → Worker (Node.js no-React): XState SIEMPRE. useReducer no aplica.
```

**React Compiler activo (CryptoDuels)**: no usar `useMemo`/`useCallback` manualmente al implementar máquinas en hooks.

---

## Patron Base: Record Transition Map

El patrón primario del proyecto. Simple, testeable, tipado.

```typescript
// packages/shared/src/types/duel-state-machine.ts — implementation real
export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  0: [1, 3],       // PENDING → ACTIVE, CANCELLED
  1: [2, 3, 4],    // ACTIVE → RESOLVED, CANCELLED, EXPIRED
  2: [],           // RESOLVED (terminal)
  3: [],           // CANCELLED (terminal)
  4: [],           // EXPIRED (terminal — ADR-0021 permissionless refund)
}
```

**Helper universal** (misma interfaz para todas las machines):

```typescript
export class InvalidTransitionError<S extends string | number = DuelStatus> extends Error {
  readonly from: S
  readonly to: S

  constructor(from: S, to: S) {
    super(`Invalid transition: ${from} → ${to}`)
    this.name = 'InvalidTransitionError'
    this.from = from
    this.to = to
  }
}

export function makeStateMachine<S extends string | number>(
  transitions: Record<S, S[]>,
) {
  return {
    validate(current: S, next: S): void {
      if (!transitions[current].includes(next)) {
        throw new InvalidTransitionError<S>(current, next)
      }
    },
    allowed(current: S): S[] {
      return [...transitions[current]]
    },
    isTerminal(state: S): boolean {
      return transitions[state].length === 0
    },
  }
}

export const DuelStateMachine = makeStateMachine<DuelStatus>(DUEL_TRANSITIONS)
```

> `InvalidTransitionError` en `packages/shared/src/types/duel-state-machine.ts:3`.

---

## 5 Domain State Machines de CryptoDuels

Detalle TypeScript completo (type defs, guards, side effects, anti-patrones, diagramas Mermaid) en [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md).

### 1. Duel Lifecycle (on-chain — 5 estados)

Enum on-chain en `packages/shared/src/types/duel.ts:2-6` (en Solidity el 0 se llama `NONE`, en TS `PENDING`):

```solidity
// TypeScript mirror (packages/shared/src/types/duel.ts)
export const DuelStatus = {
  PENDING: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
  EXPIRED: 4,
} as const;
```

Transition map on-chain (`packages/shared/src/types/duel-state-machine.ts:15-20`):

```
PENDING → ACTIVE → RESOLVED
   ↘ CANCELLED    ↘ CANCELLED
                ↘ EXPIRED  (expireDuel, permissionless)
```

| Transition | Trigger | Guard on-chain |
|---|---|---|
| `PENDING → ACTIVE` | Operator llama `startDuel` | `duel.status == PENDING`, ambos depositaron |
| `PENDING → CANCELLED` | Timeout o cancelación | Bloque >= `createdBlock + TIMEOUT_BLOCKS` |
| `ACTIVE → RESOLVED` | `_fulfillRandomSeed` callback VRF | `duel.status == ACTIVE` ← guard clave |
| `ACTIVE → CANCELLED` | Timeout o cancelación | Bloque >= `createdBlock + TIMEOUT_BLOCKS` |
| `ACTIVE → EXPIRED` | `expireDuel()` — cualquiera puede ejecutarla tras el plazo | `duel.status == ACTIVE`; devuelve el bote a ambos, retiene la comisión y paga un bounty al ejecutor (ADR-0021) |
| `RESOLVED` | Terminal | — |
| `CANCELLED` | Terminal | — |
| `EXPIRED` | Terminal | — |

**VRF late/duplicate callback — silent return, NOT revert:**

```solidity
function _fulfillRandomSeed(bytes32 reqId, uint256 seed) internal override {
    Duel storage duel = duels[vrfRequestToDuel[reqId]];
    if (duel.status != DuelStatus.ACTIVE) return; // idempotente: no revert
    duel.status = DuelStatus.RESOLVED;
    // ... resolver juego, distribuir premio, emitir DuelResolved
}
```

> Por qué `return` y no `revert`: revert desperdicia gas + genera ruido en monitoring para callbacks duplicados normales. El `if` guard hace el callback idempotente.

**Nota**: El on-chain tiene 5 estados (`NONE/PENDING`, `ACTIVE`, `RESOLVED`, `CANCELLED`, `EXPIRED`). El worker orquesta un subconjunto con guards adicionales. No hay estados IDLE/MATCHED/DEPOSITED_BOTH/VRF_PENDING/CLAIMED/REFUNDED on-chain — son estados de orquestación off-chain.

---

### 2. Player Session (off-chain worker)

```
ANONYMOUS → AUTHED → IN_QUEUE → IN_DUEL → IDLE
                   ↘ (desconexión en IN_QUEUE → grace period → AUTHED o expira)
```

| Estado | Descripción |
|---|---|
| `ANONYMOUS` | Sin wallet conectada |
| `AUTHED` | SIWE completado, saldo conocido |
| `IN_QUEUE` | En cola de matchmaking |
| `IN_DUEL` | Duelo activo en curso |
| `IDLE` | Autenticado, sin duelo ni cola |
| `DISCONNECTED` | Desconectado, espera reconexión |

Implementación real: `packages/shared/src/types/player-session-machine.ts`.

**Invariante**: `IN_DUEL` ⇒ `inDuel[player] == true` on-chain. Guard obligatorio en worker antes de permitir transición.

Worker (Node.js) → usar XState. [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md) § Player Session.

---

### 3. VRF Request (off-chain worker)

Implementación real: `packages/shared/src/types/vrf-request-machine.ts`.

```
REQUESTED → PENDING_CALLBACK → FULFILLED
                             ↘ TIMED_OUT (timeout configurable, default 30s)
```

| Transition | Trigger | Guard |
|---|---|---|
| `REQUESTED → PENDING_CALLBACK` | `vrfRequestId` recibido del coordinador | `requestId != bytes32(0)` |
| `PENDING_CALLBACK → FULFILLED` | `_fulfillRandomSeed` llamado | `duel.status == ACTIVE` antes de resolver |
| `PENDING_CALLBACK → TIMED_OUT` | Tiempo elapsed > `VRF_TIMEOUT_MS` | Timestamp check en worker |

**Invariante de doble-check**: cuando llega el callback VRF, verificar `duel.status === ACTIVE` en worker Y en contrato. El contrato hace el guard final; el worker es defensa en profundidad (evita enviar txs inútiles).

---

### 4. Operator Transaction (off-chain worker)

Implementación real: `packages/shared/src/types/operator-transaction-machine.ts`.

```
PENDING_NONCE → SIGNED → BROADCAST → MINING → CONFIRMED
                                             ↘ FAILED (revert o timeout)
```

| Transition | Trigger | Guard |
|---|---|---|
| `PENDING_NONCE → SIGNED` | Nonce adquirido de queue | `nonce == expectedNonce` |
| `SIGNED → BROADCAST` | `eth_sendRawTransaction` enviado | Sin gas limit revert previo |
| `BROADCAST → MINING` | Tx en mempool (`tx_hash` conocido`) | `txHash != null` |
| `MINING → CONFIRMED` | Bloque con tx minado, N confirms | `receipt.status == 1 && confirmations >= MIN_CONFIRMS` |
| `MINING → FAILED` | Revert o timeout de mining | `receipt.status == 0` ó timeout |

**Nonce queue**: un worker por chain, cola serializada. Nunca reutilizar nonce sin reset explícito.
**FAILED → retry**: depende de tipo de fallo. Revert de negocio → no retry. Timeout de red → retry con mismo nonce, incrementando gas.

Worker (Node.js) → XState. [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md) § Operator Tx.

---

### 5. Wallet UI

Implementación no existe aún en `packages/shared/`. Patrones documentados para futuro uso en `apps/web/src/wallet/`.

```
DISCONNECTED → CONNECTING → CONNECTED → APPROVING → APPROVE_CONFIRMED
                                                   → DEPOSITING → DEPOSITED
```

**Prerrequisito de flujo**: `APPROVE_CONFIRMED` es condición para `DEPOSITING`. No se puede depositar sin aprobación USDC confirmada on-chain (exact approval, no unlimited).

| Estado | Descripción |
|---|---|
| `DISCONNECTED` | Sin wallet |
| `CONNECTING` | Modal de conexión abierto |
| `CONNECTED` | Wallet conectada, saldo cargado |
| `APPROVING` | Tx de approve USDC en vuelo |
| `APPROVE_CONFIRMED` | Approve confirmado on-chain |
| `DEPOSITING` | Tx de deposit en vuelo |
| `DEPOSITED` | Saldo en vault confirmado |

**Implementación recomendada**: `useReducer` (7 estados pero lineales; no hierarchy ni delays). Transiciones reactivas a eventos WS + on-chain.

```typescript
// apps/web/src/wallet/use-wallet-machine.ts — NO EXISTE (aspiracional, ver nota al final de la sección)
type WalletState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' |
                   'APPROVING' | 'APPROVE_CONFIRMED' | 'DEPOSITING' | 'DEPOSITED'

type WalletEvent =
  | { type: 'CONNECT_REQUESTED' }
  | { type: 'CONNECTED'; address: string }
  | { type: 'APPROVE_SUBMITTED' }
  | { type: 'APPROVE_CONFIRMED' }
  | { type: 'DEPOSIT_SUBMITTED' }
  | { type: 'DEPOSIT_CONFIRMED' }
  | { type: 'DISCONNECT' }

const WALLET_TRANSITIONS: Record<WalletState, WalletState[]> = {
  DISCONNECTED:      ['CONNECTING'],
  CONNECTING:        ['CONNECTED', 'DISCONNECTED'],
  CONNECTED:         ['APPROVING', 'DISCONNECTED'],
  APPROVING:         ['APPROVE_CONFIRMED', 'CONNECTED'],
  APPROVE_CONFIRMED: ['DEPOSITING'],
  DEPOSITING:        ['DEPOSITED', 'APPROVE_CONFIRMED'],
  DEPOSITED:         ['DISCONNECTED'],
}
```

> Implementación aspiracional en `apps/web/src/wallet/use-wallet-machine.ts` — no existe aún. Usar como referencia cuando se implemente el wallet flow.

---

## Cross-Machine Invariants (implementadas)

Implementación real: `packages/shared/src/types/cross-machine-invariants.ts`.

Las relaciones entre machines son invariantes del dominio. Violarlas = bug crítico.

| Invariante | Descripción | Skill cross-ref |
|---|---|---|
| `IN_DUEL ⇒ inDuel[player] == true on-chain` | Player session `IN_DUEL` exige mapping on-chain activo | `defi-security` |
| `VRF_PENDING ⇒ VRF request REQUESTED/PENDING` | Si duel está en VRF_PENDING, hay exactamente 1 request activa | `idempotency-patterns` |
| `ACTIVE ⇒ operator tx CONFIRMED` | No existe duel ACTIVE sin tx minada y confirmada | `concurrency-patterns` |
| `DEPOSITING ⇒ APPROVE_CONFIRMED` | Wallet no puede depositar sin approve previo on-chain | `usdc-erc20-approval-flows` |
| `RESOLVED ⇒ DuelResolved event emitido` | Verification frontend debe recibir evento; sin él, timeout | `game-result-verification` |
| `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` | Invariante financiera global del vault | `defi-security` |

**Duel lifecycle invariant (defi-security cross-ref)**: el mapping `inDuel` en el contrato debe activarse al crear duelo y desactivarse al resolver/cancelar. Cualquier estado del worker que difiera = inconsistencia crítica. Reconciliar al startup reconstruyendo estado on-chain.

---

## XState v5 — Referencia Rápida

Solo cuando el árbol de decisión apunta a XState (worker, duel lifecycle complejo).

```typescript
import { setup, createActor, fromPromise } from 'xstate'

const vrfMachine = setup({
  types: {
    context: {} as { duelId: bigint; requestId: string | null; seed: bigint | null },
    events: {} as
      | { type: 'REQUEST_SENT'; requestId: string }
      | { type: 'CALLBACK_RECEIVED'; seed: bigint }
      | { type: 'TIMEOUT' },
  },
  guards: {
    duelIsActive: ({ context }) => context.duelId > 0n,
  },
  actions: {
    logFulfilled: ({ context, event, transitionMeta }) => {
      /* structured JSON log — transitionMeta: { from: 'pendingCallback', to: 'fulfilled' } */
    },
  },
}).createMachine({
  id: 'vrfRequest',
  initial: 'requested',
  context: { duelId: 0n, requestId: null, seed: null },
  states: {
    requested: {
      on: { REQUEST_SENT: { target: 'pendingCallback', actions: assign({ requestId: ({ event }) => event.requestId }) } },
    },
    pendingCallback: {
      after: { 30000: 'timedOut' },
      on: {
        CALLBACK_RECEIVED: {
          target: 'fulfilled',
          guard: 'duelIsActive',
          actions: [assign({ seed: ({ event }) => event.seed }), 'logFulfilled'],
        },
      },
    },
    fulfilled: { type: 'final' },
    timedOut:  { type: 'final' },
  },
})

const actor = createActor(vrfMachine, { input: { duelId: 1n } })
actor.start()
```

**APIs clave v5 (no usar equivalentes v4):**

| v5 correcto | v4 deprecated — NO usar |
|---|---|
| `createActor(machine)` | `interpret(machine)` |
| `guards: { name: fn }` en setup | `cond:` in transitions |
| `actors: { name: fromPromise(...) }` | `services:` |
| `setup().createMachine()` | `createMachine()` directamente |
| `actor.select(selector)` | `.subscribe()` manual |
| `setup.extend()` | Re-declarar máquina completa |

**TypeScript 6.0**: compatible con XState v5. CryptoDuels usa `"types": ["node"]` explicito y `"rootDir": "./src"` en tsconfigs, así que los defaults breaking (`types: []`, `rootDir: .`) no afectan. `[fuente](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/)`

**`setup()` — `meta` + `transitionMeta` (v5.33.0)**: `setup({ types: { meta, transitionMeta } })` permite tipar metadata de estado (`meta`) y de transición (`transitionMeta`) por separado. Cuando `transitionMeta` se omite, `meta` aplica a ambos. Ideal para logging granular por transición en duel lifecycle. `[fuente](https://github.com/statelyai/xstate/pull/5712)`

**Widen types para evitar unsafe-argument warnings (v5.33.1)**: `AnyStateNode`, `AnyStateNodeDefinition`, `AnyTransitionDefinition` se widen para evitar warnings de argumentos inseguros. No afecta funcionalidad, solo typing. `[fuente](https://github.com/statelyai/xstate/releases/tag/xstate@5.33.1)`

> **XState 6 alpha** (v6.0.0-alpha.70): Avanzado pero NO migrar aún. Breaking changes desde v5: **`ActorRefFromLogic` eliminado** (state keys dot escaping — `[fuente](https://stately.ai/blog/2024-02-02-migrating-machines-to-xstate-v5)`), **bare string transitions throw error** (antes se auto-convergien), **`invoke` requiere `input`** explícito (antes default `undefined`). Alpha key features:
> - **`xstate/fsm`** (`createFSM`, `createFSMActor`): FSM plana sin runtime actor completo. Relevant para wallet UI lineal o máquinas simples — alternativa ligera a `useReducer` con boilerplate mínimo. `[fuente](https://github.com/statelyai/xstate/releases)`
> - **`runLogic`**: Runtime operation para durable execution — cambia como hosts journal async actors. `[fuente](https://github.com/statelyai/xstate/releases)`
> - **Guards context-typed via Zod** (`schemas`): Guards y delays ahora typed desde schemas Zod. `[fuente](https://github.com/statelyai/xstate/releases)`
> - **`createMachineFromSCXML()`**: Importar SCXML → máquina XState. `[fuente](https://github.com/statelyai/xstate/releases)`
>
> **`@xstate/effect@1.0.0-alpha.9`**: Integracion oficial XState v6 con Effect-TS (Effect 4 STABLE released 2026-09-30). `Effect.runPromise(runLogic(machine))` como runner. `[fuente](https://github.com/statelyai/xstate/releases)`
>
> **Effect 4 STABLE** (2026-09-30): `@effect-ts/core` → nuevo package model. Migration tooling disponible. `[fuente](https://effect.website/blog/effect-v4beta-july-recap)`
>
> **Decision para CryptoDuels**: XState v5 se mantiene como ruta principal (worker, duel lifecycle, VRF, operator tx). Evaluar `xstate/fsm` como alternativa a `useReducer` para wallet UI lineal cuando alpha.49+ sea estable. La migración de actor ref serialization (`xstate$type`) será breaking si se persisten snapshots en Redis — verificar si CryptoDuels hace snapshot de máquinas.

---

## Testing

```typescript
// Vitest — off-chain transitions
describe('DuelStateMachine', () => {
  it.each([
    ['IDLE', 'MATCHED'],
    ['MATCHED', 'DEPOSITED_BOTH'],
    ['ACTIVE', 'VRF_PENDING'],
    ['VRF_PENDING', 'RESOLVED'],
    ['RESOLVED', 'CLAIMED'],
  ] as const)('%s → %s es válida', (from, to) => {
    expect(() => DuelStateMachine.validate(from, to)).not.toThrow()
  })

  it.each([
    ['IDLE', 'RESOLVED'],      // salto ilegal
    ['RESOLVED', 'ACTIVE'],    // estado terminal
    ['CLAIMED', 'MATCHED'],    // estado terminal
  ] as const)('%s → %s lanza InvalidTransitionError', (from, to) => {
    expect(() => DuelStateMachine.validate(from, to)).toThrow(InvalidTransitionError)
  })
})
```

**Propiedad clave a testear**: cada estado debe ser alcanzable (no orphan states) y tener al menos un predecesor — excepto el estado inicial.

---

## Principios

1. **Contract es ley**: on-chain es la fuente de verdad. Worker espeja, no decide.
2. **Guards puros**: sin I/O, sin side effects. Solo booleanos.
3. **Side effects al final**: confirm on-chain → side effects. Nunca al revés.
4. **Side effects idempotentes**: seguro ejecutar 2 veces (VRF callbacks duplicados).
5. **Errores tipados**: `InvalidTransitionError(from, to)`, no `Error` genérico.
6. **Sin orphan states**: todo estado alcanzable y con salida (o `[]` terminal explícito).
7. **Invariants documentados**: cross-machine constraints como contrato del sistema.
8. **VRF guard doble**: worker filtra + contrato hace el guard final en `_fulfillRandomSeed`.

---

## Anti-Patrones

```typescript
// MAL: if/else anidados para validar transiciones
if (status === 'ACTIVE' && next === 'RESOLVED') { ... }
// BIEN: transition map declarativo + makeStateMachine()

// MAL: side effects dentro de la validación de transición
// BIEN: validar → confirmar on-chain → ejecutar side effects

// MAL: boolean flags en lugar de estados explícitos
duel.isActive = true; duel.isResolved = true  // estado inválido: ambos true
// BIEN: un campo `status` con enum

// MAL: worker decide ganador sin VRF callback on-chain
// BIEN: VRF_PENDING → esperar _fulfillRandomSeed → RESOLVED

// MAL: depositar USDC sin approve previo
// BIEN: APPROVE_CONFIRMED es prerequisito de DEPOSITING (invariante wallet)

// MAL: revert en duplicate VRF callback
// BIEN: if (duel.status != ACTIVE) return;  — idempotente, ahorra gas
```

---

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/cryptoduels-machines.md` | TypeScript completo (5 machines): types, guards, side effects, diagramas Mermaid | Implementar cualquiera de las 5 machines |
| `docs/product/SPEC.md` | Spec completa de duelos y flujos | Implementar flujos de negocio |
| `docs/product/GAMES.md` | Lógica de juegos (seed → resultado) | Implementar GameResolver |
| `contracts/contracts/CryptoDuelsVault.sol` | Implementación on-chain | Extender contrato |
| `packages/shared/src/types/duel-state-machine.ts` | DUEL_TRANSITIONS + makeStateMachine + InvalidTransitionError (5 states) | Usar transiciones off-chain |
| `packages/shared/src/types/duel.ts` | DuelStatus enum (5 states, EXPIRED: 4) + GameType enum | Referencia de estados on-chain |
| `packages/shared/src/types/vrf-request-machine.ts` | VRF Request machine (4 states) | Worker VRF coordination |
| `packages/shared/src/types/operator-transaction-machine.ts` | Operator Tx machine (6 states) | Worker nonce queue |
| `packages/shared/src/types/cross-machine-invariants.ts` | 6 invariantes enforced (Object.freeze) | Validación cross-domain |

## Cross-References de Skills

| Necesidad | Skill |
|-----------|-------|
| Idempotencia en transiciones (VRF duplicates) | `idempotency-patterns` |
| Errores tipados por transición inválida | `error-handling-patterns` |
| Mutex por jugador en worker | `concurrency-patterns` |
| Side effects vía eventos on-chain confirmados | `event-driven-architecture` |
| Escuchar DuelCreated / DuelResolved | `on-chain-event-listener` |
| Saga para flujos multi-step | `saga-orchestration` |
| Verification state machine (frontend) | `game-result-verification` |
| Matchmaking queue engine (Redis, pairing) | `matchmaking-engine` |
| USDC approve → deposit flow | `usdc-erc20-approval-flows` |
| inDuel mapping invariant | `defi-security` |
