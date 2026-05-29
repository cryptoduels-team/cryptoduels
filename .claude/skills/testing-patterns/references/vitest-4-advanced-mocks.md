# Vitest 4 — Advanced Mocks & Concurrency Reference

> Complemento de `SKILL.md` sec. 6 y 8d. Verificado 2026-05-22.
> Versión mínima: **Vitest 4.1.0**. Para breaking changes generales de V4, ver `vitest-v4-config.md`.

## 1. `vi.hoisted` — variables compartidas con `vi.mock`

`vi.mock` se hoista al tope del archivo (antes de los `import`). Por tanto, no puede referenciar variables declaradas en el cuerpo del test. `vi.hoisted()` define variables que también se hoistan, permitiendo compartirlas con el factory de `vi.mock`.

```typescript
// ✅ Patrón correcto: vi.hoisted para compartir estado con vi.mock
const { mockResolve, mockReject } = vi.hoisted(() => ({
  mockResolve: vi.fn(),
  mockReject: vi.fn(),
}))

vi.mock('@/lib/viem-client', () => ({
  getPublicClient: vi.fn(() => ({
    readContract: mockResolve,
  })),
}))

test('uses hoisted mock', async () => {
  mockResolve.mockResolvedValueOnce(1_000_000n)
  const balance = await getBalance('0xABCD')
  expect(balance).toBe(1_000_000n)
})
```

> **Regla**: no importar nada dentro de `vi.hoisted` — los imports ya se hoistan. Solo usarlo para definir `vi.fn()` compartidos.

## 2. `vi.mock` factory — patrón positivo (no solo anti-pattern)

El factory de `vi.mock` recibe `importOriginal` para mezclar la implementación real con mocks selectivos:

```typescript
// Mezclar real + mock — solo reemplazar lo que importa al test
vi.mock('@/lib/ronin-provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ronin-provider')>()
  return {
    ...actual,
    signTransaction: vi.fn().mockResolvedValue('0xSIGNED'),
  }
})
```

**Checklist antes de escribir el factory**:
- Verificar los campos del tipo real — `vi.mock` bypasses TypeScript
- No reimplementar lógica de producción en el mock — solo `vi.fn()` con valor fijo
- Un factory por archivo de test; no compartir entre tests sin `vi.hoisted`

## 3. `test.concurrent` — cuándo y con qué restricciones

`test.concurrent` corre tests dentro de un `describe` en paralelo (mismo worker thread).

```typescript
describe('read-only queries (no shared state)', () => {
  test.concurrent('player balance', async ({ expect }) => {
    // ✅ expect del test context, no global — obligatorio en concurrent
    expect(await getBalance('0xAAA')).toBe(1_000_000n)
  })
  test.concurrent('duel state', async ({ expect }) => {
    expect(await getDuelState('duel-1')).toBe('open')
  })
})
```

| Regla | Detalle |
|-------|---------|
| `expect` del context | Usar `{ expect }` de los args, NO el global — snapshots y assertions se asocian al test correcto |
| `onTestFinished` | Reemplaza `afterEach` en tests concurrentes — `afterEach` global no rastrea concurrent |
| No shared mutable state | Variables `let` en `describe` sin reset → race condition |
| Recursos externos (DB, WS) | Usar `fileParallelism: false` o fixtures aislados por test |
| Tests síncronos | `.concurrent` en tests síncronos → se ejecutan igual de secuencial |

> **CryptoDuels**: `test.concurrent` es seguro para queries de lectura (balances, estado de duelos). **Nunca** para tests que muten estado del worker, escriban en DB, o cambien mocks globales.

## 4. `test.concurrent` + `test.extend` fixtures

Los fixtures de `test.extend` son instanciados por test — safe para concurrent:

```typescript
const test = base.extend<{ client: PublicClient }>({
  client: async ({}, use) => {
    const c = createPublicClient({ transport: http(SAIGON_RPC) })
    await use(c)
  },
})

// Cada test concurrent recibe su propia instancia de `client`
test.concurrent('reads block number', async ({ client, expect }) => {
  expect(await client.getBlockNumber()).toBeGreaterThan(0n)
})
```

## 5. `aroundEach` / `aroundAll` — contexto por test y por suite (v4.1)

Nuevos hooks que envuelven la ejecución en lugar de ejecutar setup/teardown separados. Ideales para **DB transactions auto-rollback** y **tracing spans**.

### `aroundEach` — transacción por test

```typescript
import { aroundEach, test } from 'vitest'

// Cada test se ejecuta dentro de una transacción — si el test pasa o falla,
// la transacción se revierte automáticamente. No contamina el estado de BD.
aroundEach(async (runTest) => {
  await db.transaction(runTest)
})

test('inserta usuario sin persistir', async () => {
  await db.insert({ name: 'Alice' })
  // El insert se revierte al salir del bloque aroundEach
})
```

> **Comparación con `beforeEach`/`afterEach`**: la ventaja es que el rollback está garantizado incluso si el test lanza una excepción — no depende de que `afterEach` se ejecute.

### `aroundAll` — contexto para toda la suite (tracing, AsyncLocalStorage)

```typescript
import { AsyncLocalStorage } from 'node:async_hooks'
import { aroundAll, describe, test } from 'vitest'

const traceStore = new AsyncLocalStorage<{ spanId: string }>()

aroundAll(async (runSuite) => {
  await traceStore.run({ spanId: 'test-suite-root' }, runSuite)
})

test('accede al span del store', () => {
  expect(traceStore.getStore()?.spanId).toBe('test-suite-root')
})
```

### Orden de ejecución

```
aroundAll.before
  beforeAll
  aroundEach.before → beforeEach → test → afterEach → aroundEach.after  (× N tests)
  afterAll
aroundAll.after
```

### Reglas clave

| Regla | Detalle |
|-------|---------|
| Obligatorio llamar `runTest()` / `runSuite()` | Si no se llama, el hook falla y los tests se omiten |
| Timeout independiente | Se aplica por separado a setup (antes de run) y teardown (después) |
| `aroundEach` + fixtures | Los fixtures de `test.extend` se instancian ANTES del hook — pueden pasarse a `aroundEach` vía contexto |
| Hooks suite-level (`aroundAll`, `beforeAll`) | Solo acceden a fixtures de scope `file` o `worker`. Test-scoped fixtures no disponibles aquí |
| Multiple hooks | Se anidan: el primero declarado queda más al exterior |

> **CryptoDuels**: usar `aroundEach` con `db.transaction(runTest)` en tests de integración del worker que toquen Redis o estado persistido. Garantiza aislamiento sin `beforeEach` + `afterEach` acoplados.

## Resources

- [Vitest Mocking Modules](https://vitest.dev/guide/mocking/modules) — `vi.hoisted`, `importOriginal`
- [Vitest Parallelism Guide](https://vitest.dev/guide/parallelism) — `test.concurrent` constraints
- [Vitest Test Context](https://vitest.dev/guide/test-context) — `expect` en concurrent, `onTestFinished`
- [Vitest Hooks API](https://vitest.dev/api/hooks) — `aroundEach`, `aroundAll`, lifecycle completo
- [Vitest Lifecycle Guide](https://vitest.dev/guide/lifecycle) — orden de ejecución detallado
- [Mergify: Flaky tests in Vitest](https://mergify.com/learn/flaky-tests/vitest) — patrones de flakiness
