# Advanced Patterns (Generic Utilities)

Patrones avanzados de TypeScript sin dependencia del dominio CryptoDuels. Referenciados desde SKILL.md.

## Type-Safe API Client

```typescript
type EndpointConfig = {
  '/api/duels': {
    GET: { response: Duel[] }
    POST: { body: CreateDuelParams; response: Duel }
  }
  '/api/duels/:id': {
    GET: { params: { id: DuelId }; response: Duel }
    DELETE: { params: { id: DuelId }; response: void }
  }
}

type ExtractResponse<T> = T extends { response: infer R } ? R : never
type ExtractBody<T> = T extends { body: infer B } ? B : never
type ExtractParams<T> = T extends { params: infer P } ? P : never

async function apiCall<
  P extends keyof EndpointConfig,
  M extends keyof EndpointConfig[P]
>(
  path: P,
  method: M,
  options?: ExtractBody<EndpointConfig[P][M]>
): Promise<ExtractResponse<EndpointConfig[P][M]>> {
  // implementation
  throw new Error('not implemented')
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

// build() solo compila si todos los campos required están seteados
interface CreateDuelParams {
  gameType: 'vrf' | 'skill'
  amount: Amount
  opponentAddress: Address
  expiresAt?: number
}

const params = new Builder<CreateDuelParams>()
  .set('gameType', 'vrf')
  .set('amount', 1000000n as Amount)
  .set('opponentAddress', '0xabc' as Address)
  .build() // OK — campos required seteados
```

## Recursion Depth Survival

TypeScript impone tres límites al sistema de tipos que causan TS2589 ("Type instantiation is excessively deep"):

| Límite | Valor |
|--------|-------|
| Profundidad de instanciación de tipos | ~50 niveles |
| Tail recursion depth (hard limit) | 1 000 |
| Template literal recursivo (práctico) | Falla ~24 chars (`infer Char` + `infer Rest` = 2 instancias/nivel) |

### Problema: recursión head-recursive

```typescript
// Extrae union de caracteres — falla con strings >24 chars
type GetChars<S extends string> =
  S extends `${infer Char}${infer Rest}` ? Char | GetChars<Rest> : never
```

### Solución 1: tail recursion con acumulador

Introduce un parámetro `Acc` para que TS aplique TCO (tail-call optimization) interno:

```typescript
type GetChars<S extends string, Acc = never> =
  S extends `${infer Char}${infer Rest}`
    ? GetChars<Rest, Acc | Char>
    : Acc
```

### Solución 2: counter explícito con tuple

Para tipos recursivos arbitrariamente profundos (DeepReadonly, Path, etc.) — usa un tuple como contador:

```typescript
type TupleOf<N extends number, T extends unknown[] = []> =
  T['length'] extends N ? T : TupleOf<N, [...T, unknown]>

// Depth counter: si Depth['length'] >= MaxDepth, corta
type MaxDepth = TupleOf<20>  // corta a profundidad 20

type DeepReadonlySafe<T, Depth extends unknown[] = []> =
  Depth['length'] extends MaxDepth['length']
    ? T
    : T extends object
      ? { readonly [P in keyof T]: DeepReadonlySafe<T[P], [...Depth, unknown]> }
      : T
```

### Regla práctica para CryptoDuels

- `Path<T>` sobre estructuras de config planas (≤3 niveles) → seguro sin counter.
- `DeepReadonly<T>` sobre el estado del duel → usar `DeepReadonlySafe` con max 10–15.
- Template literal sobre hashes `0x${string}` → sin recursión carácter a carácter, siempre prefijo + rest.

---

## Type-Safe Event Emitter

```typescript
type EventMap = {
  'duel:created': { duelId: DuelId; players: [Address, Address] }
  'duel:matched': { duelId: DuelId; block: number }
  'duel:settled': { duelId: DuelId; winner: Address; amount: Amount }
  'tx:confirmed': { txHash: TxHash; block: number }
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
