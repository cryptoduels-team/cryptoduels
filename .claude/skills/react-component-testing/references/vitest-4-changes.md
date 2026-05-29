# Vitest 4 — Changes & Vitest 5 Horizon (CryptoDuels)

> Verificado: 2026-05-29

Vitest 4.0 (Oct 2025) and 4.1 (Mar 2026) shipped breaking changes that affect how we mock in tests.

---

## ⚠️ Vitest 5.0 — En beta (v5.0.0-beta.3, mayo 2026)

**No actualizar todavía.** `vitest@4.1` recibe parches activamente. Vitest 5 requiere **Node.js 22** y **Vite 6.4**.

Breaking changes confirmados a vigilar:
- `expect.poll` falla si la función no resuelve en tiempo (antes: timeout silencioso)
- `loupe.inspect` reemplazado por `pretty-format` — puede afectar snapshots existentes
- Opciones `sequential` en `test`/`suite` eliminadas → usar `concurrent: false` explícito
- Locators en Browser Mode ahora son objetos, no strings
- Entry points deprecated eliminados — revisar imports de `vitest/utils`, `vitest/reporters`, etc.
- `defaultAttachmentsDir` cambia a `.vitest/attachments/`

Nuevas funcionalidades en Vitest 5:
- `createReport` API + directorio `.vitest/` convention
- Istanbul coverage: opción `instrumenter` 
- `--project` negation para excluir instancias de browser
- `expect.poll` con timeout configurable (ahora falla — más correcto)

---

## Constructor mocks must be `function`/`class`
```ts
// ❌ FAILS in Vitest 4 — arrow function used as constructor
const MockClient = vi.fn(() => ({ connect: vi.fn() }));
new MockClient(); // throws: "is not a constructor"

// ✅ Use class or function declaration
const MockClient = vi.fn(class {
  connect = vi.fn();
});
new MockClient(); // works, instanceof checks pass
```

## `vi.restoreAllMocks` no longer affects automocks
Only restores spies created with `vi.spyOn`. If you `vi.mock('module')`, you must reset state explicitly via `vi.mocked(...).mockReset()` or `clearMocks: true` in config (we already enable this).

## `mockThrow` / `mockThrowOnce` (Vitest 4.1)
Concise way to make a mock throw — useful for testing error paths in CryptoDuels (e.g. wallet rejection, RPC failure):
```ts
const sendTx = vi.fn();
sendTx.mockThrowOnce(new Error('User rejected'));
// Next call throws once, then resumes default behavior
```

## `aroundEach` / `aroundAll` (Vitest 4.1)
Wrap each test or suite in setup/teardown logic. Useful when you need timing or instrumentation:
```ts
import { aroundEach } from 'vitest';

aroundEach(async (runTest) => {
  const start = performance.now();
  await runTest();
  // log slow tests
  if (performance.now() - start > 200) console.warn('slow test');
});
```

## `--detect-async-leaks` (Vitest 4.1)
Run with `vitest --detect-async-leaks` in CI or enable `detectAsyncLeaks: true` in `vitest.config.ts` to catch promises/timers that resolve after the test ends — common with WS/timer code in matchmaking and duel flows.

## React 19 error handler callbacks (RTL v16.2+ / v16.3.2 for correct types)
`onCaughtError`, `onRecoverableError`, `onUncaughtError` — see `references/react-19-patterns.md` for full API + examples.

```ts
// Quick suppressions (most common case):
render(<BoundaryWrapper />, { onCaughtError: () => {} });
render(<App />, { onRecoverableError: () => {} });
```

> Full `act` behavior table + error handler examples → `references/react-19-patterns.md`

## Vitest 4.1 — Test Tags
Filter and configure tests by tag. Useful for separating slow/integration tests in CI:

```ts
// Mark a test as slow
it('polls WS until duel resolves', { tags: ['slow'] }, async () => { ... });

// Run only slow tests
// vitest run --reporter=default --filter-tags=slow

// Apply per-tag config (e.g. different timeout)
// vitest.config.ts
export default defineConfig({
  test: {
    tags: {
      slow: { timeout: 10_000 },
    },
  },
});
```

CryptoDuels use cases: tag matchmaking/WS tests as `slow`, blockchain mocked tests as `unit`.

## Vitest 4.1 — Agent Reporter
Reduces AI agent token usage when running Vitest from Claude Code or other AI pipelines:
```bash
vitest run --reporter=agent
```
Add to CI scripts that are invoked by AI agents to keep context windows smaller.

## Vitest 4.1 — `doMock()` disposable
`vi.doMock()` now returns a disposable — auto-unmocks when the scope exits (useful with `using`):
```ts
it('temporarily mocks useWallet', async () => {
  using _mock = vi.doMock('@/wallet/hooks/useWallet', () => ({
    useWallet: () => ({ address: '0xABC', isConnected: true }),
  }));
  // mock active here
}); // auto-unmocked here
```

## Vitest 4.1 — `vitest list` (static collection)
List all tests without running them. Useful for dry-run planning in CI:
```bash
vitest list src/lobby/**/*.test.tsx
```

## Vitest 4.1 — Vite 8 support
Vitest 4.1+ supports Vite 8. No config changes needed — Vitest auto-detects the installed version.
