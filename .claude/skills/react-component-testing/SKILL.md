---
name: react-component-testing
description: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router. Covers component rendering, user interactions, hook testing, TanStack Query mocking, async state, accessibility assertions, Framer Motion mocking. Triggers on test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test.
---

# React Component Testing — CryptoDuels

## Stack
- Vitest 4.1+ (`pool: 'forks'`), `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`
- Environment: `jsdom`, globals enabled
- React 19.2 + **React Compiler active** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code
- 70+ components across: `landing/`, `lobby/`, `matchmaking/`, `duels/`, `wallet/`, `history/`, `shared/`

> **React Compiler compliance**: Do NOT use `useMemo`, `useCallback`, or `React.memo` in test helpers or test wrappers. The compiler handles memoization automatically. If you need to opt out of compiler optimization for a test helper, use `"use no memo"` directive.

## 1. Setup

### Install
```bash
npm install --save-dev vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom @vitejs/plugin-react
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
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');

  rerender(<TierCard tier={tier} isSelected={true} onClick={vi.fn()} />);
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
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

## 9. Server Components

Async Server Components cannot be rendered in Vitest/jsdom. Test strategy:

| Layer | How to test |
|-------|-------------|
| Async Server Component | Skip — use Playwright E2E |
| Client children | Extract and test with RTL |
| Data-fetching logic | Test the `async function` directly (no render) |

```tsx
// DON'T: render(<Page />) where Page is async
// DO: test the client child
render(<LobbyContent games={mockGames} onSelect={vi.fn()} />);
```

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

// Keyboard navigation
const user = userEvent.setup();
await user.keyboard('{Tab}');
expect(screen.getByRole('button', { name: /depositar/i })).toHaveFocus();
```

## 11. Anti-Patterns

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

## 12. Decision Tree

```
Need to test a component?
├── Is it an async Server Component?
│   └── YES → Playwright E2E. Don't use RTL.
├── Does it use TanStack Query hooks?
│   └── YES → renderWithQuery() from render-utils
├── Does it use Framer Motion?
│   └── YES → Configure framer-motion alias mock in vitest.config.ts
├── Does it use next/link or next/router?
│   └── YES → vi.mock('next/link') / vi.mock('next/navigation')
└── Plain client component → render() directly
```
