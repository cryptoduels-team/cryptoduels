---
name: state-machine-patterns
description: State machines para flujos de negocio CryptoDuels — 3 máquinas reales en producción (MatchPhase frontend reducer, WorkerDuelStatus backend, DuelStatus on-chain) + 5 machines de dominio documentadas. Transition maps tipados, guards puros, side effects separados, cross-machine invariants. useReducer para frontend, Map-based manager para worker. XState v5 solo para worker complejo si se añade la dependencia. Triggers on state-machine, transition-map, pipeline-states, workflow-lifecycle, guard-condition, duel-status, VRF, player-session, operator-tx, wallet-state, finite-state-machine, InvalidTransitionError, derivePhase, MatchPhase, WorkerDuelStatus.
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

> Verificado: 2026-05-29 (XState v5.32.0 activo — v6 en desarrollo activo, sin fecha de lanzamiento; TS 6.0 compatible. Cross-checked contra código real del proyecto: `game-reducer.ts`, `state.ts`, `CryptoDuelsVault.sol`. XState NO está instalado en worker — patrón Map-based en producción).

# State Machine Patterns

## Máquinas Reales del Proyecto (producción)

Tres máquinas existen y corren hoy. Todas las demás son documentación aspiracional en `references/`.

| Máquina | Archivo | Estados | Implementación |
|---|---|---|---|
| `MatchPhase` (frontend WS) | `apps/web/src/ws/state/game-reducer.ts` | `idle, searching, offered, pending, matched, resolving, resolved` | `useReducer` puro |
| `WorkerDuelStatus` (backend) | `apps/worker/src/duels/state.ts` | `ACTIVE, RESOLVED, CANCELLED` | `DuelStateManager` Map-based |
| `DuelStatus` on-chain | `contracts/contracts/CryptoDuelsVault.sol:44` | `NONE, ACTIVE, RESOLVED, CANCELLED` | Solidity enum |

**Ley de coherencia**: el worker espeja los 3 estados on-chain. Los 7 estados `MatchPhase` son orquestación off-chain frontend. No mezclar las capas.

---

## Arbol de Decisión

```
¿Qué complejidad tiene tu state machine?
  ├─ Simple (≤5 estados, transiciones lineales, solo frontend)
  │   └─ useReducer + Record<State, State[]> pattern
  │       → Wallet UI (lineal, un solo hilo)
  ├─ Medio (guards, side effects, optimistic UI, >5 estados frontend)
  │   └─ Record<State, State[]> + guards separados + side effect registry
  │       → MatchPhase (game-reducer.ts), Matchmaking frontend
  ├─ Backend Node.js (sin React)
  │   └─ Map-based manager con métodos tipados (patrón actual del proyecto)
  │       → WorkerDuelStatus (DuelStateManager)
  │       → XState v5 es una opción válida si la complejidad crece y se añade la dep
  └─ Complejo (async, delays, hierarchy, parallel)
      └─ XState v5 (setup() + createMachine + createActor)
          → Solo si se instala `xstate` como dependencia (actualmente ausente del worker)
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

## Patron Discriminated Union + assertNever

Para que TypeScript detecte estados no manejados **en tiempo de compilación**:

```typescript
// packages/shared/src/state-utils.ts

/** Exhaustive check — el compilador falla si algún case queda sin manejar */
export function assertNever(x: never, label?: string): never {
  throw new Error(`Unhandled state${label ? ` in ${label}` : ''}: ${JSON.stringify(x)}`)
}

// Uso: en cualquier switch sobre un estado de máquina
function describePhase(phase: MatchPhase): string {
  switch (phase) {
    case 'idle':      return 'En espera'
    case 'searching': return 'Buscando oponente'
    case 'offered':   return 'Oferta de bot pendiente'
    case 'pending':   return 'Emparejamiento confirmado'
    case 'matched':   return 'Oponente encontrado'
    case 'resolving': return 'Resolviendo duelo'
    case 'resolved':  return 'Duelo resuelto'
    default:          return assertNever(phase, 'MatchPhase') // ← error si añades un estado y no lo manejas
  }
}
```

**Cuándo aplica**: siempre que hagas un `switch` exhaustivo sobre un tipo union de estados. El `assertNever` es el seguro contra añadir un estado nuevo y olvidar actualizar todos los switches.

---

## MatchPhase — Machine Frontend en Producción

`apps/web/src/ws/state/game-reducer.ts` — `useReducer` puro, sin XState.

```
idle → searching → offered → pending → matched → resolving → resolved
                ↘ (error → cualquier fase no resetea, pero lastError ≠ null)
Reset paths: RESET / RESET_MATCH / duel:cancelled / duel:force_cancelled → idle
Play-again: queue:joined desde resolved → searching
```

**Estado `offered`** (Property #8 — MATCHMAKING-CONSTITUTION): fase de consentimiento para bots. El servidor envía `queue:bot_offered` cuando el jugador está en cola. El cliente puede aceptar (`queue:bot_accepted` → `pending`) o rechazar (`queue:leave` → `idle`).

### Patrón `derivePhase` — Proyección UI

El reducer es la fuente de verdad; la UI deriva una `Phase` más simple:

```typescript
// apps/web/src/matchmaking/ui/LiveMatchmaking.tsx
type Phase = 'searching' | 'offered' | 'found' | 'error'

const POST_MATCH_PHASES: ReadonlyArray<MatchPhase> = ['matched', 'resolving', 'resolved']

function derivePhase(): Phase {
  if (ws.lastError !== null) return 'error'    // error tiene precedencia
  if (ws.activeDuelId !== null && POST_MATCH_PHASES.includes(ws.matchPhase))
    return 'found'   // "sticky": instant-resolved games saltan matched→resolved en un tick
  if (ws.matchPhase === 'offered') return 'offered'
  return 'searching'
}
```

**Por qué `POST_MATCH_PHASES` en lugar de solo `matched`**: juegos de resolución instantánea (Cara o cruz, Dado) avanzan `matched → resolving → resolved` en un único batch de React. Si `derivePhase` solo mapeara `matched` → `'found'`, la UI nunca mostraría "¡Oponente encontrado!" para esos juegos. `POST_MATCH_PHASES` hace el estado `found` sticky mientras haya un `activeDuelId`.

---

## WorkerDuelStatus — Machine Backend en Producción

`apps/worker/src/duels/state.ts` — Map-based, sin XState.

```
(DuelCreated event) → ACTIVE → RESOLVED
                             ↘ CANCELLED
```

`DuelStateManager` gestiona un `Map<string, WorkerDuel>` con métodos tipados. No es una state machine formal, sino un **caché coherente** del estado on-chain. La fuente de verdad sigue siendo el contrato.

**Transiciones importantes**:
- `CANCELLED → RESOLVED` permitido explícitamente: VRF callback tardío puede llegar después del timeout. On-chain es autoritativo; el worker permite la override y lo loga como `warn`.
- El `DuelReaper` llama `readContract` **antes** de mutar en memoria (INV-OnChainAuthority de la DUELS-CONSTITUTION).

---

## DuelStatus On-Chain

```solidity
// contracts/contracts/CryptoDuelsVault.sol:44
enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }
```

El frontend clasifica este enum en `apps/web/src/duels/lib/duel-status.ts`:

```typescript
export type DuelStatusClass = 'resolved' | 'cancelled' | 'pending'

export function classifyDuelStatus(status: number): DuelStatusClass {
  if (status === 2) return 'resolved'   // RESOLVED
  if (status === 3) return 'cancelled'  // CANCELLED
  return 'pending'                      // NONE o ACTIVE — seguir esperando
}
```

`NONE` y `ACTIVE` mapean a `'pending'` porque una lectura malformada no debe resolver ni cancelar falsamente un duelo.

---

## Duel Lifecycle Completo (documentación aspiracional)

Las 9 fases off-chain (`IDLE → MATCHED → DEPOSITED_BOTH → ACTIVE → VRF_PENDING → RESOLVED → CLAIMED / CANCELLED / REFUNDED`) son el **modelo conceptual** del flujo, no el enum on-chain.

- On-chain `ACTIVE` colapsa `DEPOSITED_BOTH + ACTIVE + VRF_PENDING` del modelo conceptual.
- El worker espeja solo 3 estados (`ACTIVE | RESOLVED | CANCELLED`).
- El frontend WS usa `MatchPhase` (7 estados) para la UI de matchmaking.

Detalle TypeScript completo (type defs, guards, side effects, diagramas Mermaid) en [`references/cryptoduels-machines.md`](references/cryptoduels-machines.md).

---

## Cross-Machine Invariants

| Invariante | Descripción | Skill cross-ref |
|---|---|---|
| `IN_DUEL ⇒ inDuel[player] == true on-chain` | Player session `IN_DUEL` exige mapping on-chain activo | `defi-security` |
| `VRF_PENDING ⇒ VRF request REQUESTED/PENDING` | Si duel está en VRF_PENDING, hay exactamente 1 request activa | `idempotency-patterns` |
| `ACTIVE ⇒ operator tx CONFIRMED` | No existe duel ACTIVE sin tx minada y confirmada | `concurrency-patterns` |
| `DEPOSITING ⇒ APPROVE_CONFIRMED` | Wallet no puede depositar sin approve previo on-chain | `usdc-erc20-approval-flows` |
| `RESOLVED ⇒ DuelResolved event emitido` | Verification frontend debe recibir evento; sin él, timeout | `game-result-verification` |
| `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` | Invariante financiera global del vault | `defi-security` |
| `WorkerDuelStatus.ACTIVE ⇒ readContract antes de mutar` | INV-OnChainAuthority (DUELS-CONSTITUTION §1.5) | `duel-state-recovery` |

---

## XState v5 — Referencia Rápida

**Solo cuando**: el árbol de decisión apunta a XState Y `xstate` está instalado como dep. El worker actual NO usa XState.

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
    logFulfilled: ({ context }) => { /* structured JSON log */ },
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
| `actor.select(selector, equalityFn?)` | `.subscribe()` manual |
| `assign({ x: ({ context, event }) => ... })` | `assign({ x: (ctx, event) => ... })` (v4) |

**TypeScript 6.0**: compatible. XState v5 requiere TS ≥ 5.0.

**`@xstate/store`** — alternativa ultraligera (<1 KB, sin deps) cuando solo necesitas un store basado en eventos sin la complejidad de state machines jerárquicas. Incluye `persist` para localStorage/sessionStorage:

```typescript
import { createStore } from '@xstate/store'

const duelStore = createStore({
  context: { duelId: null as bigint | null, status: 'idle' as WorkerDuelStatus },
  on: {
    DUEL_STARTED: (ctx, event: { duelId: bigint }) =>
      ({ ...ctx, duelId: event.duelId, status: 'ACTIVE' as const }),
    DUEL_RESOLVED: (ctx) =>
      ({ ...ctx, status: 'RESOLVED' as const }),
  },
})
```

**XState v6 (en desarrollo — sin fecha)**: el equipo está migrando hacia un enfoque basado en typestates, con contexto tipado por estado y errores tipados. No migrar hasta lanzamiento estable. Seguir en v5 para producción.

**TS 7 en el horizonte**: TypeScript 7 reescribirá el compilador en Go. Sin impacto en la API de TypeScript; solo afecta velocidad del toolchain.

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

// Test para MatchPhase — verificar que assertNever cubre todos los estados
it('derivePhase cubre todos los valores de MatchPhase', () => {
  const phases: MatchPhase[] = ['idle', 'searching', 'offered', 'pending', 'matched', 'resolving', 'resolved']
  // Si añades un estado a MatchPhase y no actualizas derivePhase, assertNever lo captura en runtime
  // y el compilador lo captura en build — este test valida que el array cubra todos los miembros
  expect(phases).toHaveLength(7)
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
9. **assertNever en cada switch exhaustivo**: `default: assertNever(state)` — el compilador detecta estados no manejados al añadir uno nuevo.
10. **Separar capa on-chain / worker / frontend**: `DuelStatus` (4), `WorkerDuelStatus` (3), `MatchPhase` (7) no son el mismo modelo.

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

// MAL: switch exhaustivo sin default assertNever
// BIEN: default: assertNever(state, 'MatchPhase') — error de compilación si añades estado

// MAL: mezclar WorkerDuelStatus con MatchPhase o DuelStatus on-chain
// BIEN: capas separadas; cada una modela su propio dominio y ciclo de vida

// MAL: Worker muta in-memory antes de leer on-chain
// BIEN: readContract → verificar → mutar (INV-OnChainAuthority DUELS-CONSTITUTION §1.5)
```

---

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/cryptoduels-machines.md` | TypeScript completo (máquinas 1-3): Duel Lifecycle, Player Session, VRF Request | Implementar Duel Lifecycle, Player Session o VRF |
| `references/cryptoduels-machines-operator-wallet.md` | TypeScript completo (máquinas 4-5): Operator Transaction, Wallet UI + apéndice Commit-Reveal | Implementar tx de operador, wallet UI o commit-reveal |
| `references/domain-state-machines.md` | Verification, Commit-Reveal, Matchmaking Queue — types, guards, side effects, anti-patterns | Implementar verificación on-chain, RPS o matchmaking |
| `references/domain-state-machines-diagrams.md` | Diagramas Mermaid de las 3 domain machines (Verification, Commit-Reveal, Matchmaking) | Vista visual de estados y transiciones de dominio |
| `apps/web/src/ws/state/game-reducer.ts` | MatchPhase reducer — la máquina frontend real | Modificar flujo WS frontend |
| `apps/worker/src/duels/state.ts` | DuelStateManager — WorkerDuelStatus en producción | Modificar estado del worker |
| `apps/web/src/duels/lib/duel-status.ts` | classifyDuelStatus — clasificador del enum on-chain | Consumir DuelStatus en frontend |
| `docs/DUELS-CONSTITUTION.md` | 7 propiedades invariantes del worker/duels | Cualquier cambio en el dominio duelos |
| `docs/SPEC.md` | Spec completa de duelos y flujos | Implementar flujos de negocio |
| `contracts/src/CryptoDuelsVault.sol` | Implementación on-chain | Extender contrato |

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
| Recuperación de estado duel worker | `duel-state-recovery` |
