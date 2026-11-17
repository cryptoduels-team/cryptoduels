## 9. Borde wallet — harness, no `vi.mock('wagmi')`

El camino sancionado es `src/test/wagmi-harness.tsx`: `WagmiProvider` + connector `mock` de wagmi + `http()` reales, con las respuestas JSON-RPC guionizadas. El test solo aporta el guión, nunca el módulo.

```tsx
// ✅ el harness monta el árbol real; solo las respuestas están guionizadas
render(<DepositPanel />, { wrapper: ({ children }) => <Harness>{children}</Harness> });
await settle();                                  // la cuenta se conecta en un efecto
await user.click(screen.getByRole('button', { name: /depositar/i }));
expect(await screen.findByRole('status')).toMatchTextContent(/confirm/i);
```

Tres trampas que el harness ya resuelve y que un mock de módulo esconde: Multicall3 debe eliminarse en `contracts.multicall3` (si no, `readContract` se batchea por `aggregate3` y revienta con "Position 32 is out of bounds"); `WagmiProvider` llama `reconnect()` al montar y tumba una conexión previa; y la cuenta se conecta en un efecto, así que hay que `await settle()` antes de actuar.

```tsx
// ❌ deuda existente (27 archivos), NO patrón. Un cambio en cómo el hook envía la tx
// no rompe ningún test porque el módulo entero está sustituido. TESTING-GUIDELINES T1.
vi.mock('wagmi', () => ({ useWriteContract: () => ({ writeContract: vi.fn() }) }));
```

### `vi.when(spy)` — comportamiento por argumentos (Vitest 5.0)

```tsx
const readBalance = vi.fn();

vi.when(readBalance)
  .calledWith('0xabc')                 // deep equal, admite expect.any / expect.objectContaining
  .thenResolve(BigInt('5000000000'))
  .calledWith('0xdef')
  .thenThrow(new Error('RPC down'));
```

Sin `calledWith` se cae a la implementación original (default `onUnmatched: 'passthrough'`). Detalle y `toHaveBeenExhausted`: [docs `vi.when`](https://vitest.dev/api/vi#vi-when).

## 10. Motion Mocking

```tsx
vi.mock('motion/react', () => {
  const m = {
    div: (props: any) => React.createElement('div', props, props.children),
    span: (props: any) => React.createElement('span', props, props.children),
  };
  return { default: m, ...m };
});
```

> **Global mock**: `src/test/__mocks__/motion.tsx` handles this via `resolve.alias`. Only needed in tests that import motion directly without the alias target. Motion 14.8.0 resuelto; `stepFrames` (14.6.0+) no está expuesto por el mock.

## 11. Coverage Gates (GATE-A)

Coverage thresholds are **enforced in CI**. Baseline after Vitest 5 migration (2026-09-20):

| Metric | Baseline | Floor (baseline − 2pp) |
|--------|----------|----------------------|
| Statements | 89.76% | 87.76% |
| Branches | 85.82% | 83.82% |
| Functions | 90.06% | 88.06% |
| Lines | 91.38% | 89.38% |

```bash
# Run with coverage
pnpm test:coverage

# Check if thresholds pass (CI does this automatically)
pnpm test:run --coverage --coverage.thresholds.statements=87 --coverage.thresholds.branches=83
```

> Historical aspirational values (91.9/87.42/91.59/93.09, vigencia 2026-05-14) were never enforced by CI. Only the measured-realistic floors apply.

## 12. Multiple Test Configs

CryptoDuels uses multiple Vitest configs for different test categories:

| Config | Location | Purpose |
|--------|----------|---------|
| Unit (web) | `apps/web/vitest.config.mts` | React component tests (`src/**` + `app/**`) |
| Property (web) | `apps/web/vitest.property.config.mts` | fast-check |
| Unit (worker) | `apps/worker/vitest.config.ts` | backend, `environment: 'node'` |
| Integration (worker) | `apps/worker/vitest.integration.config.ts` | integración |
| Property (worker) | `apps/worker/vitest.property.config.ts` | fast-check |
| Wire (worker) | `apps/worker/vitest.wire.config.ts` | contrato de mensajes WS |
| Shared | `packages/shared/vitest.config.ts` | tipos/schemas/state machines |
| Property (shared) | `packages/shared/vitest.property.config.ts` | fast-check |

## 13. RSC & Server Components

> React 19.3.1 + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code.

> **`act` in React 19**: Import from `@testing-library/react` or `react` — NOT from `react-dom/test-utils` (deprecated). React 19 downgrades unwrapped-update warnings from `console.error` → `console.warn`.

> **`onCaughtError`** — suppress React 19 error boundary noise:
> ```tsx
> render(<BoundaryWrapper />, { onCaughtError: () => {} });
> renderHook(() => useRiskyHook(), { wrapper: BoundaryWrapper, onCaughtError: () => {} });
> ```

> **RTL 16.3.3**: avoids re-entrant `act()` during `userEvent` dispatch — reduces `act(...)` warnings (PR [#1468](https://github.com/testing-library/react-testing-library/pull/1468)).

### Testing `use(promise)` — Suspense

```tsx
it('renders resolved value from use()', async () => {
  const userPromise = Promise.resolve({ name: 'Alice' });
  render(
    <Suspense fallback={<span>Loading…</span>}>
      <UserName userPromise={userPromise} />
    </Suspense>
  );
  expect(await screen.findByText('Alice')).toBeInTheDocument();
});
```

## 14. jsdom — Node.js requirement

jsdom 30.1.3 y 31.x declaran el mismo rango: `"node": "^22.22.2 || ^24.15.0 || >=26.0.0"` ([jsdom v30.1.3 package.json](https://github.com/jsdom/jsdom/blob/v30.1.3/package.json)). CryptoDuels corre Node **24.21.0** ✅; un 24.14.x queda fuera del rango.

Para migrar a jsdom 31.0.1: `@napi-rs/canvas` v1.0.13+ como devDependency, y revisar suites que dependan de parsing asíncrono (`JSDOM.fromURL()` espera `DOMContentLoaded`).

## 15. Visual Regression

### toMatchScreenshot (Vitest 4.0+)

```ts
it('renders GameCard', () => {
  render(<GameCard game={mockGame} />);
  expect(screen.getByRole('button')).toMatchScreenshot('game-card-normal');
});
```

Requires baseline images in `__screenshots__/`.

### Playwright Traces (Vitest 5.0+)

```ts
import { test, expect } from 'vitest';

test('debug with trace', { preserveOutput: 'always' }, async () => {
  // ... test body
  // Vitest 5 UI: open Playwright trace from viewer header
});
```

Vitest 5.0.1 adds trace attempts selector to viewer header and focused trace view layout mode. 5.0.2 adds `toMatchObject` asymmetric matcher support.

## Anti-Patterns

| Anti-pattern | Fix |
|---|---|
| `render(<Page />)` for async Server Component | Test client children separately |
| `fireEvent.change(input, { target: { value: 'x' } })` | `await user.type(input, 'x')` |
| Missing `await` on `userEvent` calls | Always `await user.click(...)` |
| Single `QueryClient` across tests | New `QueryClient` per test |
| Not disabling retries | `retry: false` in test `QueryClient` |
| Testing Tailwind classes | Test behavior via roles/text |
| Asserting `container.innerHTML` | Assert via `screen` queries |
| Forgetting to mock `next/link`, `next/navigation` | `vi.mock('next/navigation', ...)` |
| `toHaveTextContent` substring matching (Vitest 5) | Use `toMatchTextContent` instead |
| Async assertions without await (Vitest 5) | Add `await` or wrap in `waitFor` |
| `clearMocks: true` removes import-time mocks | Keep `clearMocks: false` in config |
| Mocking `motion` and `motion/react` separately | Use single alias target in config |

## Reference material

