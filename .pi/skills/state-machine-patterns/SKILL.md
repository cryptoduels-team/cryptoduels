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
verified: 2026-12-01
---

> Verificado: 2026-12-01 (XState `5.33.4` sigue siendo la última stable en npm — repo pin `"xstate": "^5.33.4"` (`apps/worker/package.json:51`), sin salto de versión pendiente (`https://registry.npmjs.org/xstate/latest`). `6.0.0-beta.7` (2026-11-30) es pre-release: **NO migrar**, tabla abajo; sin deprecation ni EOL de v5 anunciado (`https://github.com/statelyai/xstate/releases`). Effect pin `4.1.4` (`apps/worker/package.json:43`) vs latest `4.1.7` (2026-11-27) — mismo major, ver § Effect. State machines implementadas en `packages/shared/src/types/` (duel-state-machine.ts, vrf-request-machine.ts, operator-transaction-machine.ts, player-session-machine.ts) y la versión XState viva del worker en `apps/worker/src/vrf/vrf-request-machine.ts`.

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
| `PENDING_CALLBACK → FULFILLED` | `_fulfillRandomSeed` llamado | `duelStatus !== 'RESOLVED'` (ACTIVE/VRF_PENDING/CANCELLED pasan; un callback tardío sobre CANCELLED sí resuelve) |
| `PENDING_CALLBACK → TIMED_OUT` | Evento `TIMEOUT { nowMs }` del reaper de bloques | `event.nowMs - context.requestedAtMs > vrfTimeoutMs` |

**Invariante de doble-check**: el contrato hace el guard final (`duel.status != ACTIVE → return`); el worker filtra antes para no enviar txs inútiles. Ojo: el guard del worker **no** copia literalmente el del contrato — solo `RESOLVED` bloquea, porque on-chain manda (un callback tardío sobre un duelo `CANCELLED` igualmente resuelve). Ver `apps/worker/src/vrf/vrf-request-machine.ts:126-148`.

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
// apps/worker/src/vrf/vrf-request-machine.ts — patrón real del repo (no el `after:` de los ejemplos genéricos)
import { assign, createActor, setup } from 'xstate'

interface VrfCtx {
  duelId: bigint
  requestId: `0x${string}` | null
  requestedAtMs: number
  vrfTimeoutMs: number
  duelStatus: 'ACTIVE' | 'VRF_PENDING' | 'RESOLVED' | 'CANCELLED'
  seed: bigint | null
}

type VrfEvent =
  | { type: 'REQUEST_SENT'; requestId: `0x${string}` }
  | { type: 'CALLBACK_RECEIVED'; seed: bigint }
  | { type: 'TIMEOUT'; nowMs: number }          // reloj obligatorio, no opcional
  | { type: 'STATUS_CHANGED'; status: VrfCtx['duelStatus'] }

const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}` // bytes32(0)

// v5: `createActor(machine, { context })` NO sobreescribe el context horneado en
// `.createMachine()`. Se pasa `input` y la factory lee `init.input` (nota del repo).
// biome-ignore lint/suspicious/noExplicitAny: init wrapper de XState v5
const buildContext = (init: any): VrfCtx => {
  const input = (init.input ?? {}) as { duelId: bigint; requestedAtMs?: number; vrfTimeoutMs?: number }
  return {
    duelId: input.duelId,
    requestId: null,
    requestedAtMs: input.requestedAtMs ?? 0,
    vrfTimeoutMs: input.vrfTimeoutMs ?? 30_000,
    duelStatus: 'ACTIVE',
    seed: null,
  }
}

const vrfMachine = setup({
  types: {} as { context: VrfCtx; events: VrfEvent },
  guards: {
    requestIdValid: ({ event }) => event.type === 'REQUEST_SENT' && event.requestId !== ZERO_BYTES32,
    duelStillActive: ({ context }) => context.duelStatus !== 'RESOLVED',
    // Tiempo SIEMPRE desde el evento: el reaper multipropósito (bloques) lo inyecta.
    callbackTimedOut: ({ context, event }) =>
      event.type === 'TIMEOUT' && event.nowMs - context.requestedAtMs > context.vrfTimeoutMs,
  },
  actions: {
    assignRequestId: assign(({ event }) => (event.type === 'REQUEST_SENT' ? { requestId: event.requestId } : {})),
    assignSeed: assign(({ event }) => (event.type === 'CALLBACK_RECEIVED' ? { seed: event.seed } : {})),
    assignDuelStatus: assign(({ event }) => (event.type === 'STATUS_CHANGED' ? { duelStatus: event.status } : {})),
  },
}).createMachine({
  id: 'vrfRequest',
  initial: 'REQUESTED',
  context: buildContext,                    // ← factory, no objeto literal
  states: {
    REQUESTED: {
      on: {
        REQUEST_SENT: { target: 'PENDING_CALLBACK', guard: 'requestIdValid', actions: 'assignRequestId' },
        STATUS_CHANGED: { actions: 'assignDuelStatus' },
      },
    },
    PENDING_CALLBACK: {
      on: {
        CALLBACK_RECEIVED: { target: 'FULFILLED', guard: 'duelStillActive', actions: 'assignSeed' },
        TIMEOUT: { target: 'TIMED_OUT', guard: 'callbackTimedOut' },
        STATUS_CHANGED: { actions: 'assignDuelStatus' },
      },
    },
    FULFILLED: { type: 'final' },
    TIMED_OUT: { type: 'final' },
  },
})

const actor = createActor(vrfMachine, { input: { duelId: 1n, requestedAtMs: blockTimeMs } }) // blockTimeMs = block.timestamp del reaper
actor.start()
```

**Tres desviaciones deliberadas respecto a los ejemplos de `after` — y por qué:**

1. **Sin `after: { 30000: 'timedOut' }`.** `after` crea un timer vivo por actor: no sobrevive a un restart/redeploy del worker y produce snapshots distintos en cada tick, inutilizándolos para tests deterministas. En su lugar, un reaper multipropósito basado en bloques encola `TIMEOUT { nowMs }`.
   *Carga*: con N requests VRF abiertos, `after` son N timers de heap que hay que reconstruir tras cada deploy; un solo tick de reaper por bloque es O(1) en timers y sobrevive al restart. El reloj sale de `block.timestamp`, la única fuente que el contrato también usa (`_fulfillRandomSeed`).
2. **Estado del duelo llega por evento (`STATUS_CHANGED`), nunca por lectura del store.** Si el guard leyera el store, la máquina deja de ser pura y no es testeable por tick.
3. **Contexto por `input` + factory**, como arriba — sin esto `duelId` se queda en `0n` y el guard rechaza el callback en silencio.

> `nowMs` es **requerido** en `TIMEOUT` (garantía de tipo, no runtime): un default `0` da delta negativo y el timeout nunca dispara — VRF colgado hasta el `cancelDuel` manual.

Cierra el ciclo con [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md) § VRF Request: los guards de referencia usaban `Date.now()` dentro del guard; la implementación real los sustituye por reloj inyectable.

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

**`assertEvent` con genéricos (v5.33.4, 2026-11-07)**: `assertEvent` también estrecha el tipo cuando el evento está detrás de un parámetro genérico (`function f<TEvent extends SomeEventUnion>(event: TEvent)`), cuando `type` es unión de literales (`{ type: 'a' | 'b' }`), y conserva el prefijo desnudo en wildcards parciales. Antes compilaba pero todo acceso a propiedad posterior fallaba con "Property does not exist". Aplica a cualquier helper genérico del worker que estreche por `event.type`. `[fuente](https://github.com/statelyai/xstate/releases/tag/xstate%405.33.4)`

> **Seguridad**: cero security advisories publicados para `xstate` en el ecosistema npm (consulta 2026-11-24). No hay CVE de runtime que justifique un upgrade de emergencia fuera del pin. `[fuente](https://api.github.com/advisories?ecosystem=npm&affects=xstate)`

> **XState 6 beta** (`6.0.0-beta.7`, 2026-11-30): beta abierta, **NO migrar**. Sin deprecation ni EOL de v5 anunciado; según el criterio de adopción del repo, una beta no entra: `5.33.x` sigue siendo la ruta principal (worker, duel lifecycle, VRF, operator tx). `[fuente](https://github.com/statelyai/xstate/releases)`
>
> **Cambio de semántica a vigilar (beta.5, SCXML)**: una transición entre regiones `parallel` ahora **salida y re-entra el estado `parallel` común** (alineación SCXML). **Impacto CryptoDuels: hoy NINGUNA máquina del repo usa `type: 'parallel'`** (verificado 2026-11-24 contra `apps/worker/src` y `packages/shared/src`), por lo que no es breaking inmediato — pero si el duel lifecycle crece con regiones paralelas (p. ej. VRF y timeout en paralelo), este es el cambio que invalida la migración: el evento inter-región reiniciaría ambas regiones. `[fuente](https://github.com/statelyai/xstate/releases)`
>
> **`xstate/fsm` (beta.3)**: los targets en `on`/`always` pasan a exigir objeto — consistente con la prohibición de targets de string en FSM ya anotada abajo. `[fuente](https://github.com/statelyai/xstate/releases)`
>
> Modelo inline-function: los action creators `assign`, `raise`, `sendTo`, `spawnChild` ya no existen en v6; los targets de string del FSM quedan prohibidos (`[fuente](https://github.com/statelyai/xstate/releases/tag/xstate%406.0.0-beta.1)`). Existe `@xstate/codemod` (`0.1.0-beta.3`, 2026-11-15) para la migración futura — **no** lo ejecutes mientras sea beta (`[fuente](https://registry.npmjs.org/@xstate/codemod)`).
>
> | v5 existente | v6 beta cambio | Impacto CryptoDuels |
> |---|---|---|
> | `createMachine(..., { implementations })` | Segunda arg eliminada | Usar `setup()` o `machine.provide()` |
> | `xstate.done.actor.<id>` events | Genérico `xstate.done.actor` con payload filter | Cambiar listeners de actor |
> | `snapshot._nodes` | `snapshot.nodes` | **Si se persisten snapshots en Redis → breaking** |
> | `systemId` | `registryKey` | **Si se serializa en snapshots → breaking** |
> | Campos serializados con prefijo `$`/`_` (`$actor`) | Renombrados (`'@actor'`) porque Mongo/Convex los rechazan | **Si guardas `JSON.stringify(snapshot)` en Redis → migrar claves** (`[fuente](https://github.com/statelyai/xstate/releases/tag/xstate%406.0.0-beta.2)`) |
> | `fromPromise(...)` | `createAsyncLogic(...)` | Refactorizar async actors |
> | `@xstate/inspect` | Inline option en `setup()` | Remover import |
> | `tsTypes: []` (typegen) | `schemas` (Zod/Standard Schema) | Cambiar config; Zod 4 ya cubre esto (`zod-4`) |
> | `@xstate/immer` | Eliminado | Remover si se usa |
>
> **`@xstate/effect` 1.0.0-beta.3**: integración oficial de actors XState + Effect (`causeFromError` para inspeccionar fallos de actor tipados) — beta, no adoptar; solo señal de futuro para la frontera XState→Effect de este skill. `[fuente](https://github.com/statelyai/xstate/releases)`
>
> **Snapshots en Redis — estado del repo**: hoy no se persisten snapshots XState en Redis (solo aserciones en memoria: `apps/worker/src/vrf/vrf-request-machine.test.ts:206`). Cuando se persistan para recuperar tras restart, tres campos cambian nombre en v6 (`snapshot.nodes`, `registryKey`, prefijos `$`/`_`). Las *durable executions* (`durable.checkpoint/restore`, incluye inbox de eventos) siguen en beta (`[fuente](https://github.com/statelyai/xstate/releases/tag/xstate%406.0.0-beta.2)`); la recuperación por replay de eventos on-chain (`duel-state-recovery`) cubre ese hueco hoy.
>
> **Decision para CryptoDuels**: XState v5 se mantiene como ruta principal (worker, duel lifecycle, VRF, operator tx). **No iniciar migración a v6** mientras esté en beta.

---

## Effect en el worker — frontera con las máquinas

La máquina decide; Effect ejecuta. `apps/worker/package.json:43` pina `"effect": "4.1.4"` (pin exacto); latest stable `4.1.7` (2026-11-27) — mismo major, sin migración pendiente (`[fuente](https://registry.npmjs.org/effect/latest)`).

| Regla | Por qué |
|---|---|
| Guards y `assign` puros: cero `Effect.runPromise`, cero `await` | Un guard con I/O rompe los tests por tick y las aserciones de snapshot |
| El actor recibe eventos; el worker convierte el `done`/estado terminal en un efecto (resolve, cancel, log) | El actor no conoce Redis, viem ni el store |
| I/O del efecto con `CircuitBreaker`/`Schedule` de `resilience-patterns` | RPC y Redis fallan; reintento con backoff, no dentro de la transición |
| Una sola capa por frontera (XState → Effect) | Dos orquestadores sobre el mismo flujo = doble resolución de duelo, fondos movidos dos veces |

**Effect 4.1.3 / 4.1.4** (mismo minor, adoptables sin refactor): 4.1.3 añade el tipo `Rational` y arregla proto pollution en `Schema`; 4.1.4 añade helpers `WorkloadIdentity`, `HttpApi.RedactedNames` y arregla el finalizer de interrupción de `TestClock` (afecta tests con reloj falso — relevante aquí, donde los timeouts son eventos de reloj inyectable). Único breaking de 4.1.4: la generación de schema OpenRouter exige campos nuevos en fixtures, limitado a tool schemas MCP/OpenAI/Anthropic — ninguna ruta del worker los usa. `[4.1.3](https://github.com/Effect-TS/effect/releases/tag/effect%404.1.3)` · `[4.1.4](https://github.com/Effect-TS/effect/releases/tag/effect%404.1.4)`

**Effect 4.1.5–4.1.7** (patches sobre el pin, sin breaking para 4.x): 4.1.7 (2026-11-27) arregla un `Pool.get` que podía colgar tras una adquisición fallida, cambia `ClusterCron` para que no reintente runs fallidas y reduce el bundle. Ninguna máquina del worker usa `Pool` ni `ClusterCron`; sin impacto en la frontera XState→Effect. `[releases](https://github.com/Effect-TS/effect/releases)`

**Advisories (consulta 2026-12-01)**: los tres advisories públicos de Effect (`GHSA-38f7-945m-qr2g` AsyncLocalStorage, `GHSA-chp3-j5qr-2vfr` cookie injection en `@effect/platform <0.97.1`, `GHSA-7589-6fvf-x4pw` ReDoS en `Schema.TemplateLiteral <=3.22.0`) **ninguno alcanza 4.1.4** — sin upgrade de emergencia. `[GHSA-38f7-945m-qr2g](https://github.com/advisories/GHSA-38f7-945m-qr2g)` · `[GHSA-chp3-j5qr-2vfr](https://github.com/advisories/GHSA-chp3-j5qr-2vfr)` · `[GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)`

**LTS**: la línea 4.x recibe bug fixes hasta septiembre 2029 (mínimo 3 años desde cualquier 5.0), así que la máquina puede quedarse en `4.1.x` sin presión de major. `[fuente](https://effect.website/blog/releases/effect/40)`

---

## Testing

```typescript
// packages/shared/src/types/duel-state-machine.test.ts — patrón real
import { DuelStatus } from './duel.js'
import { DuelStateMachine, InvalidTransitionError } from './duel-state-machine.js'

// DuelStateMachine está tipado como Record<DuelStatus, ...>: los argumentos son
// numéricos (0..4). Strings tipo 'IDLE'/'MATCHED' NO compilan aquí — esos son
// estados de orquestación off-chain (§ Player Session), no DuelStatus.

it.each([
  [DuelStatus.PENDING, DuelStatus.ACTIVE],
  [DuelStatus.PENDING, DuelStatus.CANCELLED],
  [DuelStatus.ACTIVE, DuelStatus.RESOLVED],
  [DuelStatus.ACTIVE, DuelStatus.EXPIRED],   // ADR-0021
])('%s → %s es válida', (from, to) => {
  expect(() => DuelStateMachine.validate(from, to)).not.toThrow()
})

it.each([
  [DuelStatus.PENDING, DuelStatus.RESOLVED],   // salto ilegal
  [DuelStatus.RESOLVED, DuelStatus.ACTIVE],    // terminal
  [DuelStatus.EXPIRED, DuelStatus.ACTIVE],     // terminal
])('%s → %s lanza InvalidTransitionError', (from, to) => {
  expect(() => DuelStateMachine.validate(from, to)).toThrow(InvalidTransitionError)
})
```

**XState — test por tick con reloj inyectable**: para la machine del worker, enviar `TIMEOUT { nowMs }` con un valor del test (no `vi.useFakeTimers()`) y asertar `actor.getSnapshot().value` contra `'FULFILLED'` / `'TIMED_OUT'`. Patrón vivo: `apps/worker/src/vrf/vrf-request-machine.test.ts:206`.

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
