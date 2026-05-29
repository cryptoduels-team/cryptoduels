# TS 6.0 Additions — Ejemplos detallados

Referenciado desde SKILL.md § "TS 6.0 — Novedades del sistema de tipos".

## Decorator Metadata con `Symbol.metadata`

TC39 Decorator Metadata (Stage 3 estable). No requiere `reflect-metadata` ni `emitDecoratorMetadata`.

```typescript
// Decorador que adjunta metadata estructurada
function Validate(target: ClassMethodDecoratorContext) {
  // Symbol.metadata disponible nativamente en TS 6.0
  const meta = target.metadata as Record<string, unknown>
  meta[String(target.name)] = { validated: true }
}

function Log(target: ClassMethodDecoratorContext) {
  const meta = target.metadata as Record<string, unknown>
  meta[String(target.name)] = { ...(meta[String(target.name)] as object), logged: true }
}

class DuelService {
  @Validate
  @Log
  settle(duelId: DuelId, winner: Address): void { /* ... */ }
}

// Acceso a metadata en runtime
const meta = DuelService[Symbol.metadata] as Record<string, { validated?: boolean; logged?: boolean }>
console.log(meta.settle) // { validated: true, logged: true }
```

### Cuándo usarlo en CryptoDuels

Actualmente el worker no usa ningún DI framework (NestJS/Angular), por lo que este patrón no aplica directamente. Relevante si en el futuro se incorpora:
- NestJS para el worker HTTP/WS
- Serialización automática de mensajes WS
- Validación de handlers con metadatos de tipo

---

## Nuevas lib additions — Ejemplos de uso

### Temporal API (`esnext.temporal`)

```typescript
// tsconfig.json: "lib": ["esnext", "esnext.temporal"] o "lib": ["esnext"]
// No requiere ningún paquete externo

// Timestamp inmutable para logs de duelos
const now: Temporal.Instant = Temporal.Now.instant()
const createdAt = now.epochMilliseconds  // bigint

// Comparación de timestamps (relevante para timeouts de duel)
const duelExpiry = now.add({ minutes: 10 })
const isExpired = Temporal.Instant.compare(Temporal.Now.instant(), duelExpiry) > 0

// ZonedDateTime para UI (mostrar hora local del jugador)
const localTime = Temporal.Now.zonedDateTimeISO()
```

### Map Upsert (`Map.getOrInsert` / `getOrInsertComputed`)

```typescript
// Antes: patrón verbose
if (!cache.has(playerAddress)) {
  cache.set(playerAddress, await fetchBalance(playerAddress))
}
const balance = cache.get(playerAddress)!

// TS 6.0: atómico y type-safe
const cache = new Map<Address, Amount>()

// Valor estático
cache.getOrInsert(playerAddress, 0n as Amount)

// Valor computado (solo llama la función si la key no existe)
const balance = await cache.getOrInsertComputed(
  playerAddress,
  async (addr) => fetchBalance(addr) as Promise<Amount>
)
```

### RegExp.escape (`es2025`)

```typescript
// Relevante para validación de inputs antes de usarlos en regex
// Anti-pattern: el usuario puede inyectar metacaracteres regex
const raw = userInput  // e.g. "0x(abc" — el paréntesis rompería el regex

// Con RegExp.escape:
const safeInput = RegExp.escape(raw)  // "0x\(abc"
const pattern = new RegExp(`^${safeInput}$`)
pattern.test(someValue)  // seguro
```

### `dom` absorbe `dom.iterable` / `dom.asynciterable`

```typescript
// tsconfig.json antes (TS 5.x):
{
  "lib": ["esnext", "dom", "dom.iterable", "dom.asynciterable"]
}

// tsconfig.json ahora (TS 6.0):
{
  "lib": ["esnext", "dom"]  // dom.iterable y dom.asynciterable incluidas automáticamente
}
```
