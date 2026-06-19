---
name: next-cache-components
description: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag
scope: frontend
auto_invoke:
  - "Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag"
---

# Cache Components (Next.js 16.2+)

> Verificado: 2026-06-17 contra Next.js 16.2.6

Cache Components enable Partial Prerendering (PPR) — mix static, cached, and dynamic content in a single route. Stable in Next.js 16: `cacheLife`, `cacheTag`, `revalidateTag`, and `updateTag` are no longer prefixed with `unstable_`. `cacheComponents` replaces both `experimental.ppr` and `experimental.dynamicIO`.

**Three directives now stable**: `use cache` (in-memory LRU), `use cache: private` (browser-only, runtime APIs OK), `use cache: remote` (durable shared cache via cache handlers).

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

### Workaround: `use cache: private` for nonce-aware cache (advanced)

`use cache: private` (stable in 16.2) allows `headers()`/`cookies()` access inside a cached scope, but results are stored only in the browser (never on the server). This does NOT solve the PPR static-shell nonce problem (the shell is still built without runtime context), so it does NOT unblock `cacheComponents` for CryptoDuels — but it IS useful for per-user runtime data (e.g. wallet-specific stats) once PPR is enabled in a future post-CSP-rework world.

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

## `use cache` Directive — Three Variants

| Directive | Storage | Runtime APIs (`cookies`/`headers`) | Shared across instances | Use case |
|-----------|---------|------------------------------------|--------------------------|----------|
| `'use cache'` | In-memory LRU (server) | No | No (per-instance) | Default — game metadata, tiers |
| `'use cache: private'` | Browser memory only | Yes | N/A (per-browser) | Per-user runtime data, compliance-sensitive |
| `'use cache: remote'` | External handler (Redis/KV) | No | Yes | Multi-instance shared cache (Vercel KV, custom Redis) |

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

### `use cache: remote` — durable shared cache (multi-instance)

For deployments with N server instances, `use cache` only persists in one node's memory — wasted hits. `use cache: remote` writes to a shared cache handler (Vercel KV, custom Redis, etc.):

```tsx
// In a component
async function getGlobalLeaderboard() {
  'use cache: remote'
  cacheLife({ expire: 300 })  // 5 min, shared across all instances
  cacheTag('leaderboard')
  return fetchLeaderboard()
}
```

Custom handlers: see `references/cache-handlers.md`.

**Status in CryptoDuels**: not currently relevant — `cacheComponents` is OFF. Worker Redis is for matchmaking/sessions, NOT a cache handler for the Next.js frontend.

> **Important**: `use cache` still works in dynamic routes (e.g. after `await connection()`). What it loses is static-level caching and deduping — it falls back to a pure runtime remote cache. This means `cacheTag`/`cacheLife` still apply for runtime caching, but the content won't be included in the static shell.

### `use cache: private` — runtime APIs allowed, browser-only storage

```tsx
async function PersonalizedStats({ userId }: { userId: string }) {
  'use cache: private'
  cacheLife({ expire: 60 })

  const session = (await cookies()).get('siwe-session')?.value  // OK here
  return fetchUserStats(userId, session)
}
```

Result is stored ONLY in the browser's memory — never on the server, never shared. Doesn't persist across page reloads. Compliance-friendly for PII.

---

## Cache Profiles

### Built-in Profiles

```tsx
cacheLife('seconds')  // ⚠️ Short-lived — becomes a DYNAMIC HOLE (excluded from prerender)
cacheLife('minutes')  // stale: 1m, revalidate: 1m, expire: 5m
cacheLife('hours')    // stale: 1h, revalidate: 1h, expire: 1d
cacheLife('days')     // stale: 1d, revalidate: 1d, expire: 2w
cacheLife('weeks')    // stale: 1w, revalidate: 1w, expire: 30d
cacheLife('max')      // effectively permanent until next deploy
```

> **Critical trap**: A cache is "short-lived" when it uses `'seconds'`, `revalidate: 0`, or `expire < 5 minutes`.
> Short-lived caches are **automatically excluded from prerender** and become dynamic holes.
> Use `'minutes'` or higher if you want PPR to include the content in the static shell.

### Inline Configuration

```tsx
cacheLife({
  stale: 3600,       // serve stale while revalidating (1h)
  revalidate: 7200,  // background revalidation interval (2h)
  expire: 86400,     // hard expiration (1 day)
})
```

Omitted fields inherit from the `'default'` profile.

### Custom Profiles (next.config.ts)

Define project-wide named profiles; use the name just like a built-in:

```ts
// next.config.ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  cacheLife: {
    editorial: { stale: 600, revalidate: 3600, expire: 86400 },
    marketing: { stale: 300, revalidate: 1800, expire: 43200 },
  },
}
```

You can also **override built-in profiles** by defining a name that matches one of the presets:

```ts
// Override the 'days' profile
const nextConfig: NextConfig = {
  cacheComponents: true,
  cacheLife: {
    days: { stale: 3600, revalidate: 900, expire: 86400 },
  },
}
```

```tsx
async function EditorialSection() {
  'use cache'
  cacheLife('editorial')   // named custom profile
  return fetchContent()
}
```

Custom profile names are also valid as the second arg to `revalidateTag`:
`revalidateTag('editorial-content', 'editorial')`

### Dynamic cacheLife from data

Pass a partial object — only set what you need; the rest inherits from `'default'`:

```tsx
async function getPost(slug: string) {
  'use cache'
  const post = await fetchPost(slug)
  cacheTag(`post-${slug}`)
  cacheLife({ revalidate: post.revalidateSeconds ?? 3600 })  // CMS-driven TTL
  return post.data
}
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

**Tag limits**: max 256 chars per tag, max 128 tags per cache entry. Hit either and the build throws.

### `updateTag()` vs `revalidateTag()` — pick the right one

| | `updateTag` | `revalidateTag` |
|---|---|---|
| **Where callable** | Server Actions ONLY | Server Actions + Route Handlers |
| **Semantics** | Immediate expire — next read blocks for fresh | Stale-while-revalidate — serves stale, refreshes background |
| **UX** | User sees their own write within same nav | Eventually consistent |
| **Use case** | User mutations (form submit, settings update) | Webhooks, CMS pushes, scheduled refresh |

### `updateTag()` — read-your-writes (Server Actions only)

```tsx
'use server'
import { updateTag } from 'next/cache'

export async function updateTierConfig(data: FormData) {
  await db.tiers.update(data)
  updateTag('tier-config')  // next read in this request blocks for fresh data
}
```

Calling `updateTag` from a Route Handler or Client Component throws. For those contexts use `revalidateTag` with `{ expire: 0 }`.

**Client cache side effect**: calling `updateTag`, `revalidateTag`, `revalidatePath`, or `router.refresh()` from a Server Action **immediately clears the entire client-side router cache** — not just the tagged entries. This is intentional (user sees their own write at once), but be aware it causes a full client re-fetch on the next navigation.

### `revalidateTag()` — background revalidation (16.0+ requires profile)

```tsx
import { revalidateTag } from 'next/cache'

// In a Server Action or Route Handler
revalidateTag('game-meta', 'max')         // built-in profile (recommended)
revalidateTag('news-feed', 'hours')
revalidateTag('webhook-trigger', { expire: 0 })  // immediate, for webhooks
```

> **Deprecation**: the single-argument form `revalidateTag('tag')` is deprecated in 16. Always pass a profile or `{ expire }` as second arg.

**Trap**: with `profile="max"`, tagged data is marked stale but only refetched when a page using that tag is next visited — calling `revalidateTag` does NOT immediately trigger N revalidations across all consumers.

---

## Nested `use cache` Behavior

When a cached component or function calls another cached function:

- The **outer cache's lifetime always wins** — regardless of what the inner cache declares.
- When the outer cache hits, it returns the complete output including all nested results.
- Each level maintains its own tag set; invalidating an inner tag does not invalidate the outer.

```tsx
async function OuterSection() {
  'use cache'
  cacheLife('hours')      // outer: 1h — this wins for the whole subtree
  return (
    <div>
      <InnerWidget />     {/* inner may declare 'minutes', but outer's 1h takes precedence */}
    </div>
  )
}

async function InnerWidget() {
  'use cache'
  cacheLife('minutes')   // only matters when InnerWidget is accessed standalone
  return fetchWidgetData()
}
```

**Implication for CryptoDuels**: if you ever nest a `cacheLife('days')` tier config inside a `cacheLife('max')` game-meta wrapper, the tier config effectively becomes `'max'` — plan tag invalidation accordingly.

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

Exception: `'use cache: private'` allows `cookies()/headers()/searchParams` but storage is browser-only (per-user, no server persistence). See "use cache: private" section above.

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

## `connection()` — Deferring to Request Time

Use `await connection()` to force rendering at request time for non-deterministic operations (`Math.random()`, `Date.now()`, `crypto.randomUUID()`).

```tsx
import { connection } from 'next/server'
import { Suspense } from 'react'

async function UniqueContent() {
  await connection()
  const uuid = crypto.randomUUID()
  return <p>Request ID: {uuid}</p>
}

export default function Page() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <UniqueContent />
    </Suspense>
  )
}
```

> **`connection()` is often an anti-pattern**: It opts the ENTIRE route into dynamic rendering, losing all caching benefits. Only use when the entire page must be dynamic (CSP nonces, all user-specific content). Prefer `<Suspense>` + `"use cache"` for partial dynamic content.

---

## Next.js 16.2 Specifics (informational — disabled in CryptoDuels)

These ride along with `cacheComponents: true`:

- **Cached Navigations**: caches RSC payloads from navigations and the initial HTML, so revisiting a route is instant. Independent toggle (`experimental.cachedNavigations`) but requires `cacheComponents`.
- **React `<Activity>` integration**: instead of unmounting on client navigation, Next sets the leaving route to `Activity` mode `"hidden"` — state preserved, effects torn down and rebuilt on return. Reduces re-fetch churn.
- **Hydration-mismatch diff overlay**: server vs client expected output shown as `+ Client / - Server` git-diff in the dev error overlay.
- **`unstable_retry()`**: combines `router.refresh()` + `reset()` inside `startTransition()` to recover from segment errors. Expected to replace `reset()` for most error boundaries.
- **`experimental.prefetchInlining`**: bundles all segment data for a route into a single response, reducing prefetch requests to one per link. Trade-off: shared layout data is duplicated rather than cached and reused.

---

## Known Issues & Security (16.2.6)

### Cache-Related CVEs (16.2.6)

| CVE | Severity | Description |
|-----|----------|-------------|
| GHSA-mg66-mrh9-m8jx | High | DoS via connection exhaustion in Cache Components |
| GHSA-wfc6-r584-vfw7 | Moderate | Cache poisoning in React Server Component responses |
| GHSA-vfv6-92ff-j949 | Low | Cache poisoning via collisions in RSC cache-busting |
| GHSA-ffhc-5mcf-pf4q | Moderate | XSS in App Router using CSP nonces |

### Navigation Stalls

GitHub discussion #94550: `cacheComponents: true` + `next-intl` can cause navigation hangs in production (30s–3min stalls). Workaround: audit every `"use cache"` function for request-time API leaks (`cookies()`, `headers()`, auth/session reads) that should be outside the cache boundary.

### Other Limitations

- Edge runtime not supported — requires Node.js runtime
- Static export (`output: 'export'`) not supported
- `Math.random()` / `Date.now()` inside `use cache` execute once at build time (use `connection()`)
- The `dynamic` route segment config is incompatible with `cacheComponents`
- `unstable_cache` is the legacy API — replace with `use cache` directive
- **Testing**: caching behavior in `next dev` differs from production. Always test with `next build && next start` to see real cache hits and dynamic holes.
- **cacheHandlers keys include deployment ID** (16.2.6): in multi-deployment environments, cache entries are scoped per-deployment. Cross-deployment cache sharing requires explicit handler logic.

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

- [Caching (Getting Started)](https://nextjs.org/docs/app/getting-started/caching)
- [use cache Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [use cache: private Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-private)
- [use cache: remote Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote)
- [cacheComponents Config](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents)
- [cacheHandlers Config](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheHandlers)
- [cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife)
- [cacheTag](https://nextjs.org/docs/app/api-reference/functions/cacheTag)
- [updateTag](https://nextjs.org/docs/app/api-reference/functions/updateTag)
- [revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- [connection()](https://nextjs.org/docs/app/api-reference/functions/connection)
- [PPR Platform Guide](https://nextjs.org/docs/app/guides/ppr-platform-guide)
- [Upgrading to Next.js 16](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components)
- [Next.js 16 Release Notes](https://nextjs.org/blog/next-16)
- [Next.js 16.2 Release Notes](https://nextjs.org/blog/next-16-2)
- [updateTag vs revalidateTag (Discussion #84805)](https://github.com/vercel/next.js/discussions/84805)
- [Next.js CSP + Nonce Guide](https://nextjs.org/docs/app/guides/content-security-policy)
- [GH Issue #89754: Nonce-based CSP incompatibility](https://github.com/vercel/next.js/issues/89754)
- [GH Discussion #94550: Navigation stalls with cacheComponents + next-intl](https://github.com/vercel/next.js/discussions/94550)
