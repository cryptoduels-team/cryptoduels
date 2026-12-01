# Next.js 16 — releases con impacto en CWV (contexto historico)

Detalle movido desde `SKILL.md` § Next.js 16 — Cambios Relevantes. El pin del repo
(`16.4.5`) y la decision de mantener `cacheComponents` OFF siguen en `SKILL.md`; aqui va
el historial de releases y las features que hoy **no** aplican.

Fuentes primarias: [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6) ·
[v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)

## Actualidad: 16.4.6 latest stable (2026-11-09, bugfix backports)

- **16.4.6** (2026-11-09): backports, sin advisory nuevo — Tailwind pinned en create-next-app (#101307),
  compresión automática de route handler responses (#101280), fixes de Turbopack GC en dev (#101308).
  [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)
- **16.4.5** (2026-11-03, security-only): 7 advisories *moderate* (`use cache` cross-tenant disclosure
  GHSA-mfr8-8qww-v76h, cache leak GHSA-vc7v-qv4w-wrv8, poisoning de fallback shells en Cache Components
  GHSA-vvgp-ww4w-46vf, entre otros). Sin impacto en métricas CWV — pero es la razón de NO encender
  `cacheComponents` mientras el nonce CSP esté activo. [v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)
- Histórico útil: 16.3.6 (GHSA-vcvr-r3jv-pc5j, RCE en `next/og` ImageResponse) y 16.3.4 (re-habilita AVIF,
  fixes Turbopack crossOrigin). No hace falta fijar 16.3.x: 16.4.x los incluye.

## 16.2 Estable (marzo 2026) — CWV

- **~50% faster rendering** en server — mejora TTFB y LCP directo
- **~400% faster `next dev` startup** — DX, no prod
- **200+ bug fixes** Turbopack — estabilidad
- **Subresource Integrity** para JS — seguridad, no CWV

## 16.3 — INSTANT NAVIGATIONS (potencial CWV, HOY INACTIVO aquí)

Partial Prefetching: prefetches un shell reusable por ruta en vez de por enlace. Navegaciones se sienten como SPA sin perder beneficios server-driven.

```ts
// next.config.mjs — en CryptoDuels partialPrefetching NO está y depende de cacheComponents
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}
```

**Estrategias de navegacion instantanea:**
- **Stream** con `<Suspense>` — loading state instantaneo, contenido stream *(esta sí aplica hoy)*
- **Cache** con `'use cache'` — contenido cacheado reusable entre requests *(requiere cacheComponents)*
- **Block** con `export const instant = false` — opt-out de navegación instantanea

**Deep prefetch por enlace:**
```tsx
<Link prefetch={true} href="/duel/123">  // deep prefetch (no solo shell)
// + 'use cache' en data fetch = contenido pre-rendered
```

**Testing:** `instant()` helper de Playwright (`@next/playwright`)
**Debug:** Navigation Inspector en Next.js DevTools

## Turbopack default

2-5x builds faster (dev y build, Next.js 16). Mejoras 16.3: Memory Eviction (dev), Persistent Cache for Builds, Rust React Compiler, `import.meta.glob`.