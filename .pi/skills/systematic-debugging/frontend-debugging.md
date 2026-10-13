# Frontend Debugging — CryptoDuels

Stack: Next.js 16 (App Router, RSC), React 19, wagmi 2.x, viem 2.56, Tailwind v4.

## 1. Hydration Mismatch (Next.js 16 + RSC)

**Symptom:** `Error: Hydration failed because the server rendered HTML didn't match the client.`

Root causes in CryptoDuels:
- Rendering wallet address or balance (undefined on server, defined on client)
- Using `Date.now()` or `Math.random()` in render
- Conditional rendering based on `window` or `localStorage`

Diagnostic flow:
1. React 19 includes a diff in the hydration error — read it to see which
   node mismatches.
2. Add `suppressHydrationWarning` ONLY on the specific element that renders
   client-only data (e.g. wallet address display). Do not add it to a wrapper.
3. Wrap client-only data in a Client Component that renders `null` on first
   mount, then shows the value after `useEffect`:

```typescript
// ✅ Pattern: defer client-only render
'use client';
import { useEffect, useState } from 'react';

export function WalletDisplay({ address }: { address: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return <span>{address}</span>;
}
```

## 2. wagmi State Stale

Symptoms: balance shows old value after a tx; `useReadContract` returns
pre-tx data.

wagmi uses `@tanstack/react-query` under the hood. Stale state means the
query cache hasn't been invalidated after the tx.

```typescript
import { useQueryClient } from '@tanstack/react-query';
import { useWatchContractEvent } from 'wagmi';

const queryClient = useQueryClient();

// Invalidate on-chain data after a contract event
useWatchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: 'Deposit',
  onLogs() {
    queryClient.invalidateQueries({ queryKey: ['playerBalance'] });
  },
});
```

If invalidation doesn't help: check `staleTime` config. A high `staleTime`
means the query won't refetch even after invalidation triggers. For real-time
on-chain data, set `staleTime: 0`.

## 3. BigInt JSON Crash

**Symptom:** `TypeError: Do not know how to serialize a BigInt`

This crashes `JSON.stringify` — common when passing on-chain data through
Next.js Server Actions or `Response.json()`.

```typescript
// ✅ Convert BigInt to string before JSON boundary
const balance = await publicClient.readContract({ ... }); // returns bigint
return { balance: balance.toString() }; // safe for JSON

// ✅ Custom replacer for deep objects
JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
```

Rule: **BigInt never crosses a Server/Client boundary as-is.** Convert at the
boundary, reconvert on the receiving side with `BigInt(value)` if needed.

## 4. Redirect Loop

**Symptom:** Browser shows "too many redirects" or `ERR_TOO_MANY_REDIRECTS`.

In CryptoDuels this typically happens in:
- Auth middleware redirecting unauthenticated users to `/login`, but `/login`
  itself is protected
- Wallet-required pages that redirect to connect flow, which redirects back

Diagnostic:
1. Open DevTools → Network → enable "Preserve log"
2. Look for the repeated request URL — the cycle is visible in order
3. Check `middleware.ts` matcher config: ensure auth-check excludes `/login`,
   `/connect`, and public assets

```typescript
// middleware.ts — exclude public paths from auth check
export const config = {
  matcher: ['/((?!login|connect|_next/static|_next/image|favicon.ico).*)'],
};
```

**Redirect allow-list:** Any external redirect (e.g. after OAuth) must be
validated against an explicit allow-list. Never `redirect(searchParams.get('next'))` directly.

```typescript
const ALLOWED_REDIRECTS = ['/dashboard', '/duel', '/wallet'];

function safeRedirect(next: string | null): string {
  if (!next || !ALLOWED_REDIRECTS.some((p) => next.startsWith(p))) {
    return '/dashboard';
  }
  return next;
}
```

## 5. React DevTools Profiler for Re-Renders

When a page feels slow or a component re-renders unexpectedly:

1. Open React DevTools → Profiler tab
2. Click Record, reproduce the interaction, stop recording
3. Look for components with many renders or long render durations
4. Hover a bar to see "Why did this render?" — shows which prop/state changed

**CryptoDuels-specific:** wagmi hooks (`useReadContract`, `useBalance`)
re-render on every block by default if `watch: true`. If you don't need live
updates, remove `watch` or set `watch: false`.

## 6. Tanto Widget Not Opening

The Tanto/Ronin Waypoint wallet widget is a third-party iframe. If it does
not open:

1. Check browser console for `Content-Security-Policy` errors — the iframe
   origin must be in your `frame-src` CSP directive.
2. Check popup blocker — some browsers block the widget popup if it's not
   triggered directly by a user gesture (i.e. inside a `setTimeout` or async
   call after the click).
3. Verify the SDK version matches the expected wallet API — widget API
   changes between SDK minor versions.

Cross-ref: `ronin-waypoint-integration` skill for full Tanto/Waypoint setup.

## 7. useDebugValue for Custom Hooks

When debugging a custom hook in React DevTools, `useDebugValue` makes its
internal state visible in the component tree without adding console logs:

```typescript
import { useDebugValue, useState } from 'react';

function useDuelState(duelId: string) {
  const [state, setState] = useState<DuelState | null>(null);
  useDebugValue(state ? `${duelId}: ${state.status}` : `${duelId}: loading`);
  // ...
  return state;
}
```

In React DevTools, the hook now shows `useDuelState: "duel-123: PENDING"`
instead of just `useDuelState`.
