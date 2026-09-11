# next-best-practices — material de referencia

## v16.2 Config Reference

```typescript
const nextConfig: NextConfig = {
  logging: { browserToTerminal: true },
  serverFastRefresh: true,
  // images: { maximumResponseBody: 1_048_576 },
  // turbopack: { fileSystemCacheForBuild: true },
}
```

### Production debugger (16.2)

`next start --inspect` — debugger Node.js en produccion. Util para profiling en staging, NO en produccion publica.

### ESLint Flat Config default (16.2)

`@next/eslint-plugin-next` usa ESLint Flat Config por defecto. `eslint.config.js` / `eslint.config.mjs` reemplazan `.eslintrc.*`.

### Build Adapters stable (16.2)

`adapterPath` es stable desde 16.2. Build adapters permiten integracion con frameworks staticos (Astro, Nuxt, Remix) via `next build --experimental-adapter-path`. Ver PR: #95352

### Experimental: prefetchInlining (16.2)

Agrupa segmentos de ruta en una sola respuesta de prefetch. Tradeoff: menos requests vs mayor payload.

```typescript
const nextConfig = { experimental: { prefetchInlining: true } }
```

### `transitionTypes` en `<Link>` (16.2)

Especifica tipos de View Transition por navegacion. Solo App Router. Array de string: `['fade']`, `['same-Origin']`, `['cross-Origin']`, `['none']`.

```tsx
import Link from 'next/link';
// Fade para navegacions cross-origin
<Link href="/" transitionTypes={['fade', 'cross-Origin']}>Externo</Link>
// Sin transicion
<Link href="/lobby" transitionTypes={['none']}>Lobby</Link>
// Fade en misma origin
<Link href="/duels" transitionTypes={['fade', 'same-Origin']}>Duels</Link>
```

- `['fade']` — transicion suave entre paginas
- `['same-Origin']` / `['cross-Origin']` — solo aplica al tipo especifico
- `['none']` — desactiva View Transition para esa navegacion
- Ver docs: https://nextjs.org/blog/next-16-2#transitiontypes-prop-for-nextlink

## Deprecated / Breaking (v16.2+)

- **`next lint`** deprecated — migrar a ESLint Flat Config (`eslint.config.js`). Ver PR de upgrade v16.
- **`eslint` en `next.config.*`** removido — usar Flat Config solo. Ver docs upgrading v16.

## v16 Config Reference (16.3+)

```typescript
const nextConfig: NextConfig = {
  cacheComponents: true,   // stable (no experimental)
  reactCompiler: true,     // stable
  serverFastRefresh: true,  // top-level (16.3)
  partialPrefetching: true, // opt-in: Instant Navigation
  turbopack: {
    // filesystemCache default: true (16.3)
    // memoryEviction default: 'full' (16.3) – 90% menos RAM en dev
  },
}
```

> **16.3 breaking**: `prefetchInlining` default a `true`. Si configurabas `experimental.prefetchInlining: false`, remover para mantener comportamiento viejo. `moduleResolution: "node"` deprecated → migrar a `"bundler"` o `"nodesNext"` en tsconfig.

## v16.3 Instant Navigation + Partial Prefetch

Requiere `cacheComponents: true`. Conviene `await` en server components: cada async es una decision (Stream / Cache / Block).

### `export const unstable_instant` (16.3+)

Valida que la ruta produce un **static shell** instantaneo. En dev y build, surfacea errores si hay `await` sin `Suspense` o `use cache` en el path de la entrada.

```tsx filename="app/store/[slug]/page.tsx"
export const unstable_instant = { prefetch: 'static' }

import { Suspense } from 'react'

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <>
      <Suspense fallback={<p>Cargando...</p>}>
        {params.then(({ slug }) => <ProductInfo slug={slug} />)}
      </Suspense>
      <Suspense fallback={<p>Verificando stock...</p>}>
        <Inventory params={params} />
      </Suspense>
    </>
  )
}
```

- `{ prefetch: 'static' }` — valida solo contenido build-time
- `{ prefetch: 'allow-runtime' }` — permite content con cache-runtime en prefetch
- `export const unstable_instant = false` — desactiva validacion para la ruta (layouts muy dinamicos)

### Instant = false (layouts)

Para layouts que leen cookies o datos de usuario: `export const unstable_instant = false`.

### Page loads vs Client navigations

- **Page load:** render from root → todo Suspense aplica
- **Client nav:** re-render solo desde layout compartido → Suspense en root puede ser invisible
- `useSearchParams()` suspend en page load, resuelve sync en client nav

### `Instant Insights` (dev panel)

Surfacea navigaciones lentas como errores con Fixes listos. Ver `nextjs16-skills` §v16.3.

## Suspense Boundaries

- `useSearchParams()` requiere `<Suspense>` boundary — causa CSR bailout sin el
- `usePathname()` seguro sin Suspense

### Anti-patrones

- **NO duplicar JSON-LD nonce pattern** — extraer a `<JsonLd data={obj} module="name" />` compartido al 4to uso.
- **NO usar Suspense sin error boundary** — SIEMPRE envolver con `catchError` boundary.
- **NO hardcodear sufijo en title metadata** — usar `template: '%s — CryptoDuels'` del root layout.
- **NO usar `prefers-reduced-motion` para saltar animaciones de juego** — Windows usuarios sin animaciones ven el juego roto. Fix: `data-game-animation`. Ver `framer-motion-game-animations` skill §9.
- **`forwardRef` obsolete en React 19** — pasar `ref` como prop directamente.
- **NO usar `useEffect` directamente** — fuente #1 de race conditions. Usar estado derivado, event handlers, Server Components, TanStack Query. Escape hatch: `useMountEffect`.
- **NO usar `revalidateTag(tag)` sin profile** (16.3+ breaking) — requiere `revalidateTag(tag, 'max')` o `revalidateTag(tag, { expire: 0 })`.
- **NO usar `moduleResolution: "node"` en tsconfig** (16.3 deprecated) — migrar a `"bundler"` o `"nodesNext"`.
- **NO confiar en `experimental.useCache` o `experimental.dynamicIO`** (16.3 removed) — usar `cacheComponents: true` top-level.
