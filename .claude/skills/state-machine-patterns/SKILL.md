---
name: state-machine-patterns
description: State machines para flujos de negocio con transition maps, guards, side effects, y testing. Patron CryptoDuels (Record<DuelStatus, DuelStatus[]>) como primary, XState como alternativa para statecharts complejos. Use when implementing pipeline transitions, workflow states, lifecycle management, or validating state changes. Triggers on state-machine, transition-map, pipeline-states, workflow-lifecycle, guard-condition, side-effect-on-transition, state-validation, DuelStateMachine, duel-status, finite-state-machine.
trigger: "cuando implementes state machines, transition maps, guards, o lifecycle management"
scope: shared
auto_invoke:
  - "implementar state machine"
  - "disenar transition maps"
  - "validar cambios de estado"
  - "gestionar lifecycle de duelos"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-03-18

# State Machine Patterns

## Contexto CryptoDuels

CryptoDuels usa state machines para el ciclo de vida de duelos:

```
Duel: NONE → ACTIVE (createDuel) → RESOLVED (VRF callback) or CANCELLED (cancelDuel/timeout)
```

**Implementacion**: On-chain como `DuelStatus` enum en Solidity + off-chain mirror en el worker para WebSocket state.

**Documentacion completa**: `docs/SPEC.md`, `docs/GAMES.md`

## Arbol de Decision

```
¿Que complejidad tiene tu state machine?
  ├─ Simple (< 5 estados, transiciones lineales)
  │   └─ Record<DuelStatus, DuelStatus[]> + objeto helper (patron CryptoDuels) ✓
  ├─ Medio (guards, side effects, parallel states)
  │   └─ Record + guards separados + side effect registry
  └─ Complejo (hierarchical, history, delayed, visual editor)
      └─ XState v5 (setup + createMachine)
```

**Recomendacion CryptoDuels**: Record patron. On-chain el status check es nativo. Off-chain el worker lo espeja.

## Patron 1: Transition Map (CryptoDuels — Primary)

### On-chain: DuelStatus enum (Solidity)

```solidity
// contracts/src/CryptoDuelsVault.sol
enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }

// La transicion se valida implicitamente:
// - createDuel: requiere slot vacio (status == NONE por defecto)
// - _fulfillRandomSeed: requiere duel.status == ACTIVE
// - cancelDuel: requiere duel.status == ACTIVE + timeout elapsed
```

### Off-chain: Transition map (TypeScript)

```typescript
// packages/shared/src/duel-status.ts
export enum DuelStatus {
  NONE = 0,
  ACTIVE = 1,
  RESOLVED = 2,
  CANCELLED = 3,
}

export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  [DuelStatus.NONE]: [DuelStatus.ACTIVE],
  [DuelStatus.ACTIVE]: [DuelStatus.RESOLVED, DuelStatus.CANCELLED],
  [DuelStatus.RESOLVED]: [], // terminal
  [DuelStatus.CANCELLED]: [], // terminal
}
```

**Propiedades clave**:
- Cada estado lista explicitamente sus destinos validos
- `[]` = estado terminal (RESOLVED, CANCELLED)
- El mapa es la fuente de verdad off-chain — on-chain la validacion es nativa via require/if checks

### State Machine Object

```typescript
// packages/shared/src/duel-state-machine.ts
import { DuelStatus, DUEL_TRANSITIONS } from './duel-status'

export class InvalidTransitionError extends Error {
  constructor(from: DuelStatus, to: DuelStatus) {
    super(`Invalid transition: ${DuelStatus[from]} → ${DuelStatus[to]}`)
  }
}

export const DuelStateMachine = {
  validateTransition(current: DuelStatus, next: DuelStatus): void {
    const allowed = DUEL_TRANSITIONS[current]
    if (!allowed.includes(next)) {
      throw new InvalidTransitionError(current, next)
    }
  },

  getAllowedTransitions(current: DuelStatus): DuelStatus[] {
    return [...DUEL_TRANSITIONS[current]]
  },

  isTerminal(status: DuelStatus): boolean {
    return DUEL_TRANSITIONS[status].length === 0
  },

  requiresPrizeDistribution(current: DuelStatus, next: DuelStatus): boolean {
    return current === DuelStatus.ACTIVE && next === DuelStatus.RESOLVED
  },

  requiresRefund(current: DuelStatus, next: DuelStatus): boolean {
    return current === DuelStatus.ACTIVE && next === DuelStatus.CANCELLED
  },

  canCancel(status: DuelStatus, createdBlock: bigint, currentBlock: bigint, timeoutBlocks: bigint): boolean {
    return status === DuelStatus.ACTIVE && (currentBlock - createdBlock) >= timeoutBlocks
  },
}
```

### Side Effect Registry

Separar la decision (transition map) de los efectos (side effects):

```typescript
type TransitionSideEffect = (duelId: bigint, ctx: { winner?: string }) => Promise<void>

const SIDE_EFFECTS: Record<string, TransitionSideEffect> = {
  'ACTIVE_RESOLVED': async (duelId, ctx) => {
    await notifyPlayers(duelId, 'duel_resolved', { winner: ctx.winner })
    await updateLeaderboard(duelId)
  },
  'ACTIVE_CANCELLED': async (duelId, ctx) => {
    await notifyPlayers(duelId, 'duel_cancelled', {})
  },
}

async function handleDuelEvent(duelId: bigint, prevStatus: DuelStatus, newStatus: DuelStatus, ctx: Record<string, unknown>) {
  // 1. Validar
  DuelStateMachine.validateTransition(prevStatus, newStatus)
  // 2. El cambio de estado ya ocurrio on-chain
  // 3. Side effects (DESPUES del cambio on-chain)
  const key = `${DuelStatus[prevStatus]}_${DuelStatus[newStatus]}`
  const effect = SIDE_EFFECTS[key]
  if (effect) await effect(duelId, ctx)
}
```

**Orden critico**: On-chain state change → Confirm tx → Side Effects. Nunca ejecutar side effects antes de confirmacion on-chain.

## Patron 2: XState v5 (Alternativa para complejidad alta)

Solo si necesitas hierarchical states, parallel regions, delays, o visual editor.

```typescript
import { setup } from 'xstate'

const duelMachine = setup({
  types: {
    context: {} as { duelId: bigint; player1: string; player2: string; winner?: string },
    events: {} as
      | { type: 'VRF_CALLBACK'; seed: bigint }
      | { type: 'CANCEL'; reason: string }
      | { type: 'TIMEOUT' },
  },
  guards: {
    timeoutElapsed: () => true,
  },
  actions: {
    distributePrize: () => {},
    refundPlayers: () => {},
    notifyPlayers: () => {},
  },
}).createMachine({
  id: 'duel',
  initial: 'active',
  states: {
    active: {
      on: {
        VRF_CALLBACK: { target: 'resolved', actions: ['distributePrize', 'notifyPlayers'] },
        CANCEL: { target: 'cancelled', actions: ['refundPlayers', 'notifyPlayers'] },
        TIMEOUT: { target: 'cancelled', guard: 'timeoutElapsed', actions: ['refundPlayers'] },
      },
    },
    resolved: { type: 'final' },
    cancelled: { type: 'final' },
  },
})
```

**Trade-offs XState**: Overkill para CryptoDuels (3 estados simples). Record patron recomendado.

## Testing State Machines

### Patron de test (Hardhat + Chai — on-chain)

```typescript
describe('DuelStatus transitions', () => {
  it('createDuel sets status to ACTIVE', async () => {
    await vault.connect(operator).createDuel(player1, player2, tierId)
    const duel = await vault.duels(0)
    expect(duel.status).to.equal(DuelStatus.ACTIVE)
  })

  it('VRF callback resolves ACTIVE duel', async () => {
    await vault.connect(operator).createDuel(player1, player2, tierId)
    await vrfCoordinator.fulfillRandomSeed(requestId, randomSeed)
    const duel = await vault.duels(0)
    expect(duel.status).to.equal(DuelStatus.RESOLVED)
  })

  it('VRF callback ignores non-ACTIVE duel (idempotent)', async () => {
    await vault.connect(operator).createDuel(player1, player2, tierId)
    await vrfCoordinator.fulfillRandomSeed(requestId, randomSeed)
    await vrfCoordinator.fulfillRandomSeed(requestId, randomSeed) // duplicate
    const duel = await vault.duels(0)
    expect(duel.status).to.equal(DuelStatus.RESOLVED)
  })
})
```

### Off-chain tests (Vitest)

```typescript
describe('DuelStateMachine', () => {
  describe('valid transitions', () => {
    it.each([
      [DuelStatus.NONE, DuelStatus.ACTIVE],
      [DuelStatus.ACTIVE, DuelStatus.RESOLVED],
      [DuelStatus.ACTIVE, DuelStatus.CANCELLED],
    ] as const)('%s → %s should be valid', (from, to) => {
      expect(() => DuelStateMachine.validateTransition(from, to)).not.toThrow()
    })
  })

  describe('invalid transitions', () => {
    it.each([
      [DuelStatus.NONE, DuelStatus.RESOLVED],
      [DuelStatus.RESOLVED, DuelStatus.ACTIVE],
      [DuelStatus.CANCELLED, DuelStatus.ACTIVE],
    ] as const)('%s → %s should throw', (from, to) => {
      expect(() => DuelStateMachine.validateTransition(from, to)).toThrow(InvalidTransitionError)
    })
  })
})
```

## Visualizacion con Mermaid

```mermaid
stateDiagram-v2
  [*] --> NONE
  NONE --> ACTIVE : createDuel
  ACTIVE --> RESOLVED : VRF callback
  ACTIVE --> CANCELLED : cancelDuel / timeout
  RESOLVED --> [*]
  CANCELLED --> [*]
```

## Principios

1. **Contract es ley**: On-chain DuelStatus es la fuente de verdad. Worker espeja, no decide
2. **Guards puros**: sin I/O, sin side effects. Solo booleanos
3. **Side effects al final**: on-chain confirm → side effects. Nunca al reves
4. **Side effects idempotentes**: seguro ejecutar 2 veces
5. **Errores tipados**: `InvalidTransitionError`, no generic Error
6. **Test cada transicion**: `it.each` con todos los pares validos e invalidos
7. **Terminal explicito**: `[]` = sin salida

## Anti-Patrones

```typescript
// MAL: Validar transiciones con if/else anidados
if (status === DuelStatus.ACTIVE && next === DuelStatus.RESOLVED) { ... }
// BIEN: Transition map declarativo

// MAL: Side effects dentro de la validacion
// BIEN: Separar decision de ejecucion

// MAL: Boolean flags en vez de estados
duel.isActive = true; duel.isResolved = true
// BIEN: Un campo status con enum values

// MAL: Worker decide ganador sin on-chain confirmation
// El worker NUNCA resuelve — solo el contrato via VRF
```

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `docs/SPEC.md` | Spec completa de duelos y flujos | Implementar flujos de negocio |
| `docs/GAMES.md` | Logica de juegos (seed → resultado) | Implementar GameResolver |
| `contracts/src/CryptoDuelsVault.sol` | Implementacion on-chain | Extender contrato |
| `packages/shared/src/duel-status.ts` | Enum y transition map compartido | Usar en worker/frontend |

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| Idempotencia en transiciones (VRF duplicates) | `idempotency-patterns` |
| Errores tipados por transicion invalida | `error-handling-patterns` |
| Concurrencia — mutex por jugador en worker | `concurrency-patterns` |
| Side effects via eventos on-chain confirmados | `event-driven-architecture` |
| Escuchar eventos DuelCreated / DuelResolved | `on-chain-event-listener` |
| Saga pattern para flujos multi-step (matchmaking → duel → resolve) | `saga-orchestration` |
