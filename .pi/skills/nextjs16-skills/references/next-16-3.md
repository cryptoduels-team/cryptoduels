# Next.js 16.3 — Preview Features (no stable aún)

> **Estado**: Preview (junio 2026). NO usar en producción.
> **CryptoDuels**: NO upgradear a 16.3 canary/preview. Esperar stable.
> **Recordatorio (verificado 2026-11-17)**: `apps/web/next.config.mjs` **no** declara `cacheComponents` ni `partialPrefetching`, y no hay `'use cache'`/`cacheLife`/`cacheTag` en `apps/web`. Los snippets de config de este archivo son de la release, no estado del repo.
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

---

# Historial de Canaries Pre-Stable (OBSOLETO)

> **Nota**: 16.3.x stable ya publicado (actual: 16.3.6). Las canaries listadas son pre-16.3.0 y NO promueven a 16.4.0. Son referencia histórica.

## 16.3.0-canary.87–90 (Julio 2026 — preview, OBSOLETO)

### 16.3.0-canary.87 (Jul 13 2026 — preview.6)
- Release de preview.6 con Instant Navigations.

### 16.3.0-canary.88–89–90 (Julio 2026)
- Fixes de Instant Navigation: Partial Prefetching shell validation (#95151), URL data handling (#95365), unifica flags con `appShells` (#95415).
- Turbopack arena allocation: JSValues en arena, RawVc a 8 bytes (#95614).
- Rust React Compiler en Turbopack: SWC v72 + Rust React compiler, 20-50% builds más rápidos (#95536).
- `serverComponentsHmrCancellation` — nueva flag experimental para controlar HMR cancellation en server components (#95462).
- `revalidateTag` con `{ expire: 0 }` para route handlers — invalidación inmediata (#95760).

## TypeScript 7 Support (16.2.12 backport)

`next build` crash con SIGSEGV/SIGABRT cuando `typescript@7`. Fix backported a 16.2.12 con opt-in experimental `experimental.useTypeScriptCli` (#95831).

## 16.4.0-canary (Pre-stable, OBSOLETO)

### 16.4.0-canary.10–11 (Aug 28 2026)
- **Pages Router: soporte React 18 deprecado** (#97689, canary.10) — preview de 16.4.0, aun NO en stable.
- **Opcion Cache Components en create-next-app** (#97695).
- **Granular use-cache keys** (#95233, canary.11).

### 16.4.0-canary.8 (Aug 25 2026)
- Turbopack resolution through chained symlinks fix (#97825).
- feat(turbopack): resolve `/`-rooted imports from project directory (#97799).
- Turbopack: correctly trace through TypeScript `__importStar` (#97697).

### 16.4.0-canary.7 (Aug 25 2026)
- Fix ISR misses with backslashes in segments on Windows (#97876).
- **[next/image]: disable avif image optimization** (#97875) — mitigación del CVE-2026-66478 AVIF RCE.
- Upgrade React from `eafeac09` to `bd6ea412` (2026-08-24).

### 16.4.0-canary.6 (Aug 24 2026)
- Record fallback cache lifetime for blocking PPR routes (#97821, reverted in canary.7).
- Fix metadata prefetch cache key for search params (#97729).
- Improve file existence error handling in realpath_with_links (#97717).

### 16.4.0-canary.5 (Aug 24 2026)
- Document catchError for the Pages Router (#97748).
- Turbopack: emit/collect (#96631).

### 16.4.0-canary.4 (Aug 24 2026)
- [turbopack] defer NFT module content hashes (#97773).
- Turn off the adapter route collapses by default (#97774).
- Serve a run of fallback shells from one route entry (#97738).

### 16.4.0-canary.3 (Aug 23 2026)
- [devtools] Fix indicator dragging on touch screens (#97723).

### 16.4.0-canary.2 (Aug 22 2026)
- introduce an options struct for constructing backend storage (#97284).

### 16.4.0-canary.1 (Aug 21 2026)
- docs: fix parallelRouteKey parameter name in useSelectedLayoutSegment(s) (#97710).
- Turbopack: Avoid cloning paths in fs watcher (#97655).
- Remove generated error codes (#97687).
- [PPF] Instant validation for unstable_navigation() (#97309).
- Turbopack: trace graceful-fs calls (#97694).
- Add a Turbopack error for missing root layouts (#97639).
- Improve Partial Prefetching adoption checks (#97637).
- [PPF] unstable_prefetch() (#97622).
- fix(turbopack): give eager `import.meta.glob` values the ESM namespace (#96559).

## 16.3.1-canary (Pre-stable, OBSOLETO)

### 16.3.1-canary.8 (Aug 7 2026 — Turbopack defaults cambian)

> **OBSOLETO**: Superado por 16.3.3+ y 16.4.0-canary. Se mantiene como referencia historica.

**Estable 16.3.3 NO incluye estos cambios.** Eran canary-only (16.3.1-canary.8+).

- **CJS tree shaking habilitado por defecto** en Turbopack (#96779).
  Antes era opt-in vía `turbopackTreeShaking: true`. El flag fue renombrado a `turbopackModuleFragments` y default `false` en stable. Canary.8 → `true` por defecto.
- **Shared runtime habilitado por defecto** en Turbopack (#96778).
  Los chunks compartido entre routes ahora se comparten por defecto (antes opt-in). Reduce duplicate code en dev builds.
- **CJS tree shaking + shared runtime = ambos defaults en canary.8+.**
  **CryptoDuels**: ambos NO activados en stable 16.3.0. Upgrade a canary.8 o siguiente stable cuando esten maduros. Sin break en stable 16.3.0.
- `experimental.serverMinification` + expand `turbopackMinify` (#96578).
- Upgrade a SWC v75 (#96702).
- DiskWatcher fixes: polling bugs, mocked DiskFileSystem (#96440, #96353).

### 16.3.1-canary.9 (Aug 8 2026)
- Turbopack deadlock fix en `scope_and_block` (#95695). No afecta stable.
- Follow re-exports para side-effect free async modules (#95993).
- `next build` reemplaza `turbopack-build-events` trace span (#96746).

### 16.3.1-canary.10 (Aug 10 2026)
- Constants con valores que referencian otros → tratados como unsafe (#96190). Turbopack only.
