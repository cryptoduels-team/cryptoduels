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

> Verificado: 2026-05-15 (XState v5.x activo — sin v6; TypeScript 6.0 compatible. Context7 sin cuota; verificado vía stately.ai docs + GitHub changelog + WebSearch)

# State Machine Patterns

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
// packages/shared/src/duel-status.ts
export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  [DuelStatus.IDLE]:           [DuelStatus.MATCHED],
  [DuelStatus.MATCHED]:        [DuelStatus.DEPOSITED_BOTH, DuelStatus.CANCELLED],
  [DuelStatus.DEPOSITED_BOTH]: [DuelStatus.ACTIVE, DuelStatus.REFUNDED],
  [DuelStatus.ACTIVE]:         [DuelStatus.VRF_PENDING, DuelStatus.CANCELLED],
  [DuelStatus.VRF_PENDING]:    [DuelStatus.RESOLVED],
  [DuelStatus.RESOLVED]:       [DuelStatus.CLAIMED],
  [DuelStatus.CLAIMED]:        [],  // terminal
  [DuelStatus.CANCELLED]:      [],  // terminal
  [DuelStatus.REFUNDED]:       [],  // terminal
}
```

**Helper universal** (misma interfaz para todas las machines):

```typescript
export class InvalidTransitionError extends Error {
  constructor(from: string, to: string) {
    super(`Invalid transition: ${from} → ${to}`)
  }
}

export function makeStateMachine<S extends string>(
  transitions: Record<S, S[]>
) {
  return {
    validate(current: S, next: S): void {
      if (!transitions[current].includes(next)) {
        throw new InvalidTransitionError(current, next)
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
```

---

## 5 Domain State Machines de CryptoDuels

Detalle TypeScript completo (type defs, guards, side effects, anti-patrones, diagramas Mermaid) en [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md).

### 1. Duel Lifecycle

```
IDLE → MATCHED → DEPOSITED_BOTH → ACTIVE → VRF_PENDING → RESOLVED → CLAIMED
                              ↘ REFUNDED              ↘ CANCELLED
```

| Transition | Trigger | Guard on-chain |
|---|---|---|
| `IDLE → MATCHED` | Matchmaking pair found | `!inDuel[p1] && !inDuel[p2]`, balance >= tier |
| `MATCHED → DEPOSITED_BOTH` | Ambos depositan USDC | `escrow[duelId] == tier * 2` |
| `DEPOSITED_BOTH → ACTIVE` | Operator llama `startDuel` | `duel.status == DEPOSITED_BOTH` |
| `ACTIVE → VRF_PENDING` | Operator solicita VRF seed | `duel.status == ACTIVE` |
| `VRF_PENDING → RESOLVED` | `_fulfillRandomSeed` callback | `duel.status == ACTIVE` ← guard clave |
| `RESOLVED → CLAIMED` | Winner llama `claimPrize` | `duel.winner == msg.sender` |
| `ACTIVE/DEPOSITED_BOTH → CANCELLED` | Timeout o cancelación | Bloque actual >= `duel.createdBlock + TIMEOUT_BLOCKS` |
| `MATCHED/DEPOSITED_BOTH → REFUNDED` | Cancelación antes de ACTIVE | Un depósito falta, timeout |

**VRF late/duplicate callback — silent return, NOT revert:**

```solidity
function _fulfillRandomSeed(bytes32 reqId, uint256 seed) internal override {
    Duel storage duel = duels[vrfRequestToDuel[reqId]];
    if (duel.status != DuelStatus.ACTIVE) return; // idempotente: no revert
    duel.status = DuelStatus.VRF_PENDING;
    // ... resolver juego, distribuir premio, emitir DuelResolved
}
```

> Por qué `return` y no `revert`: revert desperdicia gas + genera ruido en monitoring para callbacks duplicados normales. El `if` guard hace el callback idempotente.

**On-chain (subconjunto canónico)** — el enum de Solidity mapea a 4 estados:

```solidity
enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }
```

Los 9 estados del lifecycle completo son orquestación off-chain. On-chain `ACTIVE` = `DEPOSITED_BOTH + ACTIVE + VRF_PENDING` colapsados. Worker espeja el estado completo.

---

### 2. Player Session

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

**Invariante**: `IN_DUEL` ⇒ `inDuel[player] == true` on-chain. Guard obligatorio en worker antes de permitir transición.

Worker (Node.js) → usar XState. [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md) § Player Session.

---

### 3. VRF Request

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

### 4. Operator Transaction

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
// apps/web/src/wallet/use-wallet-machine.ts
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

> Si el flujo crece (ej. re-approval, multi-tier, cadenas de txs), migrar a XState.

---

## Cross-Machine Invariants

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
    logFulfilled: ({ context }) => {
      /* structured JSON log */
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
| `guards: { name: fn }` en setup | `cond:` en transitions |
| `actors: { name: fromPromise(...) }` | `services:` |
| `setup().createMachine()` | `createMachine()` directamente |
| `actor.select(selector)` | `.subscribe()` manual |
| `setup.extend()` | Re-declarar máquina completa |

**TypeScript 6.0**: compatible. XState v5 requiere TS ≥ 5.0.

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
| `docs/SPEC.md` | Spec completa de duelos y flujos | Implementar flujos de negocio |
| `docs/GAMES.md` | Lógica de juegos (seed → resultado) | Implementar GameResolver |
| `contracts/src/CryptoDuelsVault.sol` | Implementación on-chain | Extender contrato |
| `packages/shared/src/duel-status.ts` | Enum y transition map compartido | Usar en worker/frontend |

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
| Commit-reveal pattern (post-MVP) | `commit-reveal-games` |
| USDC approve → deposit flow | `usdc-erc20-approval-flows` |
| inDuel mapping invariant | `defi-security` |
