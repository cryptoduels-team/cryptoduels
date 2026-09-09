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
