# Vitest 4 — Mock changes (relevant for CryptoDuels)

Vitest 4.0 (Oct 2025) and 4.1 (Mar 2026) shipped breaking changes that affect how we mock in tests.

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

## Vitest 4.1 — Vite 8 support
Vitest 4.1+ supports Vite 8. No config changes needed — Vitest auto-detects the installed version.
