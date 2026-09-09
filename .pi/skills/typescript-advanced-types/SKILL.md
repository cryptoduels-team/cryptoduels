---
name: typescript-advanced-types
description: Advanced TypeScript type system - branded/nominal types, conditional types, mapped types, template literals, infer, discriminated unions, const type params, satisfies, viem/wagmi ABI inference. Complementa a typescript-expert (generics básicos, built-ins). Usar cuando implementes type gymnastics, domain modeling con tipos nominales, o APIs type-safe para Web3.
trigger: "cuando implementes branded types, conditional/mapped types, APIs type-safe, ABI inference con wagmi/viem, o discriminated unions"
scope: shared
auto_invoke:
  - "crear branded/nominal types"
  - "crear tipos condicionales/mapped"
  - "disenar APIs type-safe"
  - "implementar discriminated unions"
  - "ABI inference con viem/wagmi"
  - "crear type utilities reutilizables"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-08-04. TS 7.0.2 estable (08 jul 2026). Go-native, ~10x faster, ~3x memory, >95% parity con TS 6.0 (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/). NO migrar CryptoDuels: @wagmi/cli no soporta TS 7.0 (no expone API programática estable), typescript-eslint necesita `@typescript/typescript6` package para side-by-side. Evaluar migración con @wagmi/cli + Volar (Vue/MDX/Astro) cuando 7.1+ estabilice API. Compilado con TS 6.x para CryptoDuels hasta que tooling ecosistema lo soporte.
> Complementa: `typescript-expert` (generics basicos, built-in utilities Partial/Readonly/Pick/Omit). Cross-refs: `data-validation-patterns` (Zod .brand<> y z.codec()), `state-machine-patterns` (5 machines), `message-protocol-design` (WS protocol).

# TypeScript Advanced Types

## Brand Types (Nominal Typing)

TypeScript usa structural typing: dos tipos con la misma forma son intercambiables. Brand types simulan nominal typing — `DuelId` y `TxHash` son ambos `string`, pero **no intercambiables**. Zero-cost en runtime (el `__brand` solo existe en tipos).

### Utility base

```typescript
type Brand<Base, Tag> = Base & { readonly __brand: Tag }
```

### Tipos canónicos de CryptoDuels

```typescript
// bytes32 on-chain: 0x + 64 hex chars
type DuelId  = Brand<`0x${string}`, 'DuelId'>
// EVM address: 0x + 40 hex chars
type Address = Brand<`0x${string}`, 'Address'>
// Transaction hash: 0x + 64 hex chars
type TxHash  = Brand<`0x${string}`, 'TxHash'>
// USDC amount en unidades base (6 decimals). Ver money-decimal-handling.
type Amount  = Brand<bigint, 'Amount'>
```

### Smart constructors (validación en frontera)

La validación va en **entrada** (API response, user input, contrato). Dentro del sistema, los tipos ya son de confianza.

```typescript
import { z } from 'zod'

// Zod + .brand<>() — cross-ref data-validation-patterns Q2
const DuelIdSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Invalid DuelId (bytes32)')
  .brand<'DuelId'>()

const AddressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, 'Invalid Address')
  .brand<'Address'>()

const AmountSchema = z
  .bigint()
  .positive()
  .brand<'Amount'>()

// Smart constructors generados automáticamente
type DuelId  = z.infer<typeof DuelIdSchema>
type Address = z.infer<typeof AddressSchema>
type Amount  = z.infer<typeof AmountSchema>

// Usar en boundaries — NO en lógica interna
function parseDuelId(raw: string): DuelId {
  return DuelIdSchema.parse(raw)
}
```

### Por qué funciona

```typescript
function settle(duelId: DuelId, winner: Address): void { /* ... */ }

const id = parseDuelId('0xabc...')  // DuelId
const addr = '0x123...' as Address  // Address (sin validar — solo en tests)

settle(id, addr)       // OK
settle(addr, id)       // Error: Address no asignable a DuelId ✓
```

---

## Discriminated Unions

### Duel State Machine

5 state machines documentadas en `state-machine-patterns` Q2. Patrón base:

```typescript
type DuelState =
  | { stage: 'pending';   duelId: DuelId; createdAt: number }
  | { stage: 'matched';   duelId: DuelId; players: [Address, Address] }
  | { stage: 'committed'; duelId: DuelId; commitBlock: number }
  | { stage: 'revealed';  duelId: DuelId; result: GameResult }
  | { stage: 'settled';   duelId: DuelId; winner: Address; amount: Amount }
  | { stage: 'refunded';  duelId: DuelId; reason: string }

// Exhaustive check — el branch `never` garantiza que no falta ningún stage
function getDuelLabel(state: DuelState): string {
  switch (state.stage) {
    case 'pending':   return 'En espera'
    case 'matched':   return 'Emparejado'
    case 'committed': return 'Comprometido'
    case 'revealed':  return 'Revelado'
    case 'settled':   return 'Liquidado'
    case 'refunded':  return 'Devuelto'
    default: {
      const _exhaustive: never = state
      return _exhaustive
    }
  }
}
```

### WS Message Protocol

Discriminated union exhaustiva para mensajes WebSocket. Cross-ref `message-protocol-design`.

```typescript
// Servidor → cliente
type ServerMessage =
  | { type: 'duel.matched';  duelId: DuelId; opponent: Address; gameType: GameType }
  | { type: 'duel.settled';  duelId: DuelId; winner: Address; amount: Amount }
  | { type: 'duel.refunded'; duelId: DuelId; reason: string }
  | { type: 'error';         code: string; message: string }
  | { type: 'pong' }

// Cliente → servidor
type ClientMessage =
  | { type: 'ping' }
  | { type: 'duel.create';  gameType: GameType; amount: Amount; opponentAddress?: Address }
  | { type: 'duel.cancel';  duelId: DuelId }

function handleServerMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'duel.matched':  /* msg.duelId, msg.opponent, msg.gameType */ break
    case 'duel.settled':  /* msg.winner, msg.amount */ break
    case 'duel.refunded': /* msg.reason */ break
    case 'error':         /* msg.code, msg.message */ break
    case 'pong':          break
    default: {
      const _: never = msg
    }
  }
}
```

### Game Plugin Discriminated Union

```typescript
type GameType = 'vrf' | 'skill'

type GameResult =
  | { gameType: 'vrf';   winner: Address; vrfSeed: TxHash; proof: `0x${string}` }
  | { gameType: 'skill'; winner: Address; score: [number, number] }

// interpretResult tipado por gameType — narrowing automático
function interpretResult(result: GameResult): string {
  if (result.gameType === 'vrf') {
    return `VRF winner: ${result.winner} (seed: ${result.vrfSeed})`
  }
  return `Skill winner: ${result.winner} (${result.score[0]}-${result.score[1]})`
}
```

### Result Type (pattern universal)

```typescript
type Success<T> = { status: 'success'; data: T }
type Failure     = { status: 'error';   error: string; code?: string }
type Result<T>   = Success<T> | Failure
```

---

## Wagmi/viem Typed ABIs

El motor de inferencia es **ABIType**. Requiere ABI definido `as const` — sin eso no hay inferencia.

```typescript
// abi debe ser as const (inline o importado con Wagmi CLI)
import { vaultAbi } from '@/contracts/vault'

// useReadContract infiere: functionName autocompleted, args tipados, return tipado
const { data: balance } = useReadContract({
  abi: vaultAbi,
  address: VAULT_ADDRESS as Address,
  functionName: 'balances',  // autocomplete: solo funciones view/pure del ABI
  args: [playerAddress],     // tipado: ['0x${string}'] inferido del ABI
})
// balance: bigint | undefined — inferido del return type del ABI

// Error en compile time si el nombre está mal:
// Type '"balanecOf"' is not assignable to type '"balances" | "escrows" | ...'. Did you mean '"balances"'?
```

```typescript
// ABI inline as const — habilita inferencia full
const vaultAbi = [{
  type: 'function',
  name: 'balances',
  stateMutability: 'view',
  inputs: [{ name: 'player', type: 'address' }],
  outputs: [{ name: '', type: 'uint256' }],
}] as const

// Extraer tipos desde ABI — para typing manual
import type { ExtractAbiFunctionNames, ExtractAbiFunction } from 'abitype'

type VaultReadFunctions = ExtractAbiFunctionNames<typeof vaultAbi, 'view' | 'pure'>
// 'balances' | 'escrows' | ...
```

> **Nota**: JSON ABI imports no soportan `as const` en TypeScript. Usar `@wagmi/cli` para generar ABIs tipados desde Foundry/Hardhat.

---

## `const` Type Parameters

`<const T>` preserva tipos literales en lugar de ampliarlos. Disponible desde TS 5.0.

```typescript
// Sin const: T se amplía a string[]
function createLabels<T extends string[]>(labels: T): T {
  return labels
}
const a = createLabels(['pending', 'settled'])
// a: string[] — pierde literales

// Con const: T preserva el tuple literal
function createLabels<const T extends string[]>(labels: T): T {
  return labels
}
const b = createLabels(['pending', 'settled'])
// b: readonly ['pending', 'settled'] — literales preservados
```

Útil para discriminated unions con valores derivados de arrays:

```typescript
function makeHandler<const T extends GameType>(gameType: T) {
  return { gameType, process: (result: Extract<GameResult, { gameType: T }>) => result }
}
const vrfHandler = makeHandler('vrf')
// vrfHandler.process recibe solo GameResult & { gameType: 'vrf' } ✓
```

---

## `satisfies` Operator

`satisfies` valida que un valor cumple un tipo **sin ampliar la inferencia**. Diferencia clave vs anotación directa:

```typescript
type GameConfig = Record<GameType, { maxRounds: number; timeoutMs: number }>

// Anotación directa: pierde los literales concretos
const config1: GameConfig = {
  vrf:   { maxRounds: 1,  timeoutMs: 30000 },
  skill: { maxRounds: 5,  timeoutMs: 60000 },
}
// config1.vrf.maxRounds: number (ampliado)

// satisfies: valida estructura Y preserva literales
const config2 = {
  vrf:   { maxRounds: 1,  timeoutMs: 30000 },
  skill: { maxRounds: 5,  timeoutMs: 60000 },
} satisfies GameConfig
// config2.vrf.maxRounds: 1 (literal preservado) ✓

// Combinación óptima con as const
const config3 = {
  vrf:   { maxRounds: 1,  timeoutMs: 30000 },
  skill: { maxRounds: 5,  timeoutMs: 60000 },
} as const satisfies GameConfig
```

> **Anti-patrón**: `satisfies z.ZodType<T>` solo verifica en una dirección. Para verificación bidireccional ver `references/advanced-patterns.md`.

---

## Conditional Types

### Distributive + infer

```typescript
type ElementType<T>    = T extends (infer U)[] ? U : never
type UnwrapPromise<T>  = T extends Promise<infer U> ? U : T
type Params<T>         = T extends (...args: infer P) => any ? P : never

// Extraer el tipo de un campo específico del ABI
type AbiOutputType<TAbi, TName extends string> =
  TAbi extends readonly (infer Item)[]
    ? Item extends { name: TName; outputs: readonly [{ type: infer O }] }
      ? O
      : never
    : never
```

### Non-Distributive (wrap in tuple)

```typescript
// Distributiva: aplica a cada miembro de la union
type ToArray<T> = T extends any ? T[] : never
type A = ToArray<string | number>  // string[] | number[]

// No distributiva: aplica a la union completa
type ToArrayND<T> = [T] extends [any] ? T[] : never
type B = ToArrayND<string | number>  // (string | number)[]
```

---

## Mapped Types

### Key Remapping con `as`

```typescript
type Getters<T> = {
  [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K]
}

type PickByType<T, U> = {
  [K in keyof T as T[K] extends U ? K : never]: T[K]
}

// Filtrar solo campos bigint de un contrato
type BigintFields<T> = PickByType<T, bigint>
type VaultBigints = BigintFields<{ balance: bigint; nonce: number; address: string }>
// { balance: bigint }
```

### Deep Transformations

```typescript
type DeepReadonly<T> = {
  readonly [P in keyof T]: T[P] extends object
    ? T[P] extends Function ? T[P] : DeepReadonly<T[P]>
    : T[P]
}
```

---

## Template Literal Types

```typescript
// Tipos de eventos en EventEmitter
type DuelEvent = 'duel:created' | 'duel:matched' | 'duel:settled' | 'duel:refunded'
type TxEvent   = 'tx:confirmed' | 'tx:failed'
type AppEvent  = DuelEvent | TxEvent

// Hex con prefix — base para Address/TxHash
type Hex = `0x${string}`

// Path type-safe para configuración
type Path<T> = T extends object
  ? { [K in keyof T]: K extends string
      ? `${K}` | `${K}.${Path<T[K]>}`
      : never
    }[keyof T]
  : never
```

---

## Type Guards & Assertions

```typescript
function isAddress(value: unknown): value is Address {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)
}

function isDuelId(value: unknown): value is DuelId {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value)
}

function assertDefined<T>(value: T | null | undefined, msg?: string): asserts value is T {
  if (value == null) throw new Error(msg ?? 'Value is null/undefined')
}

// TS 5.5+: type predicates inferidos automáticamente para null/equality checks
const ids = ['0xabc', null, '0xdef', undefined]
const validIds = ids.filter(id => id !== null && id !== undefined)
// validIds: string[] — inferido sin type assertion (TS 5.5+)
```

### `NoInfer<T>` (TS 5.4)

Impide que un parámetro de callback influya en la resolución del generic:

```typescript
// T se infiere solo desde `initial`, no desde `fallback`
function withDefault<T>(value: T | undefined, fallback: NoInfer<T>): T {
  return value ?? fallback
}
```

---

## Type Testing (con Vitest)

```typescript
// duel.test-d.ts
import { expectTypeOf } from 'vitest'
import type { DuelState, GameResult, ServerMessage } from './types'

test('DuelState stage es exhaustivo', () => {
  expectTypeOf<DuelState['stage']>().toEqualTypeOf<
    'pending' | 'matched' | 'committed' | 'revealed' | 'settled' | 'refunded'
  >()
})

test('GameResult discrimina por gameType', () => {
  type VrfResult = Extract<GameResult, { gameType: 'vrf' }>
  expectTypeOf<VrfResult>().toHaveProperty('vrfSeed')
  expectTypeOf<VrfResult>().not.toHaveProperty('score')
})
```

---

## TypeScript 7.0 — Breaking Changes (stable 08 jul 2026)

⚠️ CryptoDuels sigue compilando con TS 6.x porque @wagmi/cli no soporta TS 7.0 (no expone API programática estable) ni typescript-eslint (necesita `@typescript/typescript6` para side-by-side).

### Breaking changes desde 6.x

| Cambio | Impacto | Accion CryptoDuels |
|--------|---------|-------------------|
| `stableTypeOrdering: true` **default irreversible** — no se puede deshabilitar | Orden de tipos determinista. Build reproducible. | Ignorar — es default, no requiere config |
| Unicode code points en template literal types | `HeadTail<"😀abc">` = `["😀", "abc"]` en vez de `["\ud83d", "\ude00abc"]` | Breaking para utilidades de string que modelan UTF-16 code units (ej. `string Length`) |
| `target: es5` y `downlevelIteration` removidos | Hard error si se usan | CryptoDuels usa `target: esnext` — sin impacto |
| `moduleResolution: classic` y `module: amd, umd, systemjs, none` removidos | Hard error | CryptoDuels usa `bundler` — sin impacto |
| `baseUrl` removido | `paths` debe ser relativo a project root | Verificar tsconfig — si no usa `baseUrl`, sin impacto |
| `/// <reference no-default-lib />` ignorado bajo `skipDefaultLibCheck` | Directiva sin efecto | Sin impacto si no se usa |
| `asserts` en imports → usar `with` keyword | Alineacion con import attributes ECMAScript | Sin impacto si no se usa |
| `eslint`/`--noUncheckedSideEffectImports` default true | Imports sin efectos secundarios tienen `typeof` safety | Verificar imports laterales |

### Config changes por defecto en TS 7.0

```jsonc
{
  "compilerOptions": {
    "strict": true,              // default antes, se mantiene
    "module": "esnext",          // default — se mantiene
    "noUncheckedSideEffectImports": true,  // NUEVO default
    "types": [],                 // NUEVO: listar @types explicitamente — ej: ["node"]
    "libReplacement": false,     // default antes, se mantiene
    "rootDir": "./",             // NUEVO: antes inferido desde include
    "stableTypeOrdering": true   // NUEVO: irreversible, no puede deshabilitarse
  }
}
```

### Parallelization Flags (TS 7.0 — no aplica a TS 6.x)

| Flag | Default | Uso |
|------|---------|-----|
| `--checkers` | `4` | Type-checking workers paralelos (1–N). Mas workers = mas velocidad, mas memoria. |
| `--builders` | implicito | Project reference builders paralelos (monorepos con many projects) |
| `--singleThreaded` | off | Disable todo parallellization — para debugging o CI con recursos limitados |

Config: `"checkers": 4, "builders": 1` en tsconfig. Multiplicative: `--checkers 4 --builders 4` = hasta 16 type-checkers simultaneos.

### JSDoc Changes (TS 7.0 — no breaking para .ts, pero impacta mixed codebases)

- `@enum` no es especial — usar `@typedef` sobre `(typeof Enum)[keyof typeof Enum]`
- Values no useds donde types se esperan — usar `typeof x`
- Postfix `!` no soportado — usar `T` directamente
- JSDoc analysis more consistent con .ts files

### Side-by-side con `@typescript/typescript6`

Si algun tool necesita TS 6.0 API programatica:

```bash
npm install -D @typescript/native @typescript/typescript6
```

```jsonc
// package.json
{
  "devDependencies": {
    "@typescript/native": "npm:typescript@^7.0.2",  // tsc → TS 7.0
    "typescript": "npm:@typescript/typescript6@^6.0.2"  // imports → TS 6.0 API
  }
}
```

---

## TS 6.0 Performance (2026-03-17, reference — ahora default en TS 7.0)

En TS 7.0, estos cambios de default son permanentes (no flags):

| Default TS 7.0 | Impacto |
|----------------|---------|
| `types: []` | -20–50% build time (no auto-incluye @types/*) |
| `libReplacement` off | Elimina overhead de resolución fallida en cada lib |
| `stableTypeOrdering: true` | Orden determinista irreversible — recompilacion reproducible |
| `--checkers` (default 4) | Type-checking paralelo — 8–12x build speedup en projects grandes |
| `--singleThreaded` | Debugging / debugging comparativo con TS 6.0 |

### Benchmark real (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)

| Codebase | TS 6 | TS 7 (default) | Speedup | Memory delta |
|----------|------|----------------|---------|--------------|
| VS Code | 125.7s | 10.6s | **11.9x** | -18% |
| Sentry | 139.8s | 15.7s | **8.9x** | -6% |
| Playwright | 12.8s | 1.47s | **8.7x** | -11% |
| Slack (CI) | 7.5 min | 1.25 min | **6x** | — |

---

## Anti-Patterns

| Anti-pattern | Problema | Solución |
|-------------|----------|----------|
| `any` en lógica de negocio | Pierde type safety | `unknown` + type guards |
| `as` casting sin runtime check | Oculta bugs — "mentirle a TS" | Discriminated unions, narrowing real |
| Deep conditional types en hot path | Build lento (recursión type-level) | Limitar profundidad con counter param |
| Brand type como `as Address` sin validar | Falsedad de tipos — el brand no protege si no hay smart constructor | Usar Zod smart constructors en frontera |
| ABI sin `as const` | Sin inferencia — args/return son `any` | Siempre `as const` o `@wagmi/cli` |
| `boolean \| true` en conditional | `true` es subtipo — union redundante | `extends boolean` directamente |
| `satisfies z.ZodType<T>` unidireccional | Campo nuevo en schema compila sin error | Assertion bidireccional — ver references/ |
| Barrel exports + types | Tree-shaking imposible | `import type { X } from './x'` siempre |

## Best Practices

1. `unknown` sobre `any` — fuerza narrowing explícito
2. `interface` para object shapes — mejores mensajes de error
3. `type` para unions, branded types, y tipos complejos
4. `<const T>` para preservar literales en funciones genéricas
5. `satisfies` + `as const` para configs (valida Y preserva literales)
6. Brand types en **todas** las entidades del dominio (DuelId, Address, Amount)
7. Smart constructors con Zod en la frontera del sistema — cross-ref `data-validation-patterns`
8. Exhaustive switch con `never` en todas las discriminated unions
9. `type-only imports` siempre (`import type`) — mejora build TS 6.0
10. Testear tipos complejos con `expectTypeOf` (Vitest) — archivos `.test-d.ts`

> Pattern genéricos (Builder, API Client, Event Emitter) en `references/advanced-patterns.md`.
> Zod 4.4.3: `z.codec()` para transforms bidireccionales encode/decode — cross-ref `data-validation-patterns`.
