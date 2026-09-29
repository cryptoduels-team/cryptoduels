# react-component-testing — reference material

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

### Vitest 4.x legacy (historical — CryptoDuels on 5.0.1)

Patterns that worked in Vitest 4.x but are superseded by Vitest 5:

- **4.1.11** (2026-08-18): Global concurrency limit for test lifecycle restored (PR [#10992](https://github.com/vitest-dev/vitest/pull/10992)), security fix: restrict redirect mocks to fs allowlist (PR [#10974](https://github.com/vitest-dev/vitest/pull/10974))
- **4.1.9** (Jun 2026): `importOriginal` with optimizer; Pool crash prevention; improved mock hoisting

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

> **Nota**: `vi.when()` es stable en Vitest 5.0+. CryptoDuels migro a 5.0.2 y adopta `vi.when()` para viem/Wagmi mocks.

## Vitest 5.0.0 — Ecosystem features (2026-09-22)

> **Status**: 5.0.2 stable (2026-09-25). CryptoDuels migrated on 2026-09-20 via [PR #1266](https://github.com/vitest-dev/next.js/pull/1266). All breaking changes handled. See "Stack → Breaking changes already adopted" in SKILL.md.

### Vitest 5.0.2 — Patch changes (2026-09-25)

| Fix | Impact | Source |
|-----|--------|--------|
| `expect.toMatchObject` con asymmetric matchers (#11100) | Fix: asymmetric matchers ahora funcionan dentro de `toMatchObject` | [PR #11100](https://github.com/vitest-dev/vitest/pull/11100) |
| Spy stack overflow `Set.prototype.add` (#11299) | Fix: spy en prototype methods no causa recursión infinita | [PR #11299](https://github.com/vitest-dev/vitest/pull/11299) |
| Reporter ESM entrypoint (#11316) | Fix: `hanging-process` reporter resuelve ESM correctamente | [PR #11316](https://github.com/vitest-dev/vitest/pull/11316) |
| Bind `process` global (#11343) | Fix: Vitest usa process real si test sobreescribe `globalThis.process` | [PR #11343](https://github.com/vitest-dev/vitest/pull/11343) |
| jsdom `Request` con `Blob` (#11295) | Fix: `new Request(url, { body: blob })` funciona en jsdom 28+ | [PR #11295](https://github.com/vitest-dev/vitest/pull/11295) |

### Vitest 5.0.1 — Patch changes (2026-09-15)

| Feature | Change |
|---------|--------|
| Test locks | `test.lock()` serializes tests sharing resources (PR #11100) |
| Playwright trace UI | Attempts selector → viewer header; focused layout mode (PRs #11189, #11190) |
| `vitest list` | Exit 1 on collection failure; keeps parse error details (PRs #11145, #11150) |
| Automock prototype | Avoid recursive prototype (PR #11195) |
| Snapshots | Report obsolete keys next to skipped tests (PR #11157) |
| fakeTimers | Force `queueMicrotask`/`nextTick` in `toNotFake` (PR #11261) |
| toMatchAriaSnapshot | Correct return value (PR #11208) |
| deepMerge | Handle prototype (PR #11215) |
| ResolvedConfig | exactOptionalPropertyTypes errors (PR #11175) |

### Vitest 5.0.0 — Key ecosystem features adopted

Key changes adopted during migration:

> - `toHaveTextContent` strict exact match → use `toMatchTextContent` for substring matching
> - `vi.mock` hoisting: top-level scope only (already follows convention ✅)
> - `clearMocks` default true → explicitly set to `false` in config (import-time mock assertions)
> - Async assertions NOT awaited now FAIL the test (AUDITADO ✅)
> - Reporters output moved to `.vitest` directory by default
> - `webdriverio` package removed
> - Benchmark public API rewritten
> - Inline projects extend root config by default
> - Duration breakdown as percentages
> - Requires Node 22 + Vite 6.4+ (CryptoDuels on Node 22.23.2 ✅)
> - `vi.when()` now stable (adopted ✅)
> - `vitest list` parses files statically by default ✅
> - `toMatchFileSnapshot` rejects the same file as `toMatchSnapshot`
> - Coverage provider switched to `@vitest/coverage-v8` (used ✅)
> - **Coverage `thresholds.perFile` accepts object config** — per-file threshold granularity
> - Spy preserves class mock prototype methods on instances (PR #10910)
> - Better promise support in expects and matchers (PR #8266)

### Migration: Vitest 4 → 5 (completada 2026-09-15, commit db098455)

> **Status**: MIGRATED (commit db098455, 2026-09-15). All items below completed.

| Change | Action | CryptoDuels impact | Status |
|--------|--------|-------------------|--------|
| Node 20 → 22 + Vite 6.4 | Upgrade dev environment | ✅ Already Node 22 | ✅ Done |
| `toHaveTextContent` strict | Replace with `toMatchTextContent` where substring matching needed | Audit `src/**/*.test.{ts,tsx}` | ✅ Done |
| `vi.mock` hoisting | Move `vi.mock()` calls to top level of test files | Already convention ✅ | ✅ Done |
| `clearMocks` default | Already in config — no action needed | ✅ | ✅ Done |
| Reporters → `.vitest/` | Update any reporter output file paths | Low impact | ✅ Done |
| `vi.when()` beta→stable | Adopt when upgrading to Vitest 5 stable | Viem/Wagmi mock patterns | ✅ Done |
| Async assertions no await fail | Review tests with async assertions — ensure `await` or `waitFor` | HIGH — audit all tests | ✅ Done |
| `vitest list` static parsing | Revisar CI jobs que usen `vitest list` — ahora parsea archivos estáticamente | CI pipeline check | ✅ Done |
| `toMatchFileSnapshot` file conflict | Verificar que ningún snapshot file se usa en ambos | Low impact | ✅ Done |
| `expect.poll` timeout behavior | `expect.poll` fails when function didn't resolve in time | Audit polling tests | ✅ Done |
| Hoistable methods top-level | Ensure `vi.mock`/`vi.spyOn` at top level | Already convention ✅ | ✅ Done |
| Deprecated entry points removed | Update any deep imports from vitest packages | Low impact | ✅ Done |
| Sequential → concurrent | Replace `sequential` with `concurrent` if used | Check test config | ✅ Done |
| `@vitest/runner` removed | No direct imports expected | Low impact | ✅ Done |
| Coverage `@vitest/istanbuljs` | Internal — no action needed | ✅ | ✅ Done |
| Codemod | `pnpm dlx @vitest/codemod migrate-v5` | Run before manual audit | ✅ Done |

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