---
name: typescript-advanced-types
description: Advanced TypeScript type system - conditional types, mapped types, template literals, type inference, discriminated unions. Use when implementing complex type logic, creating reusable type utilities, or designing type-safe APIs.
trigger: "cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe"
scope: shared
auto_invoke:
  - "crear tipos condicionales/mapped"
  - "disenar APIs type-safe"
  - "implementar discriminated unions"
  - "crear type utilities reutilizables"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-03-20. TS 6.0.0 estable (2026-03-17). Bridge release: ultimo JS-based, prepara para 7.0 Go-native (Q2 2026). No habra 6.1 — solo patches criticos 6.0.x.

# TypeScript Advanced Types

Patrones avanzados del type system para type-safety en APIs, domain modeling, y state management. Para conceptos basicos (generics 101, built-in utilities como Partial/Readonly/Pick/Omit) ver documentacion oficial de TypeScript.

## Conditional Types

### Distributive + infer
```typescript
// Extraer tipo de elementos de array
type ElementType<T> = T extends (infer U)[] ? U : never

// Extraer tipo de Promise
type UnwrapPromise<T> = T extends Promise<infer U> ? U : T

// Extraer params de funcion
type Params<T> = T extends (...args: infer P) => any ? P : never

function getCliente(id: string) { return { id, nombre: 'Acme' } }
type ClienteReturn = ReturnType<typeof getCliente>
// { id: string; nombre: string }
```

### Nested Conditions
```typescript
type TypeName<T> = T extends string ? 'string'
  : T extends number ? 'number'
  : T extends boolean ? 'boolean'
  : T extends undefined ? 'undefined'
  : T extends Function ? 'function'
  : 'object'
```

### Non-Distributive (wrap in tuple)
```typescript
// Distributive: aplica a cada miembro de la union
type ToArray<T> = T extends any ? T[] : never
type A = ToArray<string | number> // string[] | number[]

// Non-distributive: aplica a la union completa
type ToArrayND<T> = [T] extends [any] ? T[] : never
type B = ToArrayND<string | number> // (string | number)[]
```

## Mapped Types

### Key Remapping (TS 4.1+)
```typescript
// Generar getters automaticos
type Getters<T> = {
  [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K]
}

interface Cliente {
  nombre: string
  email: string
}

type ClienteGetters = Getters<Cliente>
// { getNombre: () => string; getEmail: () => string }
```

### Filtering Properties
```typescript
// Filtrar por tipo de valor
type PickByType<T, U> = {
  [K in keyof T as T[K] extends U ? K : never]: T[K]
}

interface Contrato {
  id: string
  monto: number
  activo: boolean
  fechaAlta: Date
}

type ContratoNumeros = PickByType<Contrato, number>
// { monto: number }
```

### Deep Transformations
```typescript
type DeepReadonly<T> = {
  readonly [P in keyof T]: T[P] extends object
    ? T[P] extends Function ? T[P] : DeepReadonly<T[P]>
    : T[P]
}

type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object
    ? T[P] extends Array<infer U> ? Array<DeepPartial<U>> : DeepPartial<T[P]>
    : T[P]
}
```

## Template Literal Types

### Event Names
```typescript
type EventName = 'click' | 'focus' | 'blur'
type EventHandler = `on${Capitalize<EventName>}`
// 'onClick' | 'onFocus' | 'onBlur'
```

### Type-Safe Paths (para config objects)
```typescript
type Path<T> = T extends object
  ? { [K in keyof T]: K extends string
      ? `${K}` | `${K}.${Path<T[K]>}`
      : never
    }[keyof T]
  : never

interface AppConfig {
  server: { host: string; port: number }
  database: { url: string }
}

type ConfigPath = Path<AppConfig>
// 'server' | 'database' | 'server.host' | 'server.port' | 'database.url'
```

### String Manipulation Intrinsics
```typescript
type Upper = Uppercase<'hello'>      // 'HELLO'
type Lower = Lowercase<'HELLO'>      // 'hello'
type Cap = Capitalize<'john'>        // 'John'
type Uncap = Uncapitalize<'John'>    // 'john'
```

## Discriminated Unions

### Result Type (patron del proyecto)
```typescript
type Success<T> = { status: 'success'; data: T }
type Failure = { status: 'error'; error: string; code?: string }
type Result<T> = Success<T> | Failure

function handleResult<T>(result: Result<T>) {
  switch (result.status) {
    case 'success':
      console.log(result.data) // Type: T — narrowed
      break
    case 'error':
      console.log(result.error) // Type: string — narrowed
      break
  }
}
```

### State Machine
```typescript
type PipelineState =
  | { stage: 'nuevo'; datos?: never }
  | { stage: 'contactado'; fechaContacto: Date }
  | { stage: 'propuesta'; monto: number }
  | { stage: 'negociacion'; monto: number; descuento?: number }
  | { stage: 'ganado'; monto: number; fechaCierre: Date }
  | { stage: 'perdido'; motivo: string }

// Exhaustive check con never
function getLabel(state: PipelineState): string {
  switch (state.stage) {
    case 'nuevo': return 'Nuevo'
    case 'contactado': return 'Contactado'
    case 'propuesta': return 'Propuesta'
    case 'negociacion': return 'Negociacion'
    case 'ganado': return 'Ganado'
    case 'perdido': return 'Perdido'
    default: {
      const _exhaustive: never = state
      return _exhaustive
    }
  }
}
```

## Type-Safe Event Emitter

```typescript
type EventMap = {
  'cliente:created': { id: string; nombre: string }
  'contrato:updated': { id: string; stage: string }
  'contrato:deleted': { id: string }
}

class TypedEventEmitter<T extends Record<string, any>> {
  private listeners: { [K in keyof T]?: Array<(data: T[K]) => void> } = {}

  on<K extends keyof T>(event: K, callback: (data: T[K]) => void): void {
    if (!this.listeners[event]) this.listeners[event] = []
    this.listeners[event]!.push(callback)
  }

  emit<K extends keyof T>(event: K, data: T[K]): void {
    this.listeners[event]?.forEach(cb => cb(data))
  }
}
```

## Type-Safe API Client

```typescript
type EndpointConfig = {
  '/api/clientes': {
    GET: { response: Cliente[] }
    POST: { body: CreateClienteDTO; response: Cliente }
  }
  '/api/clientes/:id': {
    GET: { params: { id: string }; response: Cliente }
    PUT: { params: { id: string }; body: Partial<Cliente>; response: Cliente }
    DELETE: { params: { id: string }; response: void }
  }
}

type ExtractResponse<T> = T extends { response: infer R } ? R : never
type ExtractBody<T> = T extends { body: infer B } ? B : never
type ExtractParams<T> = T extends { params: infer P } ? P : never
```

## Type Guards & Assertions

### Custom Type Guards
```typescript
function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isArrayOf<T>(
  value: unknown,
  guard: (item: unknown) => item is T
): value is T[] {
  return Array.isArray(value) && value.every(guard)
}
```

### Assertion Functions
```typescript
function assertDefined<T>(value: T | null | undefined, msg?: string): asserts value is T {
  if (value == null) throw new Error(msg ?? 'Value is null/undefined')
}

function processCliente(cliente: Cliente | null) {
  assertDefined(cliente, 'Cliente not found')
  // cliente is now Cliente (not null)
  console.log(cliente.nombre)
}
```

## Builder Pattern (Type-Safe)

```typescript
type RequiredKeys<T> = {
  [K in keyof T]-?: {} extends Pick<T, K> ? never : K
}[keyof T]

class Builder<T, S extends Partial<T> = {}> {
  private state = {} as S

  set<K extends keyof T>(key: K, value: T[K]): Builder<T, S & Record<K, T[K]>> {
    (this.state as any)[key] = value
    return this as any
  }

  build(this: RequiredKeys<T> extends keyof S ? this : never): T {
    return this.state as T
  }
}

// Uso: build() solo compila si todos los campos required estan seteados
const contrato = new Builder<{ id: string; monto: number; tipo?: string }>()
  .set('id', '1')
  .set('monto', 1500)
  .build() // OK — id y monto (required) estan seteados
```

## Type Testing (con Vitest)

```typescript
// contrato.test-d.ts
import { expectTypeOf } from 'vitest'
import type { Result, PipelineState } from './types'

test('Result type narrows correctly', () => {
  expectTypeOf<Result<string>>().toMatchTypeOf<
    { status: 'success'; data: string } | { status: 'error'; error: string }
  >()
})

test('PipelineState stage is exhaustive', () => {
  expectTypeOf<PipelineState['stage']>().toEqualTypeOf<
    'nuevo' | 'contactado' | 'propuesta' | 'negociacion' | 'ganado' | 'perdido'
  >()
})
```

## TS 5.4-5.5 Features

### `NoInfer<T>` Utility Type (5.4)
Prevents TypeScript from using a type parameter as an inference site. Essential when a callback should NOT influence generic resolution:
```typescript
// Sin NoInfer: validate() puede forzar T a un tipo incorrecto
function createStore<T>(initial: T, validate: (v: T) => boolean): T { return initial }

// Con NoInfer: T se infiere solo desde `initial`
function createStore<T>(initial: T, validate: (v: NoInfer<T>) => boolean): T { return initial }

// Caso CryptoDuels: el default no deberia ampliar el tipo del enum
function withDefault<T>(value: T | undefined, fallback: NoInfer<T>): T {
  return value ?? fallback
}
```

### Inferred Type Predicates (5.5)
TypeScript puede inferir `value is T` automaticamente en callbacks simples — sin necesidad de anotar el predicado:
```typescript
// Antes de 5.5: era necesario anotar manualmente
const isString = (v: unknown): v is string => typeof v === 'string'

// TS 5.5+: inferido automaticamente para null checks y equality checks simples
const addresses = ['0x123', null, '0xabc', undefined]
const validAddresses = addresses.filter(a => a !== null && a !== undefined)
// validAddresses: string[] — inferido sin type assertion

// Regla: funciona para null/equality checks. Checks con logica compleja siguen requiriendo predicado explicito.
```

## TS 5.8-5.9-6.0 Features

### Return Type Narrowing (5.8)
```typescript
// TS 5.8: el compilador narra el return type en conditionals
function getConfig(env: 'prod' | 'dev') {
  if (env === 'prod') return { url: 'https://api.prod.com', ssl: true } as const
  return { url: 'http://localhost:3000', ssl: false } as const
}
// Return type: { url: 'https://api.prod.com'; ssl: true } | { url: 'http://localhost:3000'; ssl: false }
```

### import defer (5.9)
```typescript
import defer * as heavyModule from './heavy-calculations'
// Modulo no se ejecuta hasta primer acceso a un export
const result = heavyModule.calculate(42)  // Aqui se ejecuta
// Solo funciona con --module preserve o esnext. No soporta named/default imports.
```

### Expandable Hovers (5.9)
En VS Code, los hovers de tipos ahora tienen botones `+`/`-` para expandir/colapsar tipos anidados profundos. Configurable via `js/ts.hover.maximumLength`. Reduce necesidad de navegar a archivos de definicion.

### --module node20 (5.9)
Opcion de modulo que refleja el comportamiento exacto de Node.js v20 (a diferencia de `nodenext` que evoluciona).

### Decorator Metadata — Stable (5.9)
TC39 Stage 3 decorator metadata es estable en 5.9. Usa `Symbol.metadata` — sin `reflect-metadata` polyfill. Nuevo API standard de decoradores (requiere `--experimentalDecorators: false`, que es el default):
```typescript
// Standard decorator con metadata (TS 5.9+)
function Log(target: ClassMethodDecoratorContext) {
  const { name, metadata } = target
  // metadata es Symbol.metadata del class — compartido entre todos los decorators de la clase
  if (!metadata['logged']) metadata['logged'] = []
  ;(metadata['logged'] as string[]).push(name as string)
}

class Service {
  @Log
  execute() { /* ... */ }
}

// Acceder metadata en runtime
console.log(Service[Symbol.metadata]) // { logged: ['execute'] }
```
> **Para CryptoDuels**: no usamos decoradores actualmente. Si los necesitas, usar standard decorators (5.9+), NO `experimentalDecorators`. NestJS/Angular siguen requiriendo `experimentalDecorators` — verificar compatibilidad de la lib antes de usar standard.

### TS 6.0 (estable 2026-03-17 — bridge release, ultimo JS-based)
TS 6.0 es la ultima version basada en JavaScript. Prepara migracion a TS 7.0 (Go-native, Q2 2026).

**Nuevos defaults (breaking):**
- `strict: true` por defecto
- `target` minimo `es2015` (ES5 eliminado)
- Module resolution default: `bundler` (ya no `node10` ni `classic`)
- `module` default: `esnext` (ESM)
- `types` default: `[]` (no auto-incluye `@types/*` — mejora build 20-50%)
- `"use strict"` siempre emitido en output no-ESM
- `module Foo {}` es hard error — usar `namespace Foo {}`

**Deprecations** (`"ignoreDeprecations": "6.0"` para mantener temporalmente):
- AMD/UMD/SystemJS module formats
- `--baseUrl` (migrar a `paths`)
- `moduleResolution: classic` eliminado
- Import assertions syntax (`assert {}`)

**Nuevas features:**
- `lib: es2025` — mueve `Promise.try`, Set methods, Iterator methods de `esnext` a `es2025`
- Temporal API types (reemplazo inmutable de `Date` — timezones, calendarios, nanosegundos)
- `RegExp.escape` y `Map.getOrInsert` types (ES2025 stage-4)
- `--stableTypeOrdering` flag — orden determinista de tipos para migrar a 7.0 (penaliza ~25% perf, solo para diagnostico)
- Mejor inferencia en funciones sin `this` (menos context-sensitivity)
- Type-checking mas estricto en generic JSX calls
- Arrow vs method syntax: resuelto discrepancia de type safety

**Post-6.0:** No habra 6.1. Solo patches 6.0.x criticos. TS 7.0 elimina todo lo deprecated en 6.0.

## Anti-Patterns

| Anti-pattern | Problema | Solucion |
|-------------|----------|----------|
| `any` everywhere | Pierde type safety | `unknown` + type guards |
| `as` casting excesivo | Oculta bugs | Discriminated unions, narrowing |
| Types recursivos sin limite | "Excessive stack depth" | Limitar con counter type param |
| Barrel exports masivos | Bundle bloat, circular deps | Import directo del modulo |
| `namespace` (legacy) | No tree-shakeable | ESM modules |
| Generics sin constraint | Types demasiado amplios | `<T extends Base>` |

## Best Practices

1. `unknown` sobre `any` — fuerza type checking
2. `interface` para object shapes — mejores error messages
3. `type` para unions y tipos complejos — mas flexible
4. Dejar que TS infiera cuando posible — menos ruido
5. `satisfies` para validar constraints preservando literals
6. Type guards sobre type assertions
7. Exhaustive checks con `never` en switch
8. Testear tipos complejos con `expectTypeOf` (Vitest)

### Anti-patrones
- **NO `boolean | true` en conditional types** — `true` es subtipo de `boolean`, la union es redundante y confunde al lector. Usar `extends boolean` directamente. Descubierto en enterprise-review 2026-02-27. Fix: `ConsentPreferences[K] extends boolean ? K : never`. Ver: `src/lib/consent.ts`
- **NO `satisfies z.ZodType<T>` sin assertion bidireccional** — `satisfies` solo verifica una direccion (schema output → interface). Si se agrega un campo al schema sin actualizar la interface, compila sin error. Fix: agregar `type _Out = z.output<typeof schema>; const _check: _Out extends T ? T extends _Out ? true : never : never = true`. Ver: `src/lib/consent.ts`
