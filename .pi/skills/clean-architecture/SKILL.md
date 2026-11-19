---
name: clean-architecture
description: >-
  SOLID principles, hexagonal architecture, ports and adapters, and DDD tactical patterns
  for maintainable backends. Use when implementing clean architecture, decoupling services,
  separating domain logic, or creating testable architecture.
trigger: "cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD"
scope: shared
auto_invoke:
  - "implementar clean architecture"
  - "desacoplar servicios"
  - "separar logica de dominio"
  - "crear arquitectura testeable"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
verified: 2026-11-17
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/hexagonal-architecture.md` — load only when implementing ports and adapters or planning the hexagonal architecture layers
> - `examples/nextjs-clean-architecture.md` — load only when the user asks for a concrete Next.js clean architecture example
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-11-17. Stack pineado aquí: TypeScript 7.0.2 (root + worker) y `@typescript/typescript6@6.0.2` (web), Node 24, Next.js 16.4.5, Biome 2.6.6 — 2.6.8 es el último patch, sin breaking ([CHANGELOG](https://github.com/biomejs/biome/blob/main/packages/@biomejs/biome/CHANGELOG.md)), Vitest 5.1.x — 5.1.1 último, aditivo ([release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.1)). Patterns evergreen — SOLID, Screaming Architecture, hexagonal ports, DDD tactical, no-barrel-imports, domain events, TypeScript Project References, codegraph para drift.
> Verificado contra codebase: `packages/shared/` = tipos, constantes, schemas y máquinas de estado (sin lógica de dominio); módulos de dominio en worker (`duels/`, `matchmaking/`, `chess/`, `events/`, `operator/`, `vrf/`, `auth/`, `ws/`, `games/`) con capas hexagonales **dentro** del módulo ([ADR-0030](../../../docs/adr/0030-hexagonal-layering-migration.md)); puertos en `duels/ports/`; composition root `apps/worker/src/bootstrap.ts`; gate `pnpm check:layers`; pino en `logger.ts`; el repo **no tiene ESLint**.

# Clean Architecture Patterns

Build maintainable, testable backends with SOLID principles and hexagonal architecture.

## SOLID Principles (TypeScript / Next.js)

> Los snippets usan `Address` como alias de `0x${string}`: el repo no tiene un tipo nominal para
direcciones, usa el literal de viem.

### S - Single Responsibility (The Actor Rule)

> "A module should be responsible to one, and only one, actor." — [SRP (2014)](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html)

```typescript
// BAD: Responsible to game logic AND persistence
class DuelManager {
    resolve(seed: bigint): Address { /* ... */ }  // Game logic
    save(): void { /* ... */ }                     // Persistence
}

// GOOD: Split by Actor
class GameResolver {  // Actor: Game rules
    resolve(gameType: GameType, seed: bigint, p1: Address, p2: Address): Address { /* ... */ }
}

class DuelRepository {  // Actor: Infrastructure
    save(duel: Duel): Promise<void> { /* ... */ }
}
```

### O - Open/Closed (Extension vs Modification)

```typescript
// BAD: Modifying class for new game types
class GameResolver {
    resolve(type: number, seed: bigint) {
        if (type === 0) { /* CoinFlip */ }
        else if (type === 1) { /* Dice */ }
    }
}

// GOOD: Extensible via Interface
interface GamePlugin {
    resolve(seed: bigint, p1: Address, p2: Address): Address
}

class CoinFlipPlugin implements GamePlugin { /* ... */ }
class DicePlugin implements GamePlugin { /* ... */ }
```

### L - Liskov Substitution (Behavioral Subtyping)

> Subtypes must be substitutable for their base types.

### I - Interface Segregation (No Fat Interfaces)

```typescript
// BAD: Fat Interface
interface IVault {
    deposit(): void
    withdraw(): void
    createDuel(): void
    resolveDuel(): void
    setFees(): void  // admin only
}

// GOOD: Role Interfaces
interface IPlayerVault { deposit(): void; withdraw(): void }
interface IOperatorVault { createDuel(): void }
interface IAdminVault { setFees(): void }
```

### D - Dependency Inversion (Abstractions First)

```typescript
// BAD: High-level depends on Low-level
class MatchmakingService {
    private redis = new Redis()  // Direct coupling!
}

// GOOD: Both depend on Abstraction — el puerto real del repo
// apps/worker/src/infra/interfaces.ts
export interface IMatchmakingQueue {
    addPlayer(address: `0x${string}`, tierId: number, gameType: GameType | undefined): Promise<AddResult>
    removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean>
    isInDuel(address: `0x${string}`): Promise<boolean>
    // …
}

class RedisMatchmakingQueue implements IMatchmakingQueue { /* ioredis */ }
class MatchmakingQueue implements IMatchmakingQueue { /* in-memory, tests sin mocks */ }
```

Este patrón ya funciona en el repo y es el estándar: `apps/worker/src/bootstrap.ts` elige la
implementación según config, y los tests de la cola no mockean nada.

```typescript
// apps/worker/src/bootstrap.ts (composition root)
const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue()
```

## Official Rules (Uncle Bob)

### 1. The Dependency Rule
Source code dependencies must point only **INWARD**, toward higher-level policies.
[The Clean Architecture (2012)](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)

### 2. Screaming Architecture
Your architecture should tell readers what the system *does*: `duels/`, `matchmaking/`, `wallet/`,
not `controllers/`, `services/`.
[Screaming Architecture (2011)](https://blog.cleancoder.com/uncle-bob/2011/09/30/Screaming-Architecture.html)

**Dos niveles, y solo dos** — `docs/product/ARCHITECTURE.md` §«Screaming architecture» +
[ADR-0030](../../../docs/adr/0030-hexagonal-layering-migration.md):

1. **El módulo grita el dominio.** El primer nivel de carpeta es negocio, no técnica. Ya está cumplido
   y el documento de producto manda no tocarlo.
2. **Dentro del módulo, cuatro capas.** `domain/`, `application/`, `ports/`, `adapters/`.

La trampa habitual es resolver (2) destruyendo (1): mover las capas a la raíz del worker. ADR-0030
lo descarta expresamente («destruye la arquitectura que ya funciona»). `adapters/` **dentro** de un
módulo es correcto; `apps/worker/src/adapters/` no lo es.

```text
# WRONG — capas técnicas como hermanas de los dominios
apps/worker/src/
├── domain/
├── ports/
├── adapters/
└── services/

# CORRECT — dominio arriba (real), capas dentro del módulo
apps/worker/src/
├── duels/              # dominio migrado a hexagonal
│   ├── domain/         # duel-state-machine.ts, skill-classification.ts — reglas puras
│   ├── ports/          # vault-port.ts, randomness-port.ts, clock-port.ts — solo interfaces
│   ├── adapters/       # viem-vault-adapter.ts, viem-randomness-adapter.ts, system-clock.ts
│   ├── creator.ts      # caso de uso crear duelo (la carpeta application/ aún no existe)
│   └── state.ts        # DuelStateManager — orquesta, no decide
├── matchmaking/        # domain/bot-network-gate.ts + colas
├── chess/              # domain/engine-metrics.ts, domain/engine-side-attribution.ts
├── events/             # SIN domain/: no tiene regla que promover (ADR-0030 §3-ter)
├── operator/  vrf/  auth/  ws/  games/  infra/
├── bootstrap.ts        # composition root: puerto → adapter según config
└── logger.ts           # pino

apps/web/src/
├── app/                # route groups ONLY (minimal, no es dominio)
├── duels/  games/  wallet/  lobby/  matchmaking/  history/  practice/  auth/  ws/
└── shared/             # cross-domain utilities only

packages/shared/src/    # tipos, constantes, schemas zod, máquinas de estado
├── types/  constants/  schemas/  validation/  env/  games/  lib/  testing/
└── index.ts            # package entry point (única excepción a no-barrels)
```

Rules:
- Cada módulo es autocontenido: en worker `duels/{domain,application,ports,adapters}`; en web
  `duels/{components,hooks,ui,types.ts}`. No hay carpeta de capa compartida entre dominios.
- `apps/web/src/shared/` y `packages/shared/` no son basureros: lo que sirve a un solo dominio vive
  en ese dominio.
- **`packages/shared` no lleva lógica de dominio** (AGENTS.md). `FeeCalculator`, `GameResolver` de
  negocio y similares van al módulo (`apps/worker/src/<dominio>/domain/`) o al contrato; en shared
  solo entran tipos, constantes, schemas y máquinas de estado — por eso `duel-state-machine.ts` sí
  está allí y un `FeeCalculator` no.
- `app/` (Next.js App Router) importa de los dominios; no es un dominio.
- Tests junto al código del dominio (`domain/duel-state-machine.test.ts`, `hooks/useDuelStatus.test.ts`).
- Máx. **400 líneas** por archivo de producción (`apps/*/src/`, `packages/*/src/`), `GGA-rules.md` §1;
  ratchet en `scripts/check-file-size.mjs`. Test/spec exentos del 400 (capan a 800).

### 3. Humble Object
Separate logic that is hard to test (blockchain, WebSocket) from logic that is easy to test (game resolution, fee calculation).

## Hexagonal Architecture (Ports & Adapters)

```
┌─────────────────────────────────────────────────────────────┐
│                      DRIVING ADAPTERS                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │ Next.js  │  │ WebSocket│  │  Cron    │  │  Tests   │    │
│  │ Routes   │  │ Handlers │  │  Jobs    │  │  Mocks   │    │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘    │
│       │             │             │             │           │
│       ▼             ▼             ▼             ▼           │
│  ╔═══════════════════════════════════════════════════════╗  │
│  ║                    INPUT PORTS                        ║  │
│  ║  ┌─────────────────┐  ┌─────────────────────────────┐ ║  │
│  ║  │ DuelService     │  │ MatchmakingService          │ ║  │
│  ║  │ (Use Cases)     │  │ (Use Cases)                 │ ║  │
│  ║  └────────┬────────┘  └──────────────┬──────────────┘ ║  │
│  ╠═══════════╪══════════════════════════╪════════════════╣  │
│  ║           ▼          DOMAIN          ▼                ║  │
│  ║  ┌─────────────────────────────────────────────────┐  ║  │
│  ║  │  Models          │  Errors        │  Ports      │  ║  │
│  ║  │  canTransition   │  InvalidDuel   │  (interfaces│  ║  │
│  ║  │  bot-network-gate│  Transition    │   viven en   │  ║  │
│  ║  │  duel-state-…    │  Error         │   ports/)    │  ║  │
│  ║  └─────────────────────────────────────────────────┘  ║  │
│  ╠═══════════════════════════════════════════════════════╣  │
│  ║                   OUTPUT PORTS                        ║  │
│  ║  ┌──────────────────┐  ┌────────────────────────────┐ ║  │
│  ║  │ VaultPort        │  │ IMatchmakingQueue          │ ║  │
│  ║  │ (Interface)      │  │ (Interface)                │ ║  │
│  ║  │ RandomnessPort   │  │ ClockPort                  │ ║  │
│  ║  └────────┬─────────┘  └──────────────┬─────────────┘ ║  │
│  ╚═══════════╪══════════════════════════╪════════════════╝  │
│              ▼                          ▼                   │
│  ┌───────────────────┐  ┌────────────────────────────────┐ │
│  │ ViemVaultAdapter  │  │ RedisMatchmakingQueue          │ │
│  │ (viem + Ronin)    │  │ (ioredis)                      │ │
│  │ ViemRandomness…   │  │ MatchmakingQueue (in-memory)   │ │
│  │ SystemClock       │  │ WsNotifier                     │ │
│  └───────────────────┘  └────────────────────────────────┘ │
│                      DRIVEN ADAPTERS                        │
└─────────────────────────────────────────────────────────────┘
```

Fuente del patrón: Alistair Cockburn,
[Hexagonal Architecture (Ports & Adapters)](https://alistair.cockburn.us/hexagonal-architecture/) —
el objetivo operativo es poder ejecutar la aplicación sin interfaz ni base de datos y probarla con
tests automáticos. Ese objetivo es el criterio, no la forma de las carpetas.

**En este repo las capas viven dentro del módulo, no encima de él** (ADR-0030 §1). Un puerto real:

```typescript
// apps/worker/src/duels/ports/clock-port.ts
// Reemplaza Date.now()/setTimeout dentro del módulo → tests deterministas sin timers falsos.
export interface ClockPort {
  now(): number
  sleep(ms: number): Promise<void>
}
```

Nombre de puertos: los nuevos van **sin prefijo `I`** (`VaultPort`, `RandomnessPort`, `ClockPort`,
`QueuePort`, `NotifierPort` — ADR-0030 §4). Las tres interfaces heredadas (`IMatchmakingQueue`,
`ISessionManager`, `ICheckpointStore`, en `infra/interfaces.ts`) no se renombran: renombrarlas no
cambia comportamiento.

## DDD Tactical Patterns

### Entity (Identity-based)

Entidad real del repo — `packages/shared/src/types/duel.ts`. Identidad por `id`; todo `readonly`.

```typescript
export interface Duel {
    readonly id: bigint
    readonly gameType: GameType
    readonly player1: `0x${string}`
    readonly player2: `0x${string}`
    readonly entryAmount: bigint      // USDC, 6 decimales (uint256 espejo)
    readonly status: DuelStatus
    readonly seed: bigint | null      // null hasta el callback VRF
    readonly winner: `0x${string}` | null
    readonly createdAt: number        // epoch ms — hidratado por el adapter, no por la regla
    readonly resolvedAt: number | null
}
```

### Value Object (Structural equality, immutable)

Forma real en este repo: `interface` + `Object.freeze` + funciones puras, no clase con constructor
privado. Menos ceremonia, mismo efecto — el valor no se muta y la aritmética de fee es testeable sin
objetos.

```typescript
// packages/shared/src/constants/tiers.ts
export interface TierConfig {
    readonly id: number
    readonly name: string
    readonly entryAmount: bigint   // USDC 6 dec
    readonly feeBps: number
}

export const TIERS: readonly TierConfig[] = Object.freeze([
    Object.freeze({ id: 3, name: 'Standard', entryAmount: 10_000000n, feeBps: 500 }),
    // …
])

export const MAX_FEE_BPS = 1_000n  // espejo de CryptoDuelsVaultAdmin.MAX_FEE_BPS

export function calculateSplit(entryAmount: bigint, feeBps: bigint): { pot: bigint; fee: bigint; prize: bigint }
// una sola implementación de la fórmula de fee; la web delega aquí en vez de repetir aritmética
```

Un V.O. con guardas de verdad (constructor privado + `static create`) se justifica cuando la
invariante no cabe en el tipo; si cabe en un `interface` readonly y una función pura, esa es la
opción lazy y la que el repo ya eligió. La paridad con el contrato se prueba, no se comenta:
`fee-cap-parity.test.ts` lee el Solidity y falla si divergen.

### Domain Model (Business Logic)

Criterio de admisión en `domain/` (ADR-0030 §3-bis) — un archivo pertenece ahí si y solo si:

1. **Decide** algo («¿es válido?», «¿qué corresponde?») y no solo **hace** algo.
2. Es **determinista**: mismas entradas, misma salida. Sin reloj, sin aleatoriedad, sin estado.
3. No serializa/deserializa formatos de almacenamiento o de cable (eso es el borde).
4. No **orquesta**: no guarda colecciones mutables, no espera, no loguea decisiones ajenas.

Contraejemplos reales de lo que NO es regla aunque no importe infraestructura: un `withTimeout`
(mecanismo), un `parseXxx(raw)` (formato de almacenamiento), un `XxxController` con estado
(servicio de aplicación). El gate comprueba imports, no propósito — este criterio es el que cubre
esa diferencia.

```typescript
// apps/worker/src/duels/domain/duel-state-machine.ts — regla pura con guardas
export interface DeclaredTransition { /* … */ }
export function canTransition(current: number, to: number, ctx?: Record<string, unknown>): boolean
// espejo en packages/shared/src/types/duel-state-machine.ts: DuelStateMachine + DUEL_TRANSITIONS
// (sin guardas, para web) — una máquina en shared, la variante con guardas en el módulo.
```

```typescript
// Y la regla del juego, pura:
export function resolve(gameType: GameType, seed: bigint, p1: Address, p2: Address): Address {
    switch (gameType) {
        case GameType.COIN_FLIP:
            return seed % 2n === 0n ? p1 : p2
        case GameType.DICE: {
            const d1 = (seed % 6n) + 1n
            const d2 = ((seed >> 8n) % 6n) + 1n
            if (d1 !== d2) return d1 > d2 ? p1 : p2
            return (seed >> 16n) % 2n === 0n ? p1 : p2
        }
        case GameType.HIGHER_LOWER: {
            const v1 = (seed % 100n) + 1n
            const v2 = ((seed >> 8n) % 100n) + 1n
            if (v1 !== v2) return v1 > v2 ? p1 : p2
            return (seed >> 16n) % 2n === 0n ? p1 : p2
        }
        default:
            throw new Error(`Unknown game type: ${gameType}`)
    }
}
```

`GameType` es un objeto `as const` en `packages/shared/src/types/duel.ts` (claves `COIN_FLIP`,
`DICE`, `HIGHER_LOWER`, `CHESS`, `PONG`, `ROCK_PAPER_SCISSORS`). Ni `enum` ni barrel: `noEnum` está
en `error` en `biome.json`. Y la AUTORIDAD del ganador es el contrato
(`contracts/contracts/GameResolver.sol`): una función como la de arriba es espejo de
verificación/animación, nunca la fuente de verdad.

## Directory Structure

Vista completa del repo (la de arriba es la regla; esto es el mapa). Lo que importa: las capas
hexagonales van **dentro** del módulo, y `packages/shared` no contiene dominio.

```
contracts/contracts/
├── CryptoDuelsVault.sol            # escrow + fees (UUPS); *Admin, *Intents, *Skill son facetas
├── GameResolver.sol                # pura: seed → ganador (autoridad del resultado)
└── VRFCoordinator.sol

apps/worker/src/
├── duels/{domain,ports,adapters}/  # migrado a hexagonal
├── matchmaking/{domain}/  chess/{domain}/  events/  games/  vrf/  operator/  auth/  ws/
├── infra/                          # adapters compartidos: redis, redis-pubsub, bulkhead,
│                                   #   event-bus.ts, effect-rpc-layer, checkpoint-store,
│                                   #   interfaces.ts (puertos heredados I*)
├── config/  health/  monitoring/  concurrency/
├── bootstrap.ts  bootstrap-background.ts  shutdown.ts  index.ts
└── logger.ts  otel-bootstrap.ts

apps/web/src/
├── app/                            # route groups ONLY
├── duels/  games/{coin-flip,dice,higher-lower,chess,pong,registry.ts}
├── wallet/  lobby/  matchmaking/  history/  practice/  auth/  ws/  duel-intent/
├── contracts/  config/  design/  security/
└── shared/                         # cross-domain utilities only

packages/shared/src/
├── types/                          # Duel, GameType, DuelStatus, *-machine.ts, cross-machine-invariants.ts
├── constants/                      # addresses, chainIds, tiers (TierConfig)
├── schemas/  validation/           # zod
├── games/  env/  lib/  testing/
└── index.ts -> package.json#exports (subpaths ./types/*, ./schemas/*, …)
```

## No Barrel Imports (RULE — enforce in code review)

Barrel files (`index.ts` que re-exporta todo un módulo) están **prohibidos** en CryptoDuels.
Siempre importar desde el archivo fuente directo.

**¿Por qué es dañino un barrel?**
- Tree-shaking: los bundlers no pueden determinar qué exports están en uso; incluyen todo.
- Tests lentos: el runner carga el grafo entero de dependencias del barrel aunque solo necesite una función.
- Dependencias circulares: los barrels las ocultan hasta que explotan en runtime
  (`suspicious.noImportCycles` está en `error` en `biome.json`, pero solo ve el ciclo ya escrito).
- En este repo hay una cuarta razón, la real: `packages/shared` expone subpaths por carpeta
  (`./types/*`, `./schemas/*`) en `package.json#exports`; un `index.ts` intermedio no existiría en
  `dist/` y el import resolvería por accidente o rompería.

```typescript
// NEVER — barrel intermedio (no existe, y no debe crearse)
import { DuelStateMachine } from '@cryptoduels/shared/types'
import type { VaultPort } from '@/duels/ports'      // no hay index.ts en ports/

// CORRECT — subpath por archivo
import type { DuelStatus, GameType } from '@cryptoduels/shared/types/duel'
import { DuelStateMachine } from '@cryptoduels/shared/types/duel-state-machine'
import type { ClockPort } from '@/duels/ports/clock-port'

// NEVER in apps/web/ — barrel de dominio
import { DuelCard, useDuelStatus } from '@/duels'

// CORRECT
import { DuelCard } from '@/duels/components/DuelCard'
import { useDuelStatus } from '@/duels/hooks/useDuelStatus'
```

**Excepción aceptada**: `packages/shared/` puede tener un `index.ts` de package entry point
(lo que `package.json#exports` apunta), NO uno por subcarpeta interna.

## Domain Events (DDD Táctico)

Los domain events representan hechos del negocio que ya ocurrieron. Son la forma principal
de coordinar trabajo entre dominios sin acoplar servicios directamente.

```typescript
// apps/worker/src/infra/event-bus.ts — bus tipado (no vive en packages/shared: no cruza apps)
export interface DomainEvents {
    DuelCreated: {
        duelId: string; player1: `0x${string}`; player2: `0x${string}`
        gameType: GameType; entryAmount: string; txHash: string
    }
    DuelResolved: {
        duelId: string; winner: `0x${string}`; loser: `0x${string}`
        prize: string; seed: string; gameType: GameType; txHash: string
    }
    DuelCancelled: { duelId: string; player: `0x${string}`; txHash: string }
    DuelExpired:   { duelId: string; player: `0x${string}`; txHash: string }
    PlayerMatched: {
        player1: `0x${string}`; player2: `0x${string}`; tierId: number
        gameType: GameType; player1WaitMs: number; player2WaitMs: number
    }
    MatchmakingUpdated: { tierId: number; gameType: GameType | undefined; queueDepth: number }
}
```

Dos cosas que enseña este tipo y que una implementación genérica no:

- **Nomenclatura en pasado** (`DuelResolved`, no `ResolveDuel`): un evento es un hecho ocurrido.
- **BigInt ya serializado a `string` en el borde** (AGENTS.md): el bus es un borde, así que los
  montos viajan como string y se parsean al entrar. Si te encuentras un `bigint` en un payload de
  evento, es un bug, no un atajo.

**Regla**: domain events NO cruzan bounded contexts via llamada directa.
El worker emite en el bus interno (`apps/worker/src/infra/event-bus.ts`, claves `DuelResolved`, …);
el adaptador WS (`ws/`) los transforma en mensajes de protocolo. Los eventos on-chain (logs del Vault)
son integration events procesados en `apps/worker/src/events/processor.ts`.

## Boundary Enforcement (tres capas, todas reales)

Estructura sin enforcement decae. En este repo hay tres mecanismos, de más fuerte a más débil.

### 1. Gate de capas hexagonales — `pnpm check:layers`

`scripts/check-layer-imports.mjs` recorre todo archivo bajo cualquier `domain/` (los tests no cuentan)
y falla ante tres reglas separadas:

| Regla | Detecta |
|---|---|
| `infrastructure-import` | `viem`, `ioredis`, `ws`, `next`, `express`, `node:fs`, `node:child_process`, `node:crypto` — incluye `import type`, side-effect imports y dinámicos |
| `clock-read` | `Date.now()`, `new Date()` sin argumento, `performance.now()` |
| `environment-read` | `process.env` |

```bash
pnpm check:layers     # node scripts/check-layer-imports.mjs
pnpm test:layers      # tests del detector con fixtures que DEBEN fallar
```

Tolerancias declaradas, para que nadie crea que el gate es más listo de lo que es: `new Date(valor)`
y `Date.parse(valor)` son parseo, no lectura de reloj; y es un escaneo textual, no un parser — no
resuelve alias ni sigue re-exports. Hoy solo vigila `domain/`; `application/` se añade cuando cada
módulo la tenga (ADR-0030 §3). Un módulo no está migrado porque tenga las carpetas: está migrado
cuando este gate pasa y sus mocks de `viem`/`ioredis` bajan (ADR-0030 §7).

### 2. TypeScript Project References

```jsonc
// packages/shared/tsconfig.json — real
{ "compilerOptions": { "composite": true, "noEmit": false, "outDir": "./dist" }, "references": [] }

// apps/worker/tsconfig.json — real
{ "references": [{ "path": "../../packages/shared" }] }
```

`apps/web` **no** usa Project References: resuelve `@cryptoduels/shared/*` por `paths` a
`../../packages/shared/dist/*` (bundler resolution, `noEmit: true`). Ese es el límite real: el build
de web no verifica referencias de proyecto, y por eso el gate de imports sigue siendo el fuerte.

Docs: [Project References](https://www.typescriptlang.org/docs/handbook/project-references.html)

### 3. Biome — no hay ESLint en este repo

No escribas config de ESLint: no existe ni se ejecuta. El linter es **Biome 2.6.6** (`biome.json`),
con estas reglas ya en `error` y relevantes para arquitectura:

| Regla | Por qué importa aquí |
|---|---|
| `style.noRestrictedImports` | allow/deny de paths (hoy: `sonner` → Sileo, `lucide-react` → Phosphor) |
| `suspicious.noImportCycles` | ciclos de import, incluidos los que un barrel escondería |
| `correctness.noUndeclaredDependencies` | impide importar paquetes que no están en `package.json` |
| `style.noEnum` | `GameType`/`DuelStatus` son `as const`, no `enum` |

Docs: [noRestrictedImports](https://biomejs.dev/linter/rules/no-restricted-imports/)

Nota honesta: Biome **no** entiende fronteras arquitectónicas. La frontera la hace (1).

## Anti-Patterns (FORBIDDEN)

```typescript
// NEVER import infrastructure in domain — lo detecta pnpm check:layers
import { publicClient } from '../adapters/viem-vault-adapter'  // In domain layer!
import { randomInt } from 'node:crypto'                        // randomness es frontera: inyéctala

// NEVER leak BigInt to JSON without conversion (AGENTS.md: BigInt nunca viaja como número)
export async function GET() {
    const balance = await vault.read.balances([address])
    return Response.json({ balance })  // BigInt no serializable
}
// GOOD: balance.toString()

// NEVER have domain depend on framework
import { NextResponse } from 'next/server'
class DuelService {
    static async get(id: bigint) {
        if (!duel) return NextResponse.json({ error: 'Not found' }) // Framework in domain!
    }
}

// NEVER use console.log in worker — `suspicious.noConsole` está en error
console.log('matched player')
// GOOD:
import { logger } from '../logger'
logger.info({ gameId: 42 }, 'matched player')

// NEVER let worker resolve duels without on-chain confirmation
// The contract is the source of truth, not the worker

// NEVER meter lógica de negocio en packages/shared (AGENTS.md: tipos/schemas/máquinas solo)
// FeeCalculator, GameResolver de negocio → apps/worker/src/<dominio>/domain/ o el contrato
```

## Key Decisions

| Decision | Recommendation |
|----------|----------------|
| Interface vs Abstract Class | Use `interface` (structural typing) for ports |
| Port naming | Nuevos: sin prefijo `I` (`VaultPort`, `ClockPort`). Heredados `I*` en `infra/interfaces.ts` no se renombran (ADR-0030 §4) |
| Domain entities | `interface` for data; pure functions for logic (`canTransition`, `bot-network-gate`) |
| Dónde vive el dominio | En el módulo (`<dominio>/domain/`), nunca en `packages/shared` |
| Validation | Zod schemas en el borde (API/WS/cadena), custom errors on-chain |
| Repository granularity | One per aggregate root (Vault for duels, Redis for matchmaking) |
| Error handling | Solidity custom errors on-chain, typed errors off-chain (`InvalidDuelTransitionError`) |
| DI Container | Ninguno: composition root en `bootstrap.ts` con selección polimórfica por config. Awilix descartado y effect `Layer` prohibido como DI (ADR-0009, ADR-0030) |
| Amount handling | BigInt throughout, formatUnits/parseUnits at display boundary |
| Cap de tamaño | 400 líneas por archivo de producción, ratchet en `scripts/check-file-size.mjs` |

## Reference material

- [`docs/adr/0030-hexagonal-layering-migration.md`](../../../docs/adr/0030-hexagonal-layering-migration.md) — contrato de capas congelado: regla de dependencia, criterio de qué es una regla, mapa de módulos, orden de migración.
- [`docs/product/ARCHITECTURE.md`](../../../docs/product/ARCHITECTURE.md) — §«Screaming architecture» y §«Arquitectura hexagonal».
- [`references/hexagonal-architecture.md`](references/hexagonal-architecture.md) — ports & adapters a fondo (ojo: sus rutas de import son genéricas, ver nota inicial del archivo).
- [`references/code-intelligence-for-architecture-verif.md`](references/code-intelligence-for-architecture-verif.md) — codegraph, drift, skills relacionadas.
- [`checklists/solid-checklist.md`](checklists/solid-checklist.md) — checklist de revisión.
- [`examples/nextjs-clean-architecture.md`](examples/nextjs-clean-architecture.md) — ejemplo Next.js completo.
