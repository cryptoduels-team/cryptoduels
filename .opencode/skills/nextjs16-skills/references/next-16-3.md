# Next.js 16.3 — Preview Features (no stable aún)

> **Estado**: Preview (junio 2026). NO usar en producción.
> **CryptoDuels**: NO upgradear a 16.3 canary/preview. Esperar stable.
> **Última verificación**: 2026-07-20. Última release canary: **v16.3.0-canary.90** (2026-07-20).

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

- 16.3 canary.88+: unifica flags con `appShells` (#95415).
- 16.3 canary.88+: shell validation mejorado (#95151), URL data handling (#95365).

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

### Arena Allocation (16.3 canary.88+)

- JSValues en arena memory, RawVc reducido a 8 bytes (#95614).
- Optimiza memoria y velocidad de compilación en Turbopack.

### TypeScript 7 Experimental CLI (16.3 canary.89+)

- TypeScript 7 experimental backend CLI (#95639).
- CryptoDuels usa TS 6.0.3 — verificar compatibilidad antes de adoptar.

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

- Nuevos tools: `get_compilation_issues`, `compile_route`.
- Knowledge base tools retirados (docs bundled ahora).
- Client: `next-devtools-mcp` en `.mcp.json` (auto-descubre running `next dev`).

### Docs as Markdown

- Append `.md` a cualquier URL de docs → markdown plano.
- Client con `Accept: text/markdown` → markdown automatic.
- Full index: `/docs/llms.txt` + `/docs/llms-full.txt` (llms.txt convention).

### CryptoDuels-specific impacts

| Feature | Impacto |
|---------|---------|
| TypeScript 7 (experimental) | `compilerOptions.ts` ya no valido en TS7. CryptoDuels usa TS 6.0.3 — verificar compatibilidad antes de adoptarlo. |
| SWC v72 + Rust React Compiler | CryptoDuels ya tiene `babel-plugin-react-compiler` activo para React 19.2.7. El Rust port es +20-50% mas rapido. Config: `turbopackRustReactCompiler: true`. |
| Service Workers for Pages Router | CryptoDuels usa App Router, no Pages Router → sin impacto directo. Serwist (`@serwist/next` v9.5.11) ya gestiona SWs en `src/sw.ts`. |
| Immutable static assets | docs #95348 + tests #95550 — static assets son immutable post-build. afecta builds CI. |
| Request Insights API | complete feature #93978 — expone perf data a dev tools/MCP. util para debug render performance. |
| Partial Prefetching improvements | shell validation #95151 + URL data #95365 — mejor precision en shell prefetched. |
| FormEvent → SubmitEvent | React 19.2.10+ deprecates `FormEvent` en handlers. Actualizar `e: FormEvent` → `e: SubmitEvent`. |
| Cache handler types | static type validation drops runtime asserts #95428 — mas fast validation en prod. |
| `import with {type: 'text'}` | enabled by default en Turbopack #95606 — import raw text de archivos. |
| `chunkingHeuristics` | experimental config #95019+#95026 — custom split strategies para Turbopack. |
| `use cache` code hash | function code hash per Turbopack #94234 — cambios body invalida hash. |
| Known Issues (actualizado) | blocking routes no reportadas con Partial Prefetching activo; Safari Instant Insights issues. |
| Next Beats demo | music player build en 16.3 preview — referencia de UI/UX con instant navigations. |
| serverComponentsHmrCancellation | nueva flag experimental para HMR cancellation en server components (#95462). |
| transitionTypes prop | prop `transitionTypes` en `<Link>` para tipos de View Transitions por navegación (#95365). |
| immutable static assets | assets nuevos en deploy son inmutables post-build (#95348). |
| Build Adapters stable | adapterPath estable desde 16.2 (#95352). |
| cache handler type validation | type validation stable, drops runtime asserts (#95428). |

## Known Issues (Preview)

- Routes blocking no reportadas como Instant Insight cuando Partial Prefetching está activo
- Issues con Instant Insights tooling en Safari
- Preview tag: `npm install next@preview`
