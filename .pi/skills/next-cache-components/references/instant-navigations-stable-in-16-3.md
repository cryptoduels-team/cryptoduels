# next-cache-components — material de referencia

## Instant Navigations (stable in 16.3)

> CryptoDuels: NO habilitar hasta que CSP-7 se resuelva.

### Quick start (cuando `cacheComponents: true`)

```ts filename="next.config.ts"
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}
```

### How it works

- `use cache` → navigation instantánea (cached)
- `<Suspense>` → navigation instantánea con loading shell (streaming)
- `export const instant = false` → bloquea navegación (opt-out)

### `Link prefetch={true}` — Per-link prefetching

Con `partialPrefetching` activo, se prefetchea un shell POR RUTA. Para prefetchear más contenido dependiente de URL data:

```tsx
<Link href="/duels/123" prefetch>
  Duel 123
</Link>
```

`prefetch={true}` hace per-link prefetch: resuelve `params` y `searchParams` del link antes del click, incluyendo contenido cached dependiente de URL.

### Instant Insights (dev overlay)

Validation surface errores con fix cards:
- **Stream** con `<Suspense>` → loading shell instantáneo
- **Cache** con `'use cache'` → UI cached instantánea
- **Block** con `export const instant = false` → desactiva instant navigation

Error insights más granulares en 16.3:
- `blocking-route` → ruta que bloquea navegación
- `blocking-prerender-random` → `Math.random()` / `crypto.randomUUID()` en prerender
- `blocking-prerender-current-time` → `Date.now()` en prerender
- `blocking-prerender-crypto` → crypto operations en prerender

### Navigation Inspector (DevTools)

Congela la navegación en el loading shell para ver qué se prefetchea. Disponible cuando `cacheComponents: true`.

### Testing con `@next/playwright`

```ts filename="e2e/navigation.test.ts"
import { test, expect } from '@playwright/test'
import { instant } from '@next/playwright'

test('lobby navigation is instant', async ({ page }) => {
  await page.goto('/lobby')
  await instant(page, async () => {
    await page.click('a[href="/duels/123"]')
    await page.waitForURL((url) => url.pathname === '/duels/123')
    await expect(page.locator('h1')).toContainText('Duel 123')
    await expect(page.getByText('Checking inventory...')).toBeVisible()
  })
  await expect(page.getByText('Ready')).toBeVisible()
})
```

Producir CI requiere `exposeTestingApiInProductionBuild: true`.

### `PageProps` type pattern

```tsx
export default function ProductPage(props: PageProps<'/store/[slug]'>) {
  return (
    <Suspense fallback={<p>Loading product...</p>}>
      <ProductInfo params={props.params} />
    </Suspense>
  )
}

type Params = PageProps<'/store/[slug]'>['params']

async function ProductInfo({ params }: { params: Params }) {
  const { slug } = await params
  const product = await getProduct(slug)
  return <h1>{product.name}</h1>
}
```

### `instant = false` route config

```tsx filename="app/dashboard/layout.tsx"
export const instant = false
```

Opta el segmento fuera de validación instantánea. Navegación bloquea en servidor.

---

## Known Issues & Limitations

- **Navigation stalls**: `cacheComponents: true` + `next-intl` causes 30s–3min stalls (#94550). Audit every `"use cache"` for request-time API leaks.
- **Edge runtime not supported** — requires Node.js
- **Static export (`output: 'export'`) not supported**
- **`Math.random()` / `Date.now()`** inside `use cache` execute at build time
- **`dynamic` route config incompatible with `cacheComponents`**
- **`unstable_cache` is legacy** — replace with `use cache`
- **Testing**: `next dev` caching differs from production. Test with `next build && next start`.
- **cacheHandlers keys include deployment ID** (16.2.6+): multi-deployment environments scope per-deployment.
- Todos los bugs de 16.3 Preview se resolvieron en el stable release (Jun 25, 2026).
---

## Migration from `unstable_cache`

```tsx
// Before: unstable_cache(['key'], { tags, revalidate })
// After:
async function getCachedTiers() {
  'use cache'
  cacheTag('tier-config')
  cacheLife('days')
  return fetchTiers()
}
```

### Incremental Adoption Path (Next.js 16.3+)

Staged migration workflow. **Nunca convertir todo de golpe.**

| # | Fase | Validación | Acción |
|---|---|-----------|--------|
| 0 | **Enable flag** | `cacheComponents: true` sin errores de build | `next build` limpio |
| 1 | **Validate** | Verificar cada route que NO tenga sync IO | `next build` — si falla → **stop** |
| 2 | **Opt out** | Routes problemáticas → `export const instant = false` | `next build` limpio |
| 3 | **Fix sync IO** | Mover `cookies()`/`headers()` a `<Suspense>` + `connection()` o Client Component | `next build` limpio |
| 4 | **Convert route-by-route** | Cada route convertida individualmente | Cada route bajo `.next/dev` |

> **Critical**: Synchronous IO prerender errors (ej. `cookies()` en layout) NO se pueden defer con `instant = false`. Fix obligatorio: `await connection()` + `<Suspense>` wrapping, O mover a Client Component.

---

## References

- [Caching (Getting Started)](https://nextjs.org/docs/app/getting-started/caching)
- [use cache Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [use cache: private Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-private)
- [use cache: remote Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote)
- [cacheComponents Config](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents)
- [cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife)
- [cacheTag](https://nextjs.org/docs/app/api-reference/functions/cacheTag)
- [updateTag](https://nextjs.org/docs/app/api-reference/functions/updateTag)
- [revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- [connection()](https://nextjs.org/docs/app/api-reference/functions/connection)
- [Instant Navigation Guide](https://nextjs.org/docs/app/guides/instant-navigation)
- [Optimizing Prefetching](https://nextjs.org/docs/app/guides/optimizing-prefetching)
- [PPR Platform Guide](https://nextjs.org/docs/app/guides/ppr-platform-guide)
- [Upgrading to Next.js 16](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components)
- [Next.js 16 Release Notes](https://nextjs.org/blog/next-16)
- [Next.js 16.2 Release Notes](https://nextjs.org/blog/next-16-2)
- [Next.js 16.3 Instant Navigations](https://nextjs.org/blog/next-16-3-instant-navigations)
- [Next.js 16.3 AI Improvements](https://nextjs.org/blog/next-16-3-ai-improvements)
- [GH Issue #89754: Nonce-based CSP incompatibility](https://github.com/vercel/next.js/issues/89754)
- [GH Discussion #94550: Navigation stalls](https://github.com/vercel/next.js/discussions/94550)
- [refresh() — Server Action router refresh](https://nextjs.org/docs/app/api-reference/functions/refresh)
- [Environment Variables — runtime with connection()](https://nextjs.org/docs/app/guides/environment-variables)
- [PR #95325 — Incremental adoption path](https://github.com/vercel/next.js/pull/95325)
- [PR #95311 — Explicit cacheLife recommendation](https://github.com/vercel/next.js/pull/95311)
- [PR #95760 — revalidateTag { expire: 0 } for route handlers](https://github.com/vercel/next.js/pull/95760)
- [PR #92113 — varyParams tracking](https://github.com/vercel/next.js/pull/92113)
- [PR #91968 — serverFastRefresh top-level](https://github.com/vercel/next.js/pull/91968)
- [PR #91711 — Server Actions cache fix standalone](https://github.com/vercel/next.js/pull/91711)
- [CVE GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4633-3j49-mh5q — Cache Confusion](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-p293-qw3h-jr36 — RCE on Windows (Critical, 16.3.3)](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36)
- [CVE GHSA-2xp9-vwfh-vxw4 — RCE via AVIF Image Optimization (Critical, 16.3.3)](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4)
- [August 2026 Security Release (16.3.3)](https://nextjs.org/blog/august-2026-security-release)
- [Next.js v16.3.4 Release — AVIF re-enabled (#97949)](https://github.com/vercel/next.js/releases/tag/v16.3.4)
- [Next.js Releases — 16.4.0 canary watch-list (#97695, #95233, #97926, #98000)](https://github.com/vercel/next.js/releases)
- [Next.js 16.3 Release Notes](https://nextjs.org/blog/next-16-3)
