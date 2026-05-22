# React 19 Testing Patterns

> Overflow from SKILL.md §14. Verified 2026-05-22.

## Testing `use(promise)` — Suspense-based components

React 19's `use(promise)` suspends the component until the promise resolves. In RTL tests, wrap assertions in `findBy*` or `waitFor` — the component must settle inside `act`.

```tsx
// Component using use() — suspends until promise resolves
function UserName({ userPromise }: { userPromise: Promise<{ name: string }> }) {
  const user = use(userPromise);
  return <span>{user.name}</span>;
}

it('renders resolved value from use()', async () => {
  const userPromise = Promise.resolve({ name: 'Alice' });
  render(
    <Suspense fallback={<span>Loading…</span>}>
      <UserName userPromise={userPromise} />
    </Suspense>
  );
  // RTL flushes microtasks during render; findByText polls until resolved
  expect(await screen.findByText('Alice')).toBeInTheDocument();
});

it('shows fallback while pending', () => {
  const userPromise = new Promise<{ name: string }>(() => {}); // never resolves
  render(
    <Suspense fallback={<span>Loading…</span>}>
      <UserName userPromise={userPromise} />
    </Suspense>
  );
  expect(screen.getByText('Loading…')).toBeInTheDocument();
});
```

**Common pitfalls:**
- Pre-resolved `Promise.resolve(...)` flushes immediately — `findByText` is sufficient.
- Deferred resolution (e.g. fetch mock) — use `waitFor(() => expect(...))`.
- Do NOT resolve the promise outside `act`. RTL wraps `render` in `act` already; calling `resolve()` externally after render causes the unwrapped-update warning.

## React 19 error handler callbacks (RTL v16.2+ / v16.3.2 for correct types)

RTL v16.2.0 exposed all three `createRoot` error handler options as `RenderOptions`:

| Option | Trigger | React behavior |
|---|---|---|
| `onCaughtError` | Error caught by an error boundary | `console.warn` (was `error` in React 18) |
| `onRecoverableError` | React internally recovers (e.g. hydration mismatch) | `console.error` |
| `onUncaughtError` | Unhandled error outside any boundary | `console.error` + uncaught |

```ts
// Suppress boundary noise in tests that intentionally throw
render(<BoundaryWrapper />, { onCaughtError: () => {} });
renderHook(() => useRiskyHook(), { wrapper: BoundaryWrapper, onCaughtError: () => {} });

// Assert on recoverable errors (hydration tests)
render(<App />, {
  onRecoverableError: (err) => expect(err.message).toMatch(/hydration/i),
});

// Assert uncaught errors reach the right handler
render(<ThrowingComponent />, { onUncaughtError: (err) => capturedErrors.push(err) });
```

> Type fix: `onCaughtError` types were patched in v16.3.2 for React v19 — use 16.3.2+.

## `act` behavior changes in React 19

| Behavior | React 18 | React 19 |
|---|---|---|
| Unwrapped state update | `console.error` | `console.warn` |
| `act` return type | sync or Promise | always Promise |
| Best practice | `act(fn)` | `await act(async () => {})` |

`render`, `renderHook`, `fireEvent` are already wrapped in `act` by RTL. Only use explicit `act()` for imperative state updates inside `renderHook`.
