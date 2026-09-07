---
name: react-component-testing
description: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.3 App Router. Covers component rendering, user interactions, hook testing, TanStack Query mocking, async state, accessibility assertions, motion mocking, Vitest test tags, mockThrow, aroundEach/test.extend, detect-async-leaks, --repeats, toMatchScreenshot, vi.when(), jest-dom 7.0.1 matchers, jsdom 30 CSS changes, jsdom Node 22 compatibility, Vitest 5.0.0 stable (ecosystem, 15 breaking changes — repo pinned to 4.1.11), Vitest 4.1.11 (concurrency limit, security fix). Triggers on test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock motion, DataTable test, vitest tags, mockThrow, aroundEach, test.extend, detect-async-leaks, --repeats, toMatchScreenshot, visual regression, vi.when, delayed mock, toContainAnyBy, toContainOneBy, jsdom 30, jsdom node 22, Vitest 5 migration, toMatchTextContent.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.3 App Router"
---

# React Component Testing — CryptoDuels

> Verificado: 2026-09-07

## Stack

- Vitest **4.1.11** (`pool: 'forks'`), `@testing-library/react` **v16.3.2** (latest **16.3.3** — ver matriz de compatibilidad), `@testing-library/user-event` **v14.6.1**, `@testing-library/jest-dom` **v7.0.1**
- Environment: `jsdom` **30.0.1**, globals enabled. Requires Vite >= 6.4 and Node.js >= 22 (jsdom 30 / jest-dom 7.0 hard requirement).
- Tailwind **4.2.4** (pinned), `@shadcn/ui` latest — tokens via CSS variables, zero hex literals
- Next.js **16.3.x** App Router + RSC (proyecto en `^16.3.2`; stable actual **16.3.4**, 2026-08-31 — bugfix-only desde 16.3.0, no breaking; FlightReply optimization in React 19.2.8) (fuente: [Next v16.3.4](https://github.com/vercel/next.js/releases/tag/v16.3.4))

> **jsdom 30 — Node.js compatibility** (CRITICO para CryptoDuels): jsdom 30.x requiere Node **>= 22.22.2** (`^22.22.2 || >=26.0.0`). Si el worker de CryptoDuels corre sobre Node 20, **jsdom 30 es incompatible** — usar jsdom **v29.x** (ultima estable v29.7.x) como ambiente de testing. La alternativa: migrar dev/CI a Node 22.

> **Vitest 5.0.0 STABLE** (2026-09-03 — latest stable): Major release con ~15 breaking changes. **CryptoDuels permanece en Vitest 4.1.11** (pin de repo). Esta sección documenta el ecosistema para cuando el upgrade se planifique. (fuente: [v5.0.0 stable release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0))

> **Vitest 4.1.11** (2026-08-18 — repo-pinned stable; ecosistema en 5.0.0): Backports de seguridad y funcionalidad:
> - **Global concurrency limit revived** (PR [#10992](https://github.com/vitest-dev/vitest/pull/10992)): `--max-threads` / `--min-threads` restored for test lifecycle. Affects `pool: 'forks'` concurrency control. CryptoDuels ya usa `pool: 'forks'` — este fix mejora la estabilidad de worker pools bajo carga.
> - **Security: restrict redirect mocks to fs allowlist** (PR [#10974](https://github.com/vitest-dev/vitest/pull/10974)): `vi.mock` redirect de módulos vía `fs` ahora restringido a allowlist. Previene arbitrary file read via mock redirects. CryptoDuels no usa redirects — sin impacto.

> **Vitest 5.0.0 — Todos los breaking changes** (15+ verificados):
>
> 1. **Require Node.js 22 + Vite 6.4** (fuente: [PR #10178](https://github.com/vitest-dev/vitest/pull/10178))
> 2. **`toHaveTextContent` strict exact match** → usar `toMatchTextContent` para substring matching (fuente: [PR #10473](https://github.com/vitest-dev/vitest/pull/10473))
> 3. **Async assertions NOT awaited now FAIL** (ALTO impacto) — sin `await` o `waitFor` fallan en vez de pasar silenciosamente (fuente: [PR #10868](https://github.com/vitest-dev/vitest/pull/10868))
> 4. **`clearMocks: true` default** — ya en la config, no action needed (fuente: [PR #10613](https://github.com/vitest-dev/vitest/pull/10613))
> 5. **Inline projects extend root config by default** — cambio de comportamiento para vitest workspace projects (fuente: [PR #10750](https://github.com/vitest-dev/vitest/pull/10750))
> 6. **`vitest list` parses files statically by default** — afecta a CI jobs que usan `vitest list` para descubrimiento/colección de tests (fuente: [PR #11088](https://github.com/vitest-dev/vitest/pull/11088))
> 7. **`expect.poll` fails when function didn't resolve in time** — timeout behavior change (fuente: [PR #10233](https://github.com/vitest-dev/vitest/pull/10233))
> 8. **Hoistable methods must be top-level scope** — `vi.mock` hoisting más estricto (fuente: [PR #10460](https://github.com/vitest-dev/vitest/pull/10460))
> 9. **Benchmark public API rewritten** (fuente: [PR #10113](https://github.com/vitest-dev/vitest/pull/10113))
> 10. **`webdriverio` package removed** (fuente: [PR #10675](https://github.com/vitest-dev/vitest/pull/10675))
> 11. **Remove deprecated entry points** — import paths can change (fuente: [PR #10222](https://github.com/vitest-dev/vitest/pull/10222))
> 12. **Remove sequential test/suite options** in favor of concurrent (fuente: [PR #10198](https://github.com/vitest-dev/vitest/pull/10198))
> 13. **`@vitest/runner` inlined** — no longer published as separate package (fuente: [PR #10511](https://github.com/vitest-dev/vitest/pull/10511))
> 14. **Coverage provider switched to `@vitest/istanbuljs` packages** (fuente: [PR #11053](https://github.com/vitest-dev/vitest/pull/11053))
> 15. **Reporter output defaults to `.vitest/` directory** (fuente: [PR #10232](https://github.com/vitest-dev/vitest/pull/10232))
>
> Otros cambios:
> - `toMatchFileSnapshot` rejects using the same file as `toMatchSnapshot` (fuente: [PR #10978](https://github.com/vitest-dev/vitest/pull/10978))
> - `parseSpecifications` promoted out of experimental (fuente: [PR #11087](https://github.com/vitest-dev/vitest/pull/11087))
> - `clearCache` promoted out of experimental (fuente: [PR #11086](https://github.com/vitest-dev/vitest/pull/11086))
> - `vi.when().thenResolve()` accepts awaited values (fuente: [PR #11084](https://github.com/vitest-dev/vitest/pull/11084))
> - UI: enlace para abrir Playwright trace (fuente: [PR #11059](https://github.com/vitest-dev/vitest/pull/11059)) y suite-level report view (fuente: [PR #11038](https://github.com/vitest-dev/vitest/pull/11038))
> - `@sinonjs/fake-timers` actualizado con Temporal mocking (fuente: [PR #10654](https://github.com/vitest-dev/vitest/pull/10654))
> - `--changed` mode más eficiente para ci workflows (fuente: [PR #10866](https://github.com/vitest-dev/vitest/pull/10866))
> - Duration breakdown displayed as percentages (fuente: [PR #10820](https://github.com/vitest-dev/vitest/pull/10820))
>
> **Recomendación para CryptoDuels**: Mantener Vitest 4.1.11. Los dos breaking más impactantes son `toHaveTextContent` strict y async assertion failures. `vi.when()` ya es stable — se puede adoptar con Vitest 5. Upgrade path: usar `pnpm dlx @vitest/codemod migrate-v5` para codemods automáticos, luego auditar `toHaveTextContent`, `expect.poll` timeout behavior, y `vitest list` en CI.

> **jest-dom 7.0.1 patch** (2026-08-09): Bug fix — `vitest` como optional peer dependency (resolves install warning). No API changes vs 7.0.0. Los matchers `toContainAnyByRole` y `toContainOneByRole` son iguales. (fuente: [jest-dom v7.0.1 release](https://github.com/testing-library/jest-dom/releases/tag/v7.0.1))
>
> **jest-dom requires Node.js 22 minimum** (desde v7.0.0). CryptoDuels ya en Node 22 ✅.

> **jsdom 30 — Node.js requirement** (CRITICO para CryptoDuels): jsdom 30.x requiere Node **>= 22.22.2** (`^22.22.2 || >=26.0.0`). CryptoDuels ya en Node 22 ✅. No se necesitan workarounds. Source: [jsdom v30.0.0 release](https://github.com/jsdom/jsdom/releases/tag/v30.0.0)

### React & Next.js

- React 19.2.8 (Jul 2026) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code

> **Compatibility matrix** (CRITICO para CryptoDuels):
>
> | Package | Version actual (repo) | Ultima estable (ecosistema) | Node ≥ requirement | Match? |
> |---------|---------------|----------------|--------------------|--------|
> | Vitest | **4.1.11** (pinned) | **5.0.0** (2026-09-03) | 22+ (5.x) | ✅ pinned — upgrade pending |
> | jsdom | 30.0.1 | 30.0.1 | **22.22.2+** (30.x) | ✅ |
> | @testing-library/react | 16.3.2 | **16.3.3** | 18+ | ⚠️ upgrade candidate |
> | @testing-library/jest-dom | 7.0.1 | 7.0.1 | 22+ (7.0+) | ✅ |
>
> **@testing-library/react 16.3.3** (2026-08-27): evita el `act()` re-entrant al despachar eventos — reduce los warnings `act(...)` durante `userEvent` dispatch. Direct upgrade candidate (CryptoDuels sigue en 16.3.2; el rango `^16.3.2` ya resuelve 16.3.3 en instalaciones limpias). (fuente: [RTL v16.3.3 release](https://github.com/testing-library/react-testing-library/releases/tag/v16.3.3), PR [#1468](https://github.com/testing-library/react-testing-library/pull/1468))
>
> **Si el worker de CryptoDuels corre sobre Node 20**: jsdom 30 es incompatible.
> Dos opciones:
>
> 1. **jsdom v29.x** (recomendado para Node 20): `pnpm add -D jsdom@^29.7`. Las APIs son equivalentes excepto `CSS.escape()`/`CSS.supports()` (no disponibles en v29). Source: [jsdom v30.0.0 release](https://github.com/jsdom/jsdom/releases/tag/v30.0.0)
> 2. **Migrar a Node 22**: desbloquea jsdom 30 y Vitest 5. `CSS.escape()`, `CSS.supports()`, `background-position-x/y` support.

> **Vitest 5.0.0 STABLE** (2026-09-03 — latest stable): pre-release phase complete. La config de CryptoDuels cumple requirements (Node 22, clearMocks: true ✅). Ver arriba la lista completa de breaking changes en la seccion Stack, incluido el de `vitest list` que afecta a CI.

> React 19.2.8 (Jul 2026) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code

> **React 19.2.7 form deprecation**: `FormEvent` is deprecated in favor of `SubmitEvent` for form handler types. When typing form onSubmit callbacks:
> ```tsx
> // ❌ Deprecated in 19.2.7
> function MyForm({ onSubmit }: { onSubmit: (e: React.FormEvent) => void }) {}
> // ✅ Use SubmitEvent
> function MyForm({ onSubmit }: { onSubmit: (e: React.SubmitEvent) => void }) {}
> ```
> Note: this is a type deprecation only — it doesn't affect runtime behavior in tests.

> **React 19.2.7 Server Actions FormData fix** (#36566): Missing `FormData` entries in Server Actions was a regression introduced in 19.2.6. Fixed in 19.2.7. When testing Server Actions that receive FormData, ensure the mock properly constructs `FormData` with all expected keys. Tests using `vi.mock('next/actions', ...)` should verify the FormData payload matches what the browser sends — the fix ensures `formData.get()` / `formData.getAll()` return correct values.

> **React 19.2.8 RSC performance** (#37087): Performance improvements when decoding in React Server Components (FlightReply). This is a backend optimization for the RSC protocol — no test behavior changes, but test runs with heavy Server Component rendering may be slightly faster.

> **React Compiler compliance**: Do NOT use `useMemo`, `useCallback`, or `React.memo` in test helpers or test wrappers. The compiler handles memoization automatically.

> **`act` in React 19**: Import from `@testing-library/react` or `react` — NOT from `react-dom/test-utils` (deprecated). React 19 downgrades unwrapped-update warnings from `console.error` → `console.warn`. `render`, `renderHook`, and `fireEvent` are already wrapped in `act` by RTL — only use explicit `act()` for imperative state updates inside `renderHook`.

## 1. Setup

### Install

```bash
pnpm add -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom @vitejs/plugin-react
```

### `apps/web/vitest.config.ts`

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import path from 'path';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    pool: 'forks', // matches worker vitest convention
    clearMocks: true,
    restoreMocks: true,
    include: ['src/**/*.test.{ts,tsx}'],
    alias: {
      'motion/react': path.resolve(__dirname, 'src/test/__mocks__/motion.tsx'),
      'motion': path.resolve(__dirname, 'src/test/__mocks__/motion.tsx'),
    },
  },
});
```

> **Motion mock**: The file at `src/test/__mocks__/motion.tsx` replaces the entire `motion/react` and `motion` packages in tests. It strips motion-only props (`animate`, `initial`, `variants`, etc.), renders plain DOM elements, exposes `LazyMotion`/`MotionConfig` as data-attributes, and provides hooks like `useMotionValue`/`useTransform`/`useSpring`. No separate Framer Motion mock boilerplate needed.

### `src/test/setup.ts`

```ts
import '@testing-library/jest-dom';
```

## 2. File Conventions

- Unit: `src/lobby/ui/GameCard.test.tsx` (next to component)
- Integration: `src/wallet/__tests__/deposit-flow.test.tsx` (multi-component)
- Shared test utils: `src/test/render-utils.tsx`
- Mocks: `src/test/__mocks__/motion.tsx` (global motion package replacement)

## 3. Basic Patterns

### render + screen

```tsx
import { render, screen } from '@testing-library/react';
import { GameCard } from '@/lobby/ui/GameCard';

it('renders game name and marks active state', () => {
  render(<GameCard game={mockGame} isActive={true} onClick={vi.fn()} />);

  expect(screen.getByRole('button', { name: /cara o cruz/i })).toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### userEvent (prefer over fireEvent)

```tsx
import userEvent from '@testing-library/user-event';

it('calls onClick when clicked', async () => {
  const onClick = vi.fn();
  const user = userEvent.setup();
  render(<GameCard game={mockGame} onClick={onClick} />);

  await user.click(screen.getByRole('button'));
  expect(onClick).toHaveBeenCalledOnce();
});
```

### Async: findBy / waitFor

```tsx
// findBy = getBy + waitFor — use for elements that appear after async ops
const heading = await screen.findByRole('heading', { name: /saldo/i });

// waitFor for assertions that need polling
await waitFor(() => {
  expect(screen.getByText('100.00')).toBeVisible();
});
```

## 4. CryptoDuels Component Examples

### TierCard — selection state

```tsx
it('shows prize pool and fee', () => {
  render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  expect(screen.getByText(/ganar 1\.94/i)).toBeInTheDocument();
});

it('aria-pressed reflects selection', () => {
  const { rerender } = render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  rerender(<TierCard tier={tier} isSelected={true} onClick={vi.fn()} />);
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### BalanceCard — Link rendering

```tsx
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

it('renders balance and action links', () => {
  render(<BalanceCard balance="50.00" />);
  expect(screen.getByText('50.00')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /depositar/i })).toHaveAttribute('href', '/wallet/deposit');
});
```

## 5. Hook Testing

```tsx
import { renderHook, act } from '@testing-library/react';

it('tracks selected game', () => {
  const { result } = renderHook(() => useGameSelection('coin-flip'));
  expect(result.current.selectedId).toBe('coin-flip');

  act(() => {
    result.current.select('dice');
  });

  expect(result.current.selectedId).toBe('dice');
});

// Async hook
it('loads data asynchronously', async () => {
  const { result } = renderHook(() => useMyAsyncHook(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isLoaded).toBe(true));
});
```

## 6. TanStack Query

### Reusable test wrapper (`src/test/render-utils.tsx`)

```tsx
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function TestProviders({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>;
}

export function renderWithQuery(ui: React.ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: TestProviders, ...options });
}
```

### Usage

```tsx
it('displays balance from query', async () => {
  renderWithQuery(<BalanceCard balance="42.00" />);
  expect(screen.getByText('42.00')).toBeInTheDocument();
});

// Hook + Query
it('fetches duel history', async () => {
  const { result } = renderHook(() => useDuelHistory(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toHaveLength(3);
});
```

## 7. Accessibility

```tsx
screen.getByRole('button', { name: /conectar wallet/i });
screen.getByRole('dialog', { name: /depositar usdc/i });
screen.getByRole('status');

expect(element).toBeVisible();
expect(element).toHaveAccessibleName('Depositar');
expect(element).toHaveFocus();
expect(element).toBeDisabled();

// Keyboard navigation
await user.keyboard('{Tab}');
expect(screen.getByRole('button', { name: /depositar/i })).toHaveFocus();
```

## 8. Server Components & Server Actions

| Layer | How to test |
|-------|-------------|
| Async Server Component | Skip — use Playwright E2E |
| Sync Server Component | Render directly with RTL |
| Client children | Extract and test with RTL |
| Data-fetching logic | Test the `async function` directly |
| `'use server'` action | Test as plain async function; mock from client tests |

```tsx
// DON'T: render(<Page />) where Page is async
// DO: test the client child
render(<LobbyContent games={mockGames} onSelect={vi.fn()} />);
```

## 9. Vitest 4 — Features

### Constructor mocks must be `function`/`class`

```ts
// ❌ FAILS in Vitest 4
const MockClient = vi.fn(() => ({ connect: vi.fn() }));
new MockClient(); // throws: "is not a constructor"

// ✅
const MockClient = vi.fn(class {
  connect = vi.fn();
});
new MockClient(); // works, instanceof checks pass
```

### `vi.restoreAllMocks` no longer affects automocks

Only restores spies from `vi.spyOn`. For `vi.mock('module')`, reset explicitly via `vi.mocked(...).mockReset()` or `clearMocks: true` (already in config).

### `mockThrow` / `mockThrowOnce` (Vitest 4.1)

```ts
const sendTx = vi.fn();
sendTx.mockThrowOnce(new Error('User rejected'));
```

### Test tags (Vitest 4.1)

```ts
describe('lobby', { tags: ['frontend', 'ui'] }, () => {
  test('renders game card', { tags: ['quick'] }, () => {});
  test('filters by tier', { tags: ['ui'] }, () => {});
});

// Run subsets
// vitest run --tags frontend,ui
// vitest run --tags quick
// vitest run --exclude-tags db
```

Configure in `vitest.config.ts`:

```ts
test: {
  tags: [
    { name: 'db', timeout: 60_000 },
    { name: 'flaky', retry: process.env.CI ? 3 : 0 },
  ],
}
```

### `aroundEach` / `aroundAll` with `test.extend` (Vitest 4.1)

```ts
const test = baseTest.extend({
  db: async ({}, { onCleanup }) => {
    const db = await createTestDatabase();
    onCleanup(() => db.close());
    return db;
  },
});

test.aroundEach(async (runTest, { db }) => {
  await db.transaction(runTest);
});
```

### `--detect-async-leaks` (Vitest 4.1)

Run with `vitest --detect-async-leaks` or enable `detectAsyncLeaks: true` in config to catch promises/timers that resolve after test ends — common with WS/timer code.

### `--repeats` CLI (Vitest 4.1)

```bash
vitest run --repeats 5
```

### `onCaughtError` — suppress React 19 error boundary warnings

```ts
render(<BoundaryWrapper />, { onCaughtError: () => {} });
```

### Vitest 4.1.x hotfixes

- **4.1.11** (2026-08-18 — latest stable): Global concurrency limit for test lifecycle restored (PR [#10992](https://github.com/vitest-dev/vitest/pull/10992)), security fix: restrict redirect mocks to fs allowlist (PR [#10974](https://github.com/vitest-dev/vitest/pull/10974))
- **4.1.9** (Jun 2026): `importOriginal` with optimizer — fixed import resolution; Pool crash prevention — test runs no longer hang on worker crash; `vi.mock` hoisting for vite-plus/import — improved mock hoisting

### `toMatchScreenshot` (Vitest 4.0)

Visual regression for component screenshots:

```ts
it('renders GameCard', () => {
  render(<GameCard game={mockGame} />);
  expect(screen.getByRole('button')).toMatchScreenshot('game-card-normal');
});
```

Requires baseline images in `__screenshots__/`. Compare rendered DOM snapshots to detect visual regressions.

### jest-dom 7.0 — New matchers

Multiple element query matchers for accessibility testing:

```ts
// Match any of multiple elements (e.g., all game type icons)
expect(screen.container).toContainAnyByRole(['img', 'button']);

// Match exactly one element matching criteria
expect(screen.getByRole('status')).toContainOneByRole('alert');
```

Legacy matchers still available from jest-dom 6.x:
- `toBePartiallyPressed` — semantic button pressed state (v6.8)
- `toAppearBefore` / `toAppearAfter` — DOM order assertions (v6.9)
- `toHaveTextContent` — substring match (non-strict in 6.x, strict exact-match in Vitest 5 beta)

### `expect.assert` for type narrowing (Vitest 4.0)

Narrow assertion arguments to specific types — useful for numeric assertion counts in tests:

```ts
expect.assert(1); // Narrows: subsequent assertions must pass exactly 1
expect.hasAssertions(); // At least 1
```

### `vi.when()` — delayed mock implementations (Vitest 5.0 stable)

Promoted from beta to stable in Vitest 5.0. Defer mock resolution until a condition is met — useful for viem/Wagmi mocks that resolve after transaction confirmation:

```ts
const writeTx = vi.fn();
vi.when(() => writeTx.mock.calls.length > 0, async () => {
  return { hash: '0x1234...' };
});

// Vitest 5: thenResolve accepts awaited values
vi.when(() => writeTx.mock.calls.length > 0).thenResolve(
  Promise.resolve({ hash: '0x1234...' })
);
```

> **Nota**: `vi.when()` es stable en Vitest 5.0. En Vitest 4.x estaba en beta — usar con `--no-experimental-vi-when-enabled` o actualizar a Vitest 5. Para CryptoDuels: adoptar al upgrade a Vitest 5.

### Vitest 5.0.0 — Ecosystem features (actualizado 2026-09-07)

> **Status**: 5.0.0 stable (2026-09-03). See "Stack → Vitest 5.0.0" section above for full breaking changes. Key changes:
>
> - `toHaveTextContent` strict exact match → use `toMatchTextContent` for substring
> - `vi.mock` hoisting: must be at top level of test files (already follows convention ✅)
> - `clearMocks: true` now default (matches current config ✅)
> - Async assertions NOT awaited now FAIL the test (ALTO impacto)
> - Reporters output moved to `.vitest` directory by default
> - `webdriverio` package removed
> - Benchmark public API rewritten
> - Inline projects extend root config by default
> - Duration breakdown as percentages
> - Requires Node 22 + Vite 6.4+
> - `vi.when()` now stable (promoted from beta); `thenResolve` accepts awaited values
> - `vitest list` parses files statically by default — afecta a CI jobs que usan `vitest list`
> - `toMatchFileSnapshot` rejects the same file as `toMatchSnapshot`
> - Coverage provider switched to `@vitest/istanbuljs` packages
> - **Coverage `thresholds.perFile` accepts object config** — per-file threshold granularity (fuente: [v5.0.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0))
> - Spy preserves class mock prototype methods on instances (fuente: [PR #10910](https://github.com/vitest-dev/vitest/pull/10910))
> - Better promise support in expects and matchers (fuente: [PR #8266](https://github.com/vitest-dev/vitest/pull/8266))
>
> **Recomendación para CryptoDuels**: Mantener Vitest 4.1.11 (pin del repo). Usar `pnpm dlx @vitest/codemod migrate-v5` al planificar upgrade. Auditar `toHaveTextContent` strict, `expect.poll` timeout behavior, y `vitest list` en CI.

### Migration path: Vitest 4 → 5

| Change | Action | CryptoDuels impact |
|--------|--------|-------------------|
| Node 20 → 22 + Vite 6.4 | Upgrade dev environment | ✅ Already Node 22 |
| `toHaveTextContent` strict | Replace with `toMatchTextContent` where substring matching needed | Audit `src/**/*.test.{ts,tsx}` |
| `vi.mock` hoisting | Move `vi.mock()` calls to top level of test files | Already convention ✅ |
| `clearMocks` default | Already in config — no action needed | ✅ |
| Reporters → `.vitest/` | Update any reporter output file paths | Low impact |
| `vi.when()` beta→stable | Adopt when upgrading to Vitest 5 stable | Viem/Wagmi mock patterns |
| Async assertions no await fail | Review tests with async assertions — ensure `await` or `waitFor` | HIGH — audit all tests |
| `vitest list` static parsing | Revisar CI jobs que usen `vitest list` — ahora parsea archivos estáticamente | CI pipeline check |
| `toMatchFileSnapshot` file conflict | Verificar que ningún snapshot file se usa en ambos | Low impact |
| `expect.poll` timeout behavior | `expect.poll` fails when function didn't resolve in time | Audit polling tests |
| Hoistable methods top-level | Ensure `vi.mock`/`vi.spyOn` at top level | Already convention ✅ |
| Deprecated entry points removed | Update any deep imports from vitest packages | Low impact |
| Sequential → concurrent | Replace `sequential` with `concurrent` if used | Check test config |
| `@vitest/runner` removed | No direct imports expected | Low impact |
| Coverage `@vitest/istanbuljs` | Internal — no action needed | ✅ |
| Codemod | `pnpm dlx @vitest/codemod migrate-v5` | Run before manual audit |

## 10. CryptoDuels — Domain testing notes

| Flow | Pattern |
|---|---|
| Lobby `GameCard` / `TierCard` selection | `userEvent.click` + `aria-pressed` assertion |
| Wallet connect (Tanto Widget) | Mock `useWallet`/`useAccount` from Wagmi v2 |
| USDC deposit (exact approval) | Mock `useSimulateContract` + `useWriteContract`; assert exact-amount args |
| SIWE auth UI | Mock SIWE Server Action / fetch returning a nonce |
| Duel game UI (CoinFlip / Dice) | motion mock active — assert phase transitions via text/role |
| Duel result (`DuelResolved` event) | Mock `useWatchContractEvent`; push event via `act()` |
| Matchmaking polling (WS) | Mock `useWebSocket` hook with fake send/recv |

> NEVER assert raw USDC strings ("1000000") — components display formatted values (e.g. "1.94 USDC").

## 11. Anti-Patterns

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

### Mock next/navigation

```tsx
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/lobby',
  useSearchParams: () => new URLSearchParams(),
}));
```