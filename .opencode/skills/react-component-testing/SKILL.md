---
name: react-component-testing
description: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.3 App Router. Covers component rendering, user interactions, hook testing, TanStack Query mocking, async state, accessibility assertions, motion mocking, Vitest 4/5 test tags, mockThrow, aroundEach/test.extend, detect-async-leaks, --repeats, toMatchScreenshot, vi.when(), jest-dom 7.0.1 toContainAnyBy/toContainOne, jsdom 30+ CSS changes, Node 22 requirement, Vitest 5 RC2 breaking changes, CSP snapshot support, temporal mocks, Tailwind 4.3+ features. Triggers on test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock motion, DataTable test, vitest tags, mockThrow, aroundEach, test.extend, detect-async-leaks, --repeats, toMatchScreenshot, visual regression, vi.when, delayed mock, toContainAnyBy, toContainOneBy, jsdom 30, Vitest 5, Vitest 5 RC2, CSP snapshot, temporal mock, Tailwind 4.3.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.3 App Router"
---

# React Component Testing — CryptoDuels

> Verificado: 2026-08-18

## Stack

- Vitest **4.1.10** (`pool: 'forks'`), `@testing-library/react` **v16.3.2**, `@testing-library/user-event` **v14.6.1**, `@testing-library/jest-dom` **v7.0.1**
- Environment: `jsdom` **30.0.1**, globals enabled. Requires Vite >= 6.0 and Node.js >= 22 (jsdom 30 / jest-dom 7.0 hard requirement).
- Tailwind **4.2.4** (pinned), `@shadcn/ui` latest — tokens via CSS variables, zero hex literals
- Next.js **16.3.0** App Router + RSC (FlightReply optimization in React 19.2.8)

> **jest-dom 7.0.1** (Jul 2026): Patch release — `vitest` as optional peer dep (no breakage, already works with Vitest 5+). Matchers `toContainAnyByRole` / `toContainOneByRole` from 7.0.0 unchanged. Source: [jest-dom PR #733](https://github.com/testing-library/jest-dom/pull/733)

> **jsdom 30 — Node.js compatibility** (CRITICO para CryptoDuels): jsdom 30.x requiere Node **>= 22.22.2** (`^22.22.2 || >=26.0.0`). Si el worker de CryptoDuels corre sobre Node 20, **jsdom 30 es incompatible** — usar jsdom **v29.x** (ultima estable v29.7.x) como ambiente de testing. La alternativa: migrar dev/CI a Node 22.

> **Vitest 5.0 RC2** (Aug 2026, no stable yet): breaking changes must be addressed before upgrade — async assertions must be awaited, inline projects extend root config by default, clearMocks default true, reporters output to `.vitest/`, plus new features. Node 22 + Vite 6.4+ required.

### React & Next.js

- React 19.2.8 (Jul 2026) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code

> **Compatibility matrix** (CRITICO para CryptoDuels):
>
> | Package | Version actual | Ultima estable | Node ≥ requirement | Match? |
> |---------|---------------|----------------|--------------------|--------|
> | Vitest | 4.1.10 | 4.1.10 (stable) / 5.0.0-rc2 | 20+ (4.x) / **22+ (5.x)** | ⚠️ |
> | jsdom | 30.0.1 | 30.0.1 | **22.22.2+** (30.x) | ⚠️ |
> | @testing-library/react | 16.3.2 | 16.3.2 | 18+ | ✅ |
> | @testing-library/jest-dom | 7.0.1 | 7.0.1 | 18+ | ✅ |
>
> **Si el worker de CryptoDuels corre sobre Node 20**: jsdom 30 es incompatible.
> Dos opciones:
>
> 1. **jsdom v29.x** (recomendado para Node 20): `pnpm add -D jsdom@^29.7`. Las APIs son equivalentes excepto `CSS.escape()`/`CSS.supports()` (no disponibles en v29). Source: [jsdom v30.0.0 release](https://github.com/jsdom/jsdom/releases/tag/v30.0.0)
> 2. **Migrar a Node 22**: desbloquea jsdom 30 y Vitest 5. `CSS.escape()`, `CSS.supports()`, `background-position-x/y` support.

> ### Vitest 5.0 RC2 — Breaking changes (breaking changes confirmed, must be addressed before upgrade)
>
> **1. `unhandledRejection` → AssertionFailure** (BREAKING)
> - `await expects` must be awaited; returning a Promise in an assertion body throws `AssertionFailure` instead of silently ignoring
> - Any assertion like `expect(promise).resolves.toBe(...)` without `await` will error
> - Fix: wrap assertions with Promises in `await`: `await expect(promise).resolves.toBe(...)`
> - Source: [vitest PR #10868](https://github.com/vitest-dev/vitest/pull/10868)
>
> **2. Inline projects extend root config by default** (BREAKING)
> - Config from inline project files now extends parent vitest.config by default
> - Previously: inline projects were independent
> - Fix: add `extend: false` to inline project config if isolation is needed
> - Source: [vitest PR #10750](https://github.com/vitest-dev/vitest/pull/10750)
>
> **3. `clearMocks: true` default** (BREAKING — matches current config ✅)
> - Mocks are now cleared before each test automatically
> - CryptoDuels already has `clearMocks: true` in vitest.config.ts ✅
> - Source: [vitest PR #10613](https://github.com/vitest-dev/vitest/pull/10613)
>
> **4. Reporter output moved to `.vitest/` dir** (BREAKING)
> - Reporters now output to `.vitest/` by default (previously `.` or `coverage/`)
> - Fix: update any paths referencing old reporter output locations
> - Source: [vitest PR #10621](https://github.com/vitest-dev/vitest/pull/10621)
>
> ### Vitest 5.0 RC2 — New features
>
> **5. Temporal mocks without fake timers** (FEATURE)
> - `vi.useFakeTimers()` is no longer required for temporal mocks (e.g. mocking `Date`, `setTimeout`)
> - New: mock time-related functions with `vi.mocked(Date).mockImplementation(...)` directly
> - Source: [vitest PR #10757](https://github.com/vitest-dev/vitest/pull/10757)
>
> **6. Better promise support in expects/matchers** (FEATURE)
> - Matchers can return Promises natively — no need to wrap in `await expect(...)` in most cases
> - Useful for async matchers on viem/Wagmi results
> - Source: [vitest PR #8266](https://github.com/vitest-dev/vitest/pull/8266)
>
> **7. CSP snapshot support (no unsafe-eval)** (FEATURE)
> - Snapshot assertions now work under strict CSP without inline scripts
> - Useful for CryptoDuels production CSP policies
> - Source: [vitest PR #10665](https://github.com/vitest-dev/vitest/pull/10665)
>
> **8. Performance: vm pools + v8 coverage reports** (PERFORMANCE)
> - vm pools provide faster test isolation (alternative to workers/forks)
> - Coverage v8 reports generated natively (faster, fewer false positives)
> - Source: [vitest PR #10708](https://github.com/vitest-dev/vitest/pull/10708), [#10506](https://github.com/vitest-dev/vitest/pull/10506)
>
> ### Vitest 5.0 RC2 — Migration checklist for CryptoDuels
>
> | Change | Action |
> |--------|--------|
> | `await expects` assertion | ✅ Already correct — all RTL `await waitFor(...)` and `findBy*` are awaited |
> | Inline project config extend | ⚠️ If using inline vitest workspaces, verify isolation with `extend: false` |
> | `clearMocks: true` default | ✅ Already in config — no action needed |
> | Reporter output `.vitest/` | ⚠️ Update CI/golden paths if referencing old reporter output |
> | Node 22 + Vite 6.4+ | 🔲 Upgrade dev/CI to Node 22 (jsdom 30 also requires this) |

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

### Vitest 4.1.9 hotfixes (Jun 2026)

- `importOriginal` with optimizer — fixed import resolution
- Pool crash prevention — test runs no longer hang on worker crash
- `vi.mock` hoisting for vite-plus/import — improved mock hoisting

### `toMatchScreenshot` (Vitest 4.0)

Visual regression for component screenshots:

```ts
it('renders GameCard', () => {
  render(<GameCard game={mockGame} />);
  expect(screen.getByRole('button')).toMatchScreenshot('game-card-normal');
});
```

Requires baseline images in `__screenshots__/`. Compare rendered DOM snapshots to detect visual regressions.

### jest-dom 7.0.1 — New matchers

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
- `toHaveTextContent` — substring match (non-strict in 6.x, strict exact-match in Vitest 5+)

### Tailwind 4.3.x (since 4.2.4)

Tailwind 4.3.x adds features relevant to CryptoDuels UI testing:

- **`@container` size queries** — `@container` variants for container-based responsive design
- **`scrollbar-*` utilities** — scrollbar styling (e.g. `scrollbar-thin`, `scrollbar-track-*`)
- **`zoom-*` utilities** — CSS `zoom` property variants
- **`tab-*` utilities** — tab key navigation styling
- **`@variant` stacked variants** — stack multiple `@` variants on one element
- **Deprecated: `start-*` / `end-*` direction utilities** — use `ltr:` / `rtl:` prefixes instead
  - Source: [tailwindcss PR #18901](https://github.com/tailwindlabs/tailwindcss/pull/18901), [#19996](https://github.com/tailwindlabs/tailwindcss/pull/19996), [#19613](https://github.com/tailwindlabs/tailwindcss/pull/19613)
- **`@apply` with CSS mixins** (4.3.1) — `@apply` now generates CSS mixins for better performance ([PR #19427](https://github.com/tailwindlabs/tailwindcss/pull/19427))
- **Hex color canonicalization** (4.3.3) — hex colors normalized to consistent case ([PR #20298](https://github.com/tailwindlabs/tailwindcss/pull/20298))

### `expect.assert` for type narrowing (Vitest 4.0)

Narrow assertion arguments to specific types — useful for numeric assertion counts in tests:

```ts
expect.assert(1); // Narrows: subsequent assertions must pass exactly 1
expect.hasAssertions(); // At least 1
```

### `vi.when()` — delayed mock implementations (Vitest 5 RC2)

Defer mock resolution until a condition is met — useful for viem/Wagmi mocks that resolve after transaction confirmation:

Source: [vitest PR stable](https://github.com/vitest-dev/vitest/pull/10613)

### Migration path: Vitest 4 → 5 (RC2)

| Change | Action |
|--------|--------|
| `await expects` required | ✅ All RTL `waitFor`/`findBy` already awaited in CryptoDuels tests |
| Inline project extends root | ⚠️ Verify with `extend: false` if inline vitest workspaces used |
| `clearMocks: true` default | ✅ Already in config |
| Reporters → `.vitest/` | ⚠️ Update CI/golden paths if referencing old reporter output |
| Node 22 + Vite 6.4+ | 🔲 Upgrade dev/CI (jsdom 30 also requires Node 22+) |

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