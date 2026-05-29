---
name: react-component-testing
description: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router. Covers component rendering, user interactions, hook testing, TanStack Query mocking, async state, accessibility assertions, Framer Motion mocking. Triggers on test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router"
---

# React Component Testing — CryptoDuels

> Verificado: 2026-05-29

## Stack
- Vitest **4.1.7** (`pool: 'forks'`), `@testing-library/react` **v16.3.2**, `@testing-library/user-event` **v14**, `@testing-library/jest-dom` **v6.9.1**
- Environment: `jsdom` **29**, globals enabled. Requires Vite >= 6.0 and **Node.js >= 20** (Vitest 4 hard requirement).
- React 19.2 + **React Compiler 1.0 stable (Oct 2025)** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code
- 70+ components across: `landing/`, `lobby/`, `matchmaking/`, `duels/`, `wallet/`, `history/`, `shared/`

> **Vitest 5.0 en beta** (v5.0.0-beta.3, mayo 2026): requiere **Node.js 22** y **Vite 6.4**. Breaking changes notables: `expect.poll` falla si no resuelve en tiempo, `loupe.inspect` reemplazado por `pretty-format`, eliminados entry points deprecated y la opción `sequential`. No actualizar hasta release estable. `vitest@4.1` recibe parches de seguridad activamente.

> **React Compiler compliance**: Do NOT use `useMemo`, `useCallback`, or `React.memo` in test helpers or test wrappers. The compiler handles memoization automatically. If you need to opt out of compiler optimization for a test helper, use `"use no memo"` directive (or `'use memo'` to force-opt-in for a specific component).
>
> **Debugging perf in tests**: With Compiler 1.0, you cannot audit memoization by reading code (no manual `useMemo` calls). Use React DevTools Profiler in dev to validate render behavior — tests should assert *behavior*, never re-render counts.

> **`act` in React 19**: Import from `@testing-library/react` — NOT from `react-dom/test-utils` (deprecated). `render`/`renderHook`/`fireEvent` are already wrapped; use explicit `act()` only for imperative state updates in `renderHook`. Always `await act(async () => {...})`. Do NOT use `react-test-renderer` (deprecated). Full table → `references/react-19-patterns.md`.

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
    // Enable in CI to catch leaked timers/handles (adds overhead — debug-only)
    // detectAsyncLeaks: true,
  },
});
```

### `src/test/setup.ts`
```ts
import '@testing-library/jest-dom';
```

## 2. File Conventions
- Unit: `src/lobby/ui/GameCard.test.tsx` (next to component)
- Integration: `src/wallet/__tests__/deposit-flow.test.tsx` (multi-component)
- Shared test utils: `src/test/render-utils.tsx`

## 3. Basic Patterns

### render + screen
```tsx
import { render, screen } from '@testing-library/react';
import { GameCard } from '@/lobby/ui/GameCard';
import type { MockGame } from '@/lobby/data/mock-lobby';

const game: MockGame = {
  id: 'coin-flip',
  name: 'Cara o Cruz',
  description: 'Duelo instantáneo 50/50',
  iconName: 'CoinVertical',
  duration: '~5s',
};

it('renders game name and marks active state', () => {
  render(<GameCard game={game} isActive={true} onClick={vi.fn()} />);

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
  render(<GameCard game={game} isActive={false} onClick={onClick} />);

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
import { TierCard } from '@/lobby/tier-select/TierCard';
import type { MockTier } from '@/lobby/data/mock-lobby';

const tier: MockTier = { id: '1', amount: '1', prizePool: '1.94', feeLabel: 'Fee: 0.06 USDC' };

it('shows prize pool and fee', () => {
  render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  expect(screen.getByText(/ganar 1\.94/i)).toBeInTheDocument();
  expect(screen.getByText(/fee: 0\.06/i)).toBeInTheDocument();
});

it('aria-pressed reflects selection', () => {
  const { rerender } = render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  // toBePressed() is the canonical matcher (jest-dom v6.7+); toHaveAttribute works too
  expect(screen.getByRole('button')).not.toBePressed();

  rerender(<TierCard tier={tier} isSelected={true} onClick={vi.fn()} />);
  expect(screen.getByRole('button')).toBePressed();
});
```

### BalanceCard — Link rendering
```tsx
import { BalanceCard } from '@/wallet/balance/BalanceCard';

// Mock next/link — required in jsdom
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

it('renders balance and action links', () => {
  render(<BalanceCard balance="50.00" />);
  expect(screen.getByText('50.00')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /depositar/i })).toHaveAttribute('href', '/wallet/deposit');
  expect(screen.getByRole('link', { name: /retirar/i })).toHaveAttribute('href', '/wallet/withdraw');
});
```

## 5. Hook Testing with renderHook
```tsx
import { renderHook, act } from '@testing-library/react';

// Custom hook example: useGameSelection
it('tracks selected game', () => {
  const { result } = renderHook(() => useGameSelection('coin-flip'));

  expect(result.current.selectedId).toBe('coin-flip');

  act(() => {
    result.current.select('dice');
  });

  expect(result.current.selectedId).toBe('dice');
});

// Async hook: wait for state
it('loads data asynchronously', async () => {
  const { result } = renderHook(() => useMyAsyncHook(), { wrapper: TestProviders });

  await waitFor(() => expect(result.current.isLoaded).toBe(true));
  expect(result.current.data).toBeDefined();
});
```

## 6. TanStack Query — QueryClientProvider wrapper

### Reusable test wrapper (`src/test/render-utils.tsx`)
```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions } from '@testing-library/react';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },    // no retries in tests
      mutations: { retry: false },
    },
  });
}

function TestProviders({ children }: { children: React.ReactNode }) {
  // New client per render — full isolation
  const client = makeQueryClient();
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function renderWithQuery(ui: React.ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: TestProviders, ...options });
}
```

### Usage
```tsx
import { renderWithQuery } from '@/test/render-utils';

it('displays balance from query', async () => {
  // Mock the fetch layer (MSW or vi.mock the service)
  vi.mock('@/wallet/balance/useBalance', () => ({
    useBalance: () => ({ data: '42.00', isLoading: false }),
  }));

  renderWithQuery(<BalanceCard balance="42.00" />);
  expect(screen.getByText('42.00')).toBeInTheDocument();
});
```

### Hook + TanStack Query
```tsx
const { result } = renderHook(() => useDuelHistory(), { wrapper: TestProviders });
await waitFor(() => expect(result.current.isSuccess).toBe(true));
expect(result.current.data).toHaveLength(3);
```

## 7. TanStack Table — DataTable
```tsx
import { DataTable } from '@/shared/ui/DataTable';
import type { ColumnDef } from '@tanstack/react-table';

type DuelRow = { id: string; result: string; amount: string };

const columns: ColumnDef<DuelRow>[] = [
  { accessorKey: 'result', header: 'Resultado' },
  { accessorKey: 'amount', header: 'USDC' },
];

const data: DuelRow[] = [
  { id: '1', result: 'Victoria', amount: '1.94' },
];

it('renders table rows', () => {
  render(<DataTable columns={columns} data={data} />);
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByText('Victoria')).toBeInTheDocument();
  expect(screen.getByText('1.94')).toBeInTheDocument();
});
```

## 8. Framer Motion — Mock

Create `src/test/__mocks__/framer-motion.tsx` and configure in `vitest.config.ts`:
```ts
// vitest.config.ts — add alias
alias: { 'framer-motion': path.resolve(__dirname, 'src/test/__mocks__/framer-motion.tsx') }
```

```tsx
// src/test/__mocks__/framer-motion.tsx
import * as React from 'react';
import { vi } from 'vitest';
import * as actual from 'framer-motion';

// Strip motion-only props before passing to DOM
function stripMotionProps(props: Record<string, unknown>) {
  const motionKeys = new Set(['animate', 'initial', 'exit', 'variants', 'transition',
    'whileTap', 'whileHover', 'whileFocus', 'whileInView', 'layout', 'layoutId']);
  return Object.fromEntries(Object.entries(props).filter(([k]) => !motionKeys.has(k)));
}

const motion = new Proxy(
  (tag: string) =>
    React.forwardRef(({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>, ref) =>
      React.createElement(tag, { ...stripMotionProps(props), ref }, children)
    ),
  { get: (fn, tag: string) => fn(tag) }
);

export { motion };
export const AnimatePresence = ({ children }: { children: React.ReactNode }) => <>{children}</>;
export const MotionConfig = ({ children }: { children: React.ReactNode }) => <>{children}</>;
export const useAnimation = () => ({ start: vi.fn(), stop: vi.fn(), set: vi.fn() });
export const useMotionValue = (initial: unknown) => ({ get: () => initial, set: vi.fn() });
export const useTransform = vi.fn((_v: unknown, _i: unknown, o: unknown[]) => o[0]);
export const useSpring = vi.fn((v: unknown) => v);
```

### Testing animated components
```tsx
// With mock active: AnimatePresence renders children immediately, no exit delays
it('shows FoundState when match is found', async () => {
  const user = userEvent.setup();
  render(<MatchmakingContent />);

  await user.click(screen.getByRole('button', { name: /buscar duelo/i }));

  // No need to wait for exit animation — mock renders immediately
  await screen.findByText(/oponente encontrado/i);
});
```

## 9. Server Components & Server Actions

Async Server Components cannot be rendered in Vitest/jsdom. Test strategy actualizada (2026):

| Layer | How to test |
|-------|-------------|
| Async Server Component (simple) | Skip — use Playwright E2E |
| Async RSC con pipeline completo | `vitest-plugin-rsc` + Vitest Browser Mode (ver nota abajo) |
| Sync Server Component | Render directly with RTL (works fine) |
| Client children | Extract and test with RTL |
| Data-fetching logic | Test the `async function` directly (no render) |
| `'use server'` action | Test as plain async function with mocked deps; mock with `vi.mock` from client tests |

> **`vitest-plugin-rsc`** (Storybook, experimental 2026): ejecuta el pipeline RSC completo (server render → Flight → hydration → Server Actions) dentro de Vitest Browser Mode. Útil si CryptoDuels llega a tener RSC con lógica compleja (p.ej. páginas con fetch on-chain en servidor). **Por ahora no es prioridad** — la estrategia jsdom + Playwright cubre el 100% del stack actual. Ver `references/vitest-4-changes.md` para setup si se necesita.

```tsx
// DON'T: render(<Page />) where Page is async
// DO: test the client child
render(<LobbyContent games={mockGames} onSelect={vi.fn()} />);
```

### Server Actions — mock pattern

For CryptoDuels future Server Actions (e.g. SIWE nonce issuance, deposit signing prep):

```tsx
// Mock the server action module
vi.mock('@/auth/actions', () => ({
  issueSiweNonce: vi.fn(async () => ({ nonce: 'abc123', expiresAt: 0 })),
}));

it('calls server action on connect', async () => {
  const { issueSiweNonce } = await import('@/auth/actions');
  const user = userEvent.setup();
  render(<ConnectWalletButton />);

  await user.click(screen.getByRole('button', { name: /conectar/i }));

  await waitFor(() => {
    expect(issueSiweNonce).toHaveBeenCalledWith({ address: expect.any(String) });
  });
});
```

> Treat Server Actions as **plain async functions** for unit tests — they have no transport layer in Vitest. For end-to-end validation (real `'use server'` boundary), use Playwright.

> **Vitest Browser Mode** (stable since v4.0) runs tests in a real browser via Playwright — useful if jsdom limitations (no layout engine, missing `window.navigation`) become blockers. For CryptoDuels, jsdom remains the right default for component unit tests.

## 10. Accessibility Assertions
```tsx
// Role-based queries catch a11y regressions for free
screen.getByRole('button', { name: /conectar wallet/i });    // aria-label or visible text
screen.getByRole('dialog', { name: /depositar usdc/i });     // aria-labelledby
screen.getByRole('status');                                   // loading indicators

// jest-dom matchers
expect(element).toBeVisible();
expect(element).toHaveAccessibleName('Depositar');
expect(element).toHaveFocus();
expect(element).toBeDisabled();
expect(element).toHaveRole('button');           // v6.6+ — explicit or implicit ARIA role

// Pressed state matchers (jest-dom v6.7+ / v6.8+) — preferred over toHaveAttribute('aria-pressed')
expect(button).toBePressed();                   // aria-pressed="true"
expect(button).not.toBePressed();               // aria-pressed="false"
expect(button).toBePartiallyPressed();          // aria-pressed="mixed" (tri-state)

// DOM order matchers (jest-dom v6.9+): toAppearBefore(el) / toAppearAfter(el)

// Keyboard navigation
const user = userEvent.setup();
await user.keyboard('{Tab}');
expect(screen.getByRole('button', { name: /depositar/i })).toHaveFocus();
```

## 11. Vitest 4 — Mock changes (relevant for CryptoDuels)

Vitest 4.0 (Oct 2025) + 4.1 (Mar 2026) breaking changes que afectan al mocking: constructor mocks must be `function`/`class` (arrow fns throw "is not a constructor"); `vi.restoreAllMocks` no longer resets automocks (rely on `clearMocks: true`, already on); `mockThrow`/`mockThrowOnce` for error paths; `aroundEach`/`aroundAll` for timing/instrumentation; `--detect-async-leaks` for WS/timer leaks; React 19 render error-handler options (`onCaughtError`/`onRecoverableError`/`onUncaughtError`); Vite 8 support (auto-detected).

### Vitest 4.1 — nuevas funcionalidades adicionales

- **Test Tags**: filtra tests por etiqueta y aplica configuración por tag (p.ej. timeout diferente). Útil para separar tests lentos de los rápidos en CI de CryptoDuels.
  ```ts
  it('polls WS events', { tags: ['slow'] }, async () => { ... });
  // vitest run --reporter=default --filter-tags=slow
  ```
- **Agent Reporter**: reduce tokens de AI al ejecutar Vitest desde agentes. Activar con `--reporter=agent` en pipelines AI-driven.
- **`doMock()` devuelve un disposable**: permite unmock automático al salir de scope.
- **Chai-style assertions** añadidas: más flexibilidad en assertions personalizadas.
- **Static collection** (`vitest list`): lista tests sin ejecutarlos — útil para dry-run en CI.
- **`sinon/fake-timers` v15** con `setTickMode` para control preciso de timers.

> Full detail + snippets → `references/vitest-4-changes.md`

## 12. CryptoDuels — Domain testing notes

Common UI flows to test in this project, with the right pattern:

| Flow | Pattern |
|---|---|
| Lobby `GameCard` / `TierCard` selection | `userEvent.click` + `toBePressed()` / `not.toBePressed()` |
| Wallet connect button (Tanto Widget) | Mock `useWallet`/`useAccount` from Wagmi v2 — test the disconnected/connecting/connected branches |
| USDC deposit form (exact approval) | Mock `useSimulateContract` and `useWriteContract`; assert exact-amount call args, never max-uint |
| SIWE auth UI | Mock the SIWE Server Action (or fetch) returning a nonce; assert wallet sign-prompt + verify-call sequence |
| Duel game UI (CoinFlip / Dice) | Framer Motion mock from §8; assert phase transitions via visible text/role, not animation timing |
| Duel result reveal (`DuelResolved` event) | Mock `useWatchContractEvent`; `act()` push the event; assert winner UI |
| Matchmaking polling (WS) | Mock the `useWebSocket` hook with a fake send/recv interface — do NOT spin up a real WS server in unit tests |

> NEVER assert raw USDC strings ("1000000") in component tests — components display formatted values. Test display via `formatUnits`-driven labels (e.g. "1.94 USDC"). See `money-decimal-handling` skill.

## 13. Anti-Patterns

| Anti-pattern | Problem | Fix |
|---|---|---|
| `render(<Page />)` for async Server Component | jsdom can't handle async RSC | Test client children separately |
| `fireEvent.change(input, { target: { value: 'x' } })` | Skips real browser event chain | `await user.type(input, 'x')` |
| Missing `await` on `userEvent` calls | Interactions silently don't fire | Always `await user.click(...)` |
| Single `QueryClient` across tests | State leaks between tests | New `QueryClient` per test |
| Not disabling retries | Tests timeout on error paths | `retry: false` in test `QueryClient` |
| Testing Tailwind classes | Couples tests to styling | Test behavior via roles/text |
| Asserting `container.innerHTML` | Snapshot of implementation | Assert via `screen` queries |
| Forgetting to mock `next/link`, `next/navigation` | `useRouter` throws in jsdom | `vi.mock('next/navigation', ...)` |

### Mock next/navigation (common need)
```tsx
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/lobby',
  useSearchParams: () => new URLSearchParams(),
}));
```

## 14. Testing the React 19 `use()` Hook

React 19's `use(promise)` suspends a component until the promise resolves. Always wrap in `<Suspense>` and use `findBy*` / `waitFor` — RTL must settle the suspension inside `act`.

```tsx
it('renders resolved value from use()', async () => {
  render(
    <Suspense fallback={<span>Loading…</span>}>
      <UserName userPromise={Promise.resolve({ name: 'Alice' })} />
    </Suspense>
  );
  expect(await screen.findByText('Alice')).toBeInTheDocument();
});
```

> Full patterns + `onCaughtError` + `act` behavior table → `references/react-19-patterns.md`

## 15. Decision Tree

```
Need to test a component?
├── Is it an async Server Component?
│   ├── Simple data fetch → Playwright E2E. Don't use RTL.
│   └── Full RSC pipeline needed → vitest-plugin-rsc + Browser Mode (experimental)
├── Does it use React 19 use(promise)?
│   └── YES → Wrap in <Suspense> + use findByText / waitFor
├── Does it use TanStack Query hooks?
│   └── YES → renderWithQuery() from render-utils
├── Does it use Framer Motion?
│   └── YES → Configure framer-motion alias mock in vitest.config.ts
├── Does it use next/link or next/router?
│   └── YES → vi.mock('next/link') / vi.mock('next/navigation')
└── Plain client component → render() directly
```
