## 9. Viem / Wagmi Mocking

### viem publicClient mock

```tsx
vi.mock('viem', () => ({
  createPublicClient: vi.fn(() => ({
    getBalance: vi.fn().mockResolvedValue(BigInt('5000000000')),
    getContract: vi.fn(),
    readContract: vi.fn(),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
  })),
}));
```

### viem walletClient mock

```tsx
vi.mock('viem', () => ({
  createWalletClient: vi.fn(() => ({
    signMessage: vi.fn().mockResolvedValue('0x...'),
    sendTransaction: vi.fn().mockResolvedValue('0x...'),
  })),
}));
```

### Wagmi simulateContract mock

```tsx
vi.mock('wagmi', () => ({
  useSimulateContract: vi.fn(() => ({
    data: { request: { address: '0x...', functionName: 'deposit', args: [BigInt(1000000)] } },
    isLoading: false,
    error: null,
  })),
  useWriteContract: vi.fn(() => ({
    writeContract: vi.fn(),
    data: null,
    isError: false,
    isSuccess: false,
  })),
}));
```

### vi.when() for delayed mock resolution (Vitest 5 stable)

```tsx
const writeTx = vi.fn();
vi.when(() => writeTx.mock.calls.length > 0, async () => {
  return { hash: '0x1234...' };
});

// thenResolve accepts awaited values in Vitest 5
vi.when(() => writeTx.mock.calls.length > 0).thenResolve(
  Promise.resolve({ hash: '0x1234...' })
);
```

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

> **Global mock**: `src/test/__mocks__/motion.tsx` handles this via `resolve.alias`. Only needed in tests that import motion directly without the alias target.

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
| Unit (web) | `apps/web/vitest.config.mts` | Standard React component tests |
| Property (web) | `apps/web/vitest.property.config.ts` | Property-based / fast-check tests |
| Unit (worker) | `apps/worker/vitest.config.ts` | Worker backend tests |
| Integration (worker) | `apps/worker/vitest.integration.config.ts` | Worker integration tests |
| Shared | `packages/shared/vitest.config.ts` | Shared package tests |
| Property (shared) | `packages/shared/vitest.property.config.ts` | Shared property-based tests |

## 13. RSC & Server Components

> React 19.2.8 + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code.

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

## 14. jsdom 30 — Node.js requirement

jsdom 30.x requires Node **>= 22.22.2** (`^22.22.2 || >=26.0.0`). CryptoDuels on Node 22.23.2 ✅.

If the worker runs on Node 20, use jsdom **v29.x** instead.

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

