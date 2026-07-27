---
name: react-component-testing
description: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router. Covers component rendering, user interactions, hook testing, TanStack Query mocking, async state, accessibility assertions, motion mocking, Vitest test tags, mockThrow, aroundEach/test.extend, detect-async-leaks, --repeats, toMatchScreenshot, vi.when(). Triggers on test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock motion, DataTable test, vitest tags, mockThrow, aroundEach, test.extend, detect-async-leaks, --repeats, toMatchScreenshot, visual regression, vi.when, delayed mock.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router"
---

# React Component Testing — CryptoDuels

> Verificado: 2026-07-27

## Stack

- Vitest **4.1.10** (`pool: 'forks'`), `@testing-library/react` **v16.3.2**, `@testing-library/user-event` **v14.6.1**, `@testing-library/jest-dom` **v7.x**
- Environment: `jsdom` **29.1.1**, globals enabled. Requires Vite >= 6.0 and Node.js >= 20 (Vitest 4 hard requirement).
- React 19.2.8 (Jun 2026) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code

> **React 19.2.7 form deprecation**: `FormEvent` is deprecated in favor of `SubmitEvent` for form handler types. When typing form onSubmit callbacks:
> ```tsx
> // ❌ Deprecated in 19.2.7
> function MyForm({ onSubmit }: { onSubmit: (e: React.FormEvent) => void }) {}
> // ✅ Use SubmitEvent
> function MyForm({ onSubmit }: { onSubmit: (e: React.SubmitEvent) => void }) {}
> ```
> Note: this is a type deprecation only — it doesn't affect runtime behavior in tests.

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

### RTL v16 + jest-dom v7 setup

RTL v16 moved `@testing-library/dom` and `@types/react-dom` to peer dependencies.
jest-dom 7.0.0+ is the compatible version (project: `^7.0.0`). Install explicitly:

```bash
pnpm add -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom @vitejs/plugin-react
```

> **jest-dom v7 new matchers** (source: [testing-library/jest-dom v7 migration guide](https://github.com/testing-library/jest-dom?tab=readme-ov-file#jest-dom-v7-migration-guide)):
> - `toHaveDescendant` — check if element has a descendant matching a selector/query
> - `toHaveAccessibleErrorMessage` — accessibility assertions per WAI-ARIA 1.3
> - `toHaveAccessibleDescription` — prefer over `toHaveAttribute('aria-describedby', ...)`
> - `toHaveFormFields` — check form fields by labels (names as array)
> - `toBeInTheDocument` — alias for `toBeInTheDocument()` (deprecates old name)

> **RTL v16 breaking** ([#1305](https://github.com/testing-library/react-testing-library/issues/1305)): `@testing-library/dom` moved to peer dep. Must be installed explicitly alongside RTL v16. `@types/react-dom` also peer dep — required for typechecking RTL imports.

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

> **jest-dom v7 new a11y matchers** (source: [jest-dom v7 release](https://github.com/testing-library/jest-dom/releases)):
> - `toHaveAccessibleErrorMessage` — WAI-ARIA 1.3 error message assertions
> - `toHaveAccessibleDescription` — check aria-describedby resolution (not raw attribute)
> - `toHaveDescendant` — `expect(container).toHaveDescendant('.some-class')`
> - `toHaveFormfields` — `expect(form).toHaveFormFields(['name', 'email'])`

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

### `expect.assert` for type narrowing (Vitest 4.0)

Narrow assertion arguments to specific types — useful for numeric assertion counts in tests:

```ts
expect.assert(1); // Narrows: subsequent assertions must pass exactly 1
expect.hasAssertions(); // At least 1
```

### `vi.when()` — delayed mock implementations (Vitest 5 beta)

Defer mock resolution until a condition is met — useful for viem/Wagmi mocks that resolve after transaction confirmation:

```ts
const writeTx = vi.fn();
vi.when(() => writeTx.mock.calls.length > 0, async () => {
  return { hash: '0x1234...' };
});
```

Forward-looking — not yet stable in Vitest 4.x, but watch for adoption.

### Vitest 5 beta — breaking changes to plan for (beta.5/beta.6, Jul 2026)

Source: [v5.0.0-beta.5 breaking changes](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0-beta.5), [v5.0.0-beta.6 breaking changes](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0-beta.6)

- **Clear mocks by default** before each test (via `clearMocks`) — `vi.mock()` may auto-clear between tests
- **`toHaveTextContent` strict** (exact match) — use `toMatchTextContent` for substring matching
- **`vi.mock` hoistable methods must be top-level** — non-top-level `vi.mock` calls throw
- **Remove `@vitest/runner` package** — inlined into vitest, don't import directly
- **Don't lookup config from ancestor directories** — `vitest.config.ts` must be in workspace root
- **`@sinonjs/fake-timers` updated** — new `Temporal` API mocking support
- **`--repeats` CLI now native** — promoted to stable (was 4.1 feature)
- **Coverage: `thresholds.perFile` accepts object** — more granular per-file thresholds
- **No `webdriverio` package** — removed, use `playwright` or `puppeteer` browser mode instead

Source: [Vitest changelog](https://github.com/vitest-dev/vitest/releases)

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