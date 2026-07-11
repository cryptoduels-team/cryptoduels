# Next.js 16.3 — Preview Features (no stable aún)

> **Estado**: Preview (junio 2026). NO usar en producción.
> **CryptoDuels**: NO upgradear a 16.3 canary/preview. Esperar stable.

## Instant Navigations (blog: next-16-3-instant-navigations)

Nuevo paradigma de navegación SPA-like en server-driven Next.js.

### Requisitos

1. `cacheComponents: true` en `next.config.ts`
2. `partialPrefetching: true` en `next.config.ts`

### Stream / Cache / Block

Cuando una ruta `await`s datos en el servidor:

- **Stream** con `<Suspense>` → loading shell instantáneo
- **Cache** con `'use cache'` → UI cached instantánea
- **Block** con `export const instant = false` → desactiva instant navigation para esa ruta

### Partial Prefetching

En lugar de prefetch por link → prefetchReusable shell por ruta:

```typescript
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}
```

### Testing

```typescript
import { instant } from '@next/playwright'

test('navigation is instant', async ({ page }) => {
  await instant(page, async () => {
    await page.click('a[href="/dashboard"]')
    await expect(page.locator('h1')).toContainText('Dashboard')
  })
})
```

### Navigation Inspector

DevTools de Next.js 16.3 incluye Navigation Inspector para pausar navegaciones en el shell y ver qué se prefetchea.

## Turbopack 16.3 (blog: next-16-3-turbopack)

### Memory Eviction (dev mode)

- Reduce memory usage hasta 90% en dev sessions largas
- Reclaim compiler memory durante sesiones largas
- Requiere dev filesystem cache (default en 16.3)
- Desactivar: `experimental.turbopackMemoryEviction: false`

### Persistent File Cache for Builds

- Mismo cache persistente de dev ahora disponible para `next build`
- 2.3x más rápido en nextjs.org cold→cached
- Config: `experimental.turbopackFileSystemCacheForBuild: true`

### Rust React Compiler (experimental)

- Native Rust port del React Compiler (vs Babel)
- 20-50% más rápido en builds grandes
- Config: `experimental.turbopackRustReactCompiler: true`

### `import.meta.glob`

- API compatible con Vite para glob imports
- Trigger recompilation en dev cuando archivos se agregan/eliminan
- Solo funciona con Turbopack (no Webpack)

```typescript
const posts = import.meta.glob('./posts/*.mdx')
```

### HMR improvements

- Cold start 15%+ más rápido en apps complejas
- Single subscription tracking para chunks

### Local PostCSS config

- Config más cercana a cada archivo CSS
- Config: `experimental.turbopackLocalPostcssConfig: true`

## AI Improvements (blog: next-16-3-ai-improvements)

### Bundled docs through AGENTS.md

- `next dev` escribe/actualiza pointer a docs version-matched
- Manifestado automáticamente en `AGENTS.md`
- Opt-out: `agentRules: false` en `next.config.ts`
- Codemod manual (16.1 o anterior): `npx @next/codemod@canary agents-md`

### First-party Skills (16.3)

Skills para multi-step workflows:

1. **`next-dev-loop`** — Feedback loop completo: browser + console + network + React tree
2. **`next-cache-components-adoption`** — Adoptar Cache Components por feature
3. **`next-cache-components-optimizer`** — Optimizar routes para instant navigation

### Agent Browser with React introspection

- `agent-browser@^0.27` con React DevTools
- `react tree`, `react inspect`, `react renders start/stop`
- Requiere `--enable react-devtools`

### Actionable Errors

- Instant Insights presenta errores con 3 fixes labelados: Stream/Cache/Block
- **Copy prompt** button para paste-ready prompts
- Structured console output en `next build`
- Error pages escritas para agents en `nextjs.org/docs/messages`

### MCP Server

- Nuevos tools: `get_compilation_issues`, `compile_route`
- Knowledge base tools retirados (docs bundled ahora)

### Docs as Markdown

- Append `.md` a cualquier URL de docs → markdown plano
- `/docs/llms.txt` y `/docs/llms-full.txt` para agents

## Known Issues (Preview)

- Routes blocking no reportadas como Instant Insight cuando Partial Prefetching está activo
- Issues con Instant Insights tooling en Safari
- Preview tag: `npm install next@preview`
