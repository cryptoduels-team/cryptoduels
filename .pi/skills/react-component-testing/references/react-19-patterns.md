# React 19 Testing Patterns

> Overflow from SKILL.md §14. Verified 2026-06-17.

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

## `onCaughtError` — suppress React 19 error boundary noise (RTL v16.2+)

React 19 calls `console.warn` (not `error`) for errors caught by boundaries. For tests that intentionally trigger error boundaries:

```ts
render(<BoundaryWrapper />, { onCaughtError: () => {} });
renderHook(() => useRiskyHook(), { wrapper: BoundaryWrapper, onCaughtError: () => {} });
```

## `act` behavior changes in React 19

| Behavior | React 18 | React 19 |
|---|---|---|
| Unwrapped state update | `console.error` | `console.warn` |
| `act` return type | sync or Promise | always Promise |
| Best practice | `act(fn)` | `await act(async () => {})` |

`render`, `renderHook`, `fireEvent` are already wrapped in `act` by RTL. Only use explicit `act()` for imperative state updates inside `renderHook`.

> **RTL 16.3.3** (2026-08-27, verificado 2026-08-31): avoids the re-entrant `act()` when dispatching events, reducing `act(...)` warnings during `userEvent` dispatch — upgrade candidate for CryptoDuels (currently 16.3.2). Source: [RTL v16.3.3 release](https://github.com/testing-library/react-testing-library/releases/tag/v16.3.3).
