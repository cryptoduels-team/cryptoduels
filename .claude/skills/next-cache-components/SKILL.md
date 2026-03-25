---
name: next-cache-components
description: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag
---

# Cache Components (Next.js 16+)

Cache Components enable Partial Prerendering (PPR) — mix static, cached, and dynamic content in a single route. Stable in Next.js 16: `cacheLife`, `cacheTag`, and `updateTag` are no longer prefixed with `unstable_`.

---

## CryptoDuels Usage Constraints

**Do NOT enable `cacheComponents: true` in CryptoDuels.**

Our `proxy.ts` middleware generates a per-request nonce for CSP headers. This is architecturally incompatible with PPR:

- PPR builds a static HTML shell at deploy time. Static shells have no access to the per-request nonce.
- Reading `headers()` inside a layout to extract the nonce counts as "uncached dynamic data access", which throws `"Route '/_not-found': Uncached data was accessed outside of <Suspense>"`.
- Wrapping the nonce script in `<Suspense>` defeats its purpose — the script streams in after the HTML shell, so it can't block render as intended.
- This is an open bug in Next.js (issue #89754) with no clean workaround as of early 2026.

**Rule (from `blockchain-game-security` skill, CSP-7):** Do not enable PPR/`cacheComponents` while nonce-based CSP is active.

### What IS cacheable in CryptoDuels

| Content | Cache? | Rationale |
|---------|--------|-----------|
| Game metadata (`GAME_META` constants) | Yes — `cacheLife('max')` | Never changes between deploys |
| Tier configuration (fee bps, entry amounts) | Yes — `cacheLife('days')` | Changes only on contract upgrade |
| Static landing page content | Yes — `cacheLife('days')` | Marketing copy |
| Legal/FAQ pages | Yes — `cacheLife('weeks')` | Rarely updated |
| Wallet balance | No | Real-time, on-chain |
| Duel state | No | WebSocket-driven |
| Matchmaking queue | No | WebSocket-driven |
| Player deposit balance | No | Real-time |

### If/when CSP switches to hash-based SRI (future)

If the project moves away from nonce-based CSP to hash-based SRI, `cacheComponents` could be reconsidered. SRI is currently experimental and webpack-only — incompatible with Turbopack (the default bundler in Next.js 16).

---

## Enable Cache Components (future reference)

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,   // replaces experimental.ppr from Next.js 15
}

export default nextConfig
```

This unifies three older flags: `ppr`, `useCache`, and `dynamicIO`.

---

## Three Content Types

With `cacheComponents: true`, every route composes three content types:

### 1. Static (prerendered at build time)

Synchronous code, pure computations — baked into the CDN edge response.

### 2. Cached (`use cache`)

Async data that doesn't need a fresh fetch every request.

```tsx
import { cacheLife, cacheTag } from 'next/cache'

async function GameMetadata() {
  'use cache'
  cacheLife('days')
  cacheTag('game-meta')

  const meta = await fetchGameConfig()
  return <GameConfigDisplay meta={meta} />
}
```

### 3. Dynamic (Suspense)

Runtime data that must be fresh every request — wrap in `<Suspense>`.

```tsx
import { Suspense } from 'react'

export default function LobbyPage() {
  return (
    <>
      <GameMetadata />   {/* Cached */}

      <Suspense fallback={<DuelListSkeleton />}>
        <ActiveDuels />  {/* Dynamic — wallet-dependent */}
      </Suspense>
    </>
  )
}
```

---

## `use cache` Directive

Can be placed at file, component, or function level.

```tsx
// Component level (most common)
export async function TierConfig() {
  'use cache'
  cacheLife('days')
  const tiers = await fetchTierConfig()
  return <TierDisplay tiers={tiers} />
}

// Function level
export async function getTierConfig() {
  'use cache'
  cacheLife('days')
  return db.tierConfig.findMany()
}
```

---

## Cache Profiles

### Built-in Profiles

```tsx
cacheLife('default')   // 5m stale, 15m revalidate
cacheLife('minutes')
cacheLife('hours')
cacheLife('days')
cacheLife('weeks')
cacheLife('max')       // effectively permanent until next deploy
```

### Inline Configuration

```tsx
cacheLife({
  stale: 3600,       // serve stale while revalidating (1h)
  revalidate: 7200,  // background revalidation interval (2h)
  expire: 86400,     // hard expiration (1 day)
})
```

---

## Cache Invalidation

### `cacheTag()` — Tag cached content

```tsx
async function getGameMeta(gameType: string) {
  'use cache'
  cacheTag('game-meta', `game-${gameType}`)
  return fetchGameMeta(gameType)
}
```

### `revalidateTag()` — Background revalidation (stale-while-revalidate)

```tsx
'use server'
import { revalidateTag } from 'next/cache'

export async function onContractUpgrade() {
  revalidateTag('game-meta', 'max')  // second arg = cacheLife profile
}
```

### `updateTag()` — Immediate invalidation (read-your-writes)

```tsx
'use server'
import { updateTag } from 'next/cache'

export async function updateTierConfig(data: FormData) {
  await db.tiers.update(data)
  updateTag('tier-config')  // next request sees fresh data within same req
}
```

---

## Runtime Data Constraint

Cannot access `cookies()`, `headers()`, or `searchParams` inside `use cache`. Pass as arguments instead.

```tsx
// Wrong
async function CachedUserStats() {
  'use cache'
  const userId = (await cookies()).get('userId')?.value  // Error!
  return fetchStats(userId)
}

// Correct
async function StatsSection() {
  const userId = (await cookies()).get('userId')?.value
  return <CachedUserStats userId={userId} />
}

async function CachedUserStats({ userId }: { userId: string }) {
  'use cache'
  // userId becomes part of cache key automatically
  return fetchStats(userId)
}
```

Exception: `'use cache: private'` allows runtime APIs but opt-in per function.

---

## Cache Key Generation (automatic)

Keys are composed of:
- **Build ID** — invalidates all caches on every deploy
- **Function ID** — hash of function's source location
- **Serializable arguments** — props automatically become part of the key
- **Closure variables** — outer scope values included

No manual `keyParts` array needed (unlike the old `unstable_cache`).

---

## Migration from `unstable_cache`

```tsx
// Before (Next.js 15 / unstable_cache)
import { unstable_cache } from 'next/cache'

const getCachedTiers = unstable_cache(
  async () => fetchTiers(),
  ['tiers'],
  { tags: ['tier-config'], revalidate: 86400 }
)

// After (Next.js 16 / use cache)
async function getCachedTiers() {
  'use cache'
  cacheTag('tier-config')
  cacheLife('days')
  return fetchTiers()
}
```

---

## Limitations

- Edge runtime not supported — requires Node.js runtime
- Static export (`output: 'export'`) not supported
- `Math.random()` / `Date.now()` inside `use cache` execute once at build time
- The `dynamic` route segment config is incompatible with `cacheComponents`

For request-time non-determinism outside a cached function:
```tsx
import { connection } from 'next/server'

async function DynamicContent() {
  await connection()  // forces request-time execution
  const id = crypto.randomUUID()
  return <div>{id}</div>
}
```

---

## Sources

- [Cache Components Guide](https://nextjs.org/docs/app/getting-started/cache-components)
- [use cache Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [cacheComponents Config](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents)
- [Next.js 16 Release](https://nextjs.org/blog/next-16)
- [Next.js CSP + Nonce Guide](https://nextjs.org/docs/app/guides/content-security-policy)
- [GH Issue #89754: Nonce-based CSP incompatibility](https://github.com/vercel/next.js/issues/89754)
