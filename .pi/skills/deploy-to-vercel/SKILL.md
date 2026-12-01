---
name: deploy-to-vercel
description: Deploy applications and websites to Vercel. Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment".
metadata:
  author: vercel (adapted for CryptoDuels)
  version: "4.5.0"
verified: "2026-12-01"
scope: root
auto_invoke:
  - "Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\""
---

# Deploy to Vercel — CryptoDuels

Deploy the CryptoDuels frontend (`apps/web/`) to Vercel from a Turborepo monorepo. **Always deploy as preview** unless the user explicitly asks for production.

---

## CryptoDuels Monorepo Configuration

> Verificado: 2026-12-01. Deltas 25-30 nov: (a) **Standard builds**: los equipos Pro **existentes** también pasaron a usage-based billing (25-nov) — corrige la nota 17-nov "los existentes no cambian" (ver sección Billing); (b) security release nov-2026: el batch de 7 issues incluye **1 High** (GHSA-mfr8-8qww-v76h, cross-tenant cache disclosure, solo con Cache Components — `apps/web` lo tiene OFF), 16.4.5 es la rama **Active LTS** y ya lo parchea ([blog oficial](https://nextjs.org/blog/november-2026-security-release)); (c) **16.5.0-rc.1** (30-nov) es pre-release — no subir; el pin 16.4.5 sigue cubierto y no hay obligación de actualizar ([npm](https://www.npmjs.com/package/next), [releases](https://github.com/vercel/next.js/releases)); (d) **Firewall management centralizado** en public beta: los agentes pueden gestionar firewall (OWASP, Bot Protection, AI Bots) vía CLI (30-nov) ([changelog](https://vercel.com/changelog)); (e) Vercel Sandbox webhooks/desktop streaming (30-nov) — no aplica al repo.
> Verificado: 2026-11-18. Deltas Nov 2026: (a) **Next.js 16.4.5** cierra los 7 advisories del 03-nov-2026 (6 `medium` + 1 `High` — GHSA-mfr8-8qww-v76h, solo con Cache Components) y ya cubre los críticos de oct-2026; **16.4.6** es el último stable en npm — `apps/web` pinnea 16.4.5 ([advisories](https://github.com/vercel/next.js/security/advisories), [security release](https://nextjs.org/blog/november-2026-security-release)); (b) **Daemons** entra en Public Beta — solo producción, sin preview; se evalúa como alternativa al worker de Railway, **no se migra** (ver sección Daemons); (c) **Standard builds** pasan a usage-based billing para equipos **nuevos** (17-nov-2026), los existentes no cambian; (d) preset **pull-request-only** para preview builds (17-nov-2026) — recorta build minutes; (e) Speed Insights mide **soft navigations** por defecto (17-nov-2026); (f) deployment check de **feature flags** (23-nov-2026) — no aplica, ver ADR-0018; (g) `vercel help search` (19-nov-2026).
> Verificado: 2026-11-24. Deltas 2026-11-23/24: (a) **Next.js 16.4.6** confirma bugfixes-only (route-handler compression, Turbopack GC, pin Tailwind 4.3.3) — `apps/web` sigue en 16.4.5, sin breaking ([release](https://github.com/vercel/next.js/releases/tag/v16.4.6)); 16.5.0 solo en pre-release (`16.5.0-rc.1`, 30-nov); (b) **Vercel Drives** (23-nov) y request bodies de 20 MiB en Functions (20-nov, Public Beta) — sin uso en `apps/web` hoy (serverless sin estado persistente; worker en Railway); no se documentan hasta que haya un caso real.
> Verificado: 2026-09-03. Deltas May 2026: (a) Next.js security release — upgrade a **16.2.6** obligatorio (ver sección CVEs); (b) `priority` prop de `<Image>` deprecated → usar `preload`; (c) `images.qualities` array requerido en `next.config.mjs` cuando se define un bloque `images` custom; (d) Trusted Sources (OIDC) para bypass de protection sin secrets de larga duración; (e) `vercel firewall` CLI; (f) Fluid Compute GA — advertencia de shared module state; (g) Speed Insights integración (nueva sección).
> Aug 2026: **Next.js August 2026 Security Release** — 2 Critical CVEs (ver sección CVEs). **Speed Insights free tier** (Aug 25). **Vercel aplicaciones protegidas** de los CVEs de Aug 2026 sin acción requerida.
> Q2 2026: Bytecode caching Node.js 20+ (solo producción). Scale to One en Pro (warm instance hasta 14 días). Active CPU billing — solo pagás CPU activa, no I/O idle.
> Aug 2026 (v58.4.4, 2026-07-30): **@vercel/passport** stable 1.0.0 (removido beta). **@vercel/client v18.2.3**: `.vercelignored` files no longer reintroduced via `filePathMap` en `vercel deploy --prebuilt` (seguridad — previene reintroducción de ignore-listed files). **@vercel/next@4.20.5** / **@vercel/build-utils@13.36.3**: per-function `maxConcurrency` propagation to Lambda groups — los límites de concurrencia configuranos en `vercel.toml` o `now.json` se propagan automaticamente a cada grupo Lambda generado por rutas de Next.js. **No breaking changes** para standard deploy workflow.
> Jul 2026 (previo): `vercel.toml` siempre habilitado (flag `VERCEL_TOML_CONFIG_ENABLED` removido). Support for Node.js Routing Middleware entrypoints through `proxy.entrypoint` with `proxy.matcher` path matching. Connect connectors via custom environment slug/ID.
> Q1 2026 (vigente): Retención smart para previews con PR abierto; Native Deployment Checks; AI agent CLI (`discover`/`guide`); OAuth 2.0 Device Flow (legacy `--github`/`--gitlab`/`--bitbucket` removidos 26-Feb-2026).
> Aug 2026: **Dominio gratuito con Pro** (12-Aug) — todos los equipos Pro pueden reclamar un dominio gratis por 1 año (6 TLDs, ver sección Free Domain). **One-click Node.js upgrade** (13-Aug) — dashboard ahora permite subir de cualquier versión <22 a Node 24 con un click. **ECH en CDN** (14-Aug) — Encrypted Client Hello soportado para dominios en Vercel DNS, encripta SNI del TLS handshake.

```
cryptoduels/              ← monorepo root
├── apps/
│   └── web/             ← Next.js frontend — this is what Vercel builds
├── packages/
│   └── shared/
├── turbo.json
└── pnpm-workspace.yaml
```

### Vercel Project Settings (Dashboard → Settings → Build & Deployment)

| Setting | Value |
|---------|-------|
| **Root Directory** | `apps/web` |
| **Build Command** | No versionado. `apps/web/vercel.json` solo fija `installCommand`, así que Vercel usa su default detectado (`next build` en `apps/web`). Si se overridea a Turbo, usá `cd ../.. && pnpm exec turbo run build --filter=web` — **`npx` está prohibido por AGENTS.md** (un solo package manager, `pnpm dlx` para herramientas puntuales). |
| **Install Command** | `corepack pnpm install --frozen-lockfile` (versionado en `apps/web/vercel.json`, no auto-detectado) |
| **Node.js Version** | 24 (`engines.node: "24.x"` en la raíz y en `apps/web/package.json`) |

> **One-click Node.js upgrade (Aug 2026)**: El dashboard de Vercel ahora permite a team owners y miembros subir cualquier proyecto con Node ≤20 a **Node 24** con un click. Si el proyecto ya define Node en `package.json`, ese debe actualizarse manualmente. Deployments existentes no se ven afectados. Ver: `https://vercel.com/d?to=%2F%5Bteam%5D%23upgrade-deprecated-nodejs-versions`

> **El installCommand vive en `apps/web/vercel.json`** (único `vercel.json` del repo): fija `corepack pnpm install --frozen-lockfile`, crea un shim de pnpm y verifica la versión. Consecuencias operativas:
> - Si `packageManager` (hoy `pnpm@12.5.1`) cambia, el shim de `vercel.json` **no** se actualiza solo: el path versionado ahí es `12.1.0`. Divergencia conocida, pendiente de decisión humana — no la "arregles" editando el lockfile ni el `packageManager`.
> - `pnpm install` suelto en el dashboard **no** aplica; el dashboard no gana sobre el fichero. Para cambiarlo, se edita `apps/web/vercel.json`.
> - El `--frozen-lockfile` replica el gate de CI: un lockfile desincronizado falla el deploy en vez de instalarse en silencio.

> Why `cd ../..`? Vercel sets the working directory to `apps/web`. We must navigate to the monorepo root to run `turbo`, which reads `turbo.json` and resolves workspace dependencies.
>
> **Build local** (desarrollo): `pnpm turbo build --filter=web` — funciona desde la raíz del monorepo con pnpm workspaces.

### Turborepo Cache — Environment Variable Declarations

`NEXT_PUBLIC_*` variables are inlined at build time by Next.js. Declare them in `turbo.json` so Turborepo invalidates cache when they change:

```json
{
  "$schema": "https://turborepo.com/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "env": [
        "NEXT_PUBLIC_WS_URL",
        "NEXT_PUBLIC_CHAIN_ID",
        "NEXT_PUBLIC_USDC_ADDRESS",
        "NEXT_PUBLIC_VAULT_ADDRESS",
        "NEXT_PUBLIC_RPC_URL",
        "NEXT_PUBLIC_WAYPOINT_CLIENT_ID",
        "NEXT_PUBLIC_WC_PROJECT_ID"
      ],
      "outputs": [".next/**", "!.next/cache/**"]
    }
  }
}
```

Without these declarations, Turborepo may serve a stale cached build with old env values baked in — a hard-to-debug issue.

---

## Required Environment Variables

Set in Vercel Dashboard → Settings → Environment Variables. Each variable can have different values per environment (Production / Preview / Development).

| Variable | Environments | Description |
|----------|-------------|-------------|
| `NEXT_PUBLIC_WS_URL` | Production, Preview | Worker WebSocket URL (`wss://ws.cryptoduels.gg` en prod, Railway URL en Preview) |
| `NEXT_PUBLIC_CHAIN_ID` | Production, Preview | `2020` (mainnet) o `202601` (Saigon testnet) |
| `NEXT_PUBLIC_USDC_ADDRESS` | Production, Preview | USDC contract address según red |
| `NEXT_PUBLIC_VAULT_ADDRESS` | Production, Preview | Vault contract address según red |
| `NEXT_PUBLIC_RPC_URL` | Preview, Development | RPC URL para red de pruebas/local |
| `NEXT_PUBLIC_WAYPOINT_CLIENT_ID` | Production, Preview | Ronin Waypoint client ID |
| `NEXT_PUBLIC_WC_PROJECT_ID` | Production, Preview | WalletConnect project ID |
| `NEXT_PUBLIC_MOCK_MODE` | Development only | `true` para activar wallet mock en local |

**Regla Preview**: apuntar Preview al worker de Railway en Saigon (`202601`). Production a mainnet.

After adding or changing any environment variable, **redeploy** — variables are baked into the Next.js build and don't hot-reload.

To sync local dev environment from Vercel:
```bash
vercel env pull .env.local
```

---

## CSP / Nonce Note

Our `proxy.ts` middleware generates a per-request nonce injected into CSP headers. This means:

- **All pages are dynamically rendered** — no static HTML shell at CDN edge.
- `unsafe-eval` is allowed in dev/preview (for Turbopack HMR); **blocked in production**.
- **Do NOT enable `cacheComponents: true`** in `apps/web/next.config.mjs` — nonce-based CSP and PPR/Cache Components are fundamentally incompatible (static shell scripts have no access to the per-request nonce). See `next-cache-components` skill for details.
- **XSS en nonces (CVE-2026-44576)**: `next@16.2.6` incluye el fix; el floor real hoy es **16.4.5** (ver `references/troubleshooting.md`). Cualquier versión anterior a 16.2.6 con CSP nonces + App Router es vulnerable.

> **Routing Middleware sigue corriendo en Edge runtime** (V8, no Node.js APIs, 25s response timeout). Esto es lo que necesitamos para `proxy.ts` — Edge Functions standalone están deprecadas (Abr 2026), pero Routing Middleware NO lo está. No migrar `proxy.ts` a Node.js runtime.

### PWA / Serwist: comportamiento distinto en Vercel

`apps/web/next.config.mjs` **desactiva Serwist cuando `process.env.VERCEL` está definido** (`@serwist/next` usa brace-expansion CJS y rompe el bundler ESM de Next 16 en Vercel). Consecuencia operativa al deployar:

- En Vercel el service worker **no se compila**: se sirve el `public/sw.js` prebuilt y commiteado. Un cambio en `src/sw.ts` **no** llega a producción hasta que alguien regenere y commitee `public/sw.js` con un build local.
- En local sí compila desde `src/sw.ts` (salvo `NODE_ENV=development`). Por eso un `agent-browser` local puede ver un SW distinto al de preview.
- Verificar tras un deploy que toque el SW: `vercel inspect <url>` + comprobar que el deployment incluye `public/sw.js` con la revisión nueva. Si el jugador sigue con el SW viejo, el fix es publicar un `sw.js` con bytes distintos (el navegador solo actualiza por diff).

> Fuente primaria: `apps/web/next.config.mjs` (comentario y guard `if (!process.env.VERCEL)`).

### ECH — Encrypted Client Hello (Aug 2026)

Vercel CDN soporta ECH para dominios gestionados por Vercel DNS: encripta el SNI del TLS handshake, previniendo que observadores de red vean a qué hostname se conecta el cliente (solo ve `vercel-ech.com`). Gestionado por plataforma, habilitado automáticamente en navegadores compatibles (Chrome, Edge, Firefox). Ver: [CDN Encryption docs](https://vercel.com/docs/cdn-security/encryption#encrypted-client-hello-ech).

---

## Runtime: Node.js por defecto (Edge deprecation 2026)

**Vercel deprecó Edge Functions standalone** (Abr 2026) — recomienda Node.js runtime para Vercel Functions con Fluid Compute y Active CPU pricing. Para CryptoDuels:

- **Routing Middleware (`proxy.ts`)**: SIGUE en Edge runtime (no migrar — caso soportado).
- **Vercel Functions / Route Handlers (`app/api/*/route.ts`)**: usar Node.js runtime (default — no `export const runtime = 'edge'`).
- **Si encontrás `export const runtime = 'edge'` en route handlers**: removerlo. Excepción: handlers stateless que requieren geo-edge específico.

Ventajas Node.js runtime: full npm ecosystem (viem 2.49.0, ws), Fluid Compute, Active CPU pricing (solo pagás CPU activa — crítico para endpoints que esperan I/O, como validaciones on-chain).

### Fluid Compute — Advertencias CryptoDuels

Fluid Compute (GA, habilitado por defecto en proyectos nuevos) permite que múltiples requests compartan una misma instancia de función warm, eliminando cold starts para el 99% de requests en producción.

**⚠️ Shared module state**: múltiples requests concurrentes comparten el scope de módulo Node.js. Cualquier variable mutable declarada fuera de un request handler puede ser leída/escrita por requests concurrentes. Antes de añadir lógica con estado a un Route Handler, auditar que no haya variables de módulo mutables (contadores, caches en memoria, etc.).

Habilitarlo: Dashboard → Project → Functions tab → activar Fluid Compute. No requiere cambios de código.

### maxConcurrency per-function (v58.4.4+, propagation automático)

A partir de @vercel/next@4.20.5, los límites de `maxConcurrency` definidos en `vercel.toml` (o `now.json`) se propagan automaticamente a cada grupo Lambda generado por las rutas de Next.js. No necesitas configurar concurrencia por ruta — Vercel la deriva automaticamente de tu configuracion global.

> **CryptoDuels no usa `vercel.toml`.** El `rootDirectory` del proyecto es `apps/web`, y Vercel lee la configuración de dentro de ese directorio — un `vercel.toml` en la raíz del monorepo se ignora en silencio. Se borró en #1611 por ser configuración muerta. Si necesitas estas opciones, el fichero va **dentro de `apps/web/`** (`vercel.json` o `vercel.toml`), nunca en la raíz.

Configuración recomendada (dentro de `apps/web/`, no en la raíz):
```toml
[build]
maxConcurrency = 20  # default Vercel, suficiente para WS-heavy + API on-chain

[dev]
maxConcurrency = 10  # más bajo en dev para evitar saturar recursos locales
```

Para endpoints específicos que requieren limites custom (ej. un endpoint de resolucion de duelos que espera I/O on-chain):
```toml
[[routes]]
src = '/api/duel/resolve'
maxConcurrency = 5

[[routes]]
src = '/api/(.*)'
maxConcurrency = 20
```

> **Nota**: no confundir `maxConcurrency` con `scaleToZero` (Scale to One). `maxConcurrency` controla cuantos requests concurrentes maneja una instancia; `scaleToZero` controla si la instancia se apaga tras inactividad.

Extras en Pro: **Scale to One** (instancia warm hasta 14 días desde el último request), **Bytecode Caching** (Node 20+, solo producción — reduce cold starts en funciones poco frecuentes).

### Build Machines — Basic vs Elastic (Sep 2026)

Vercel ofrece dos tipos de build machines en Pro/Enterprise:

| Tipo | Specs | Ideal para |
|------|-------|-----------|
| **Elastic** (default) | 14 vCPU / 25 GB | Builds grandes, monorepos pesados |
| **Basic** | 2 vCPU / 8 GB | Apps pequeñas, reducir costos de preview |

Para CryptoDuels (`apps/web` es Next.js 16.4.5 en monorepo Turborepo): **Elastic es recomendado** dado que `turbo run build --filter=web` resuelve dependencias de `packages/shared` y necesita memoria para el cache de Turborepo. Basic puede ser útil solo si se aísla el build de `apps/web` sin cache compartido.

> Source: [Vercel Changelog — Sep 3, 2026](https://vercel.com/changelog/basic-build-machines)

### Billing de builds — Standard builds (25-nov-2026)

**Los Standard builds pasaron a usage-based billing para los equipos Pro existentes** (25-nov). La nota previa de 17-nov — "solo equipos nuevos, los existentes no se ven afectados" — quedó desactualizada: si el plan de CryptoDuels es Pro (existente o nuevo), asumí **consumo variable de build minutes** en vez de una cuota plana por asiento, y revisá el consumo real antes de planear deploys masivos o agentes con pushes frecuentes.

> Source: [Vercel Changelog — 25 Nov 2026](https://vercel.com/changelog)

### Preset pull-request-only para preview builds (17-nov-2026)

Opción de proyecto que **salta el deploy en cada push a una rama sin PR abierto en GitHub**. Recomendado para CryptoDuels si el límite de build minutes del plan se agota con pushes intermedios: las ramas de agentes que aún no abrieron PR dejan de consumir minutos, y el preview nace con el PR.

- Dónde: Dashboard → Settings → Build & Deployment → preview deployments → preset *Pull request only*.
- Interacción con retención inteligente: un preview asociado a PR abierto **no** se borra al expirar la ventana (ver sección Retention Policy). Combinar ambos elimina el parpadeo "push → preview muere → PR reabre preview".
- Coste: sin PR no hay URL para revisar visualmente. Si un agente necesita `agent-browser` sobre un push previo al PR, abrí el PR antes de pedir el preview.

> Source: [Vercel Changelog — 17 Nov 2026](https://vercel.com/changelog/pull-request-only-preset-now-available-for-preview-builds).

### Daemons (Public Beta, nov-2026) — evaluación, NO migración

Vercel Daemons corre **procesos de fondo de larga duración desde imágenes de contenedor** (consumidores de cola, runners de jobs) y mantiene el número de instancias que declares por región, reiniciando las que salen o crashean. Forma de config según la doc (los ejemplos asumen `root` relativo a la raíz del proyecto; en este repo la raíz Vercel es `apps/web`, así que apuntar a `apps/worker` obligaría a mover el `rootDirectory` — decisión de producto, no de config):

```json
{
  "daemons": {
    "worker": {
      "root": "worker/",
      "entrypoint": "Dockerfile",
      "instances": { "iad1": 2 },
      "terminationGracePeriodSeconds": 50
    }
  }
}
```

**Estado del arte que sí está documentado (beta):**

| Aspecto | Comportamiento documentado |
|---|---|
| Entornos | Solo **producción**. Preview deployments **no soportados** |
| Escalado | Instancias fijas por región, ajustables por dashboard/CLI/API; **sin autoscaling** |
| Storage | **Efímero**, sin volumen persistente |
| Apagado | `SIGTERM`, espera por defecto 30 s, `terminationGracePeriodSeconds` de 0 a 3600 |
| Bindings | `bindings` de tipo `service` con `format: "url"` → HTTP entre servicios del mismo proyecto |
| Límites por plan | Hobby tiene cuotas de Active CPU y Provisioned Memory; esperar trabajo consume Provisioned Memory pero no Active CPU |

> Sources: [Vercel Daemons docs](https://vercel.com/docs/daemons), [Daemons limits](https://vercel.com/docs/daemons/limits).

**Por qué el worker de CryptoDuels NO se migra en este ciclo:**

1. **El gateway WebSocket persistente no está cubierto por la doc.** Los bindings documentados son HTTP (`format: "url"`); no hay evidencia primaria de session affinity ni de upgrades WS bidireccionales gestionados por la plataforma. Nuestro `apps/worker` sirve `wss://` con sesiones por jugador, heartbeat y pub/sub de Redis entre instancias: sin esa garantía, migrar sería apostar producción a un comportamiento no documentado.
2. **Beta puede romper antes de GA.** La propia doc declara Preview no soportado, sin autoscaling y con storage efímero. Nuestro worker ya corre en Railway con estado reconstruido desde eventos on-chain — no hay urgencia que justifique el riesgo. Cross-ref: skill `railway-general-knowledge` (Railway es la fuente de verdad del worker; no contradice nada de esta skill).
3. **Costo de plataforma, no de código.** Un daemon consume Provisioned Memory por hora de reloj aunque esté idle. Un worker WS casi siempre idle en CPU pero siempre vivo es el peor caso de esa métrica.

**Cuándo reabrir la evaluación:** si Vercel publica en GA soporte explícito de WebSocket/long-lived connections con session affinity, o si aparece una tarea que sí encaja en el molde documentado (consumidor de una cola, p. ej. el `ORPHAN_KEEPER` o el backfill de `getLogs`) y se decide moverla del worker a un daemon aparte. Hasta entonces, **un `daemons` en `vercel.json` es drift**, no una mejora — por eso `references/rules.yaml` lo bloquea como anti-pattern.

> Línea de carga: un daemon no reduce ni aumenta la capacidad de `apps/web`. `apps/web` sigue siendo serverless Fluid Compute (p95 de route handlers atado a la RPC de Ronin, no al build). El worker sigue aguantando los WebSockets concurrentes en Railway según `ws-protocol` + `concurrency-patterns`; Vercel no participa en esa ruta.

---

## Next.js 16 — `<Image>` Breaking Changes

**`priority` prop deprecated en Next.js 16** → usar `preload`:

```tsx
// ❌ Deprecated
<Image src="/hero.jpg" alt="Hero" priority />

// ✅ Next.js 16+
<Image src="/hero.jpg" alt="Hero" preload />
```

**`images.qualities` ahora requerido** en `next.config.ts` (solo si definís `qualities` no-default):

> **Estado en CryptoDuels**: `apps/web/next.config.mjs` **no tiene bloque `images`** — no hay `deviceSizes`/`qualities`/`formats` custom, así que Next aplica defaults y este cambio no bloquea el deploy. Si alguna vez se añade optimización AVIF/WebP propia, el array `qualities` es obligatorio en Next 16 o el build falla. La regla `config-next-image-qualities` de `references/rules.yaml` queda como `warn` por eso.

```ts
// apps/web/next.config.mjs
images: {
  deviceSizes: [640, 768, 1024, 1280, 1536, 1920],
  imageSizes: [32, 48, 64, 96, 128],
  qualities: [50, 75, 85, 100], // requerido en Next.js 16
  formats: ['image/avif', 'image/webp'],
}
```

Optimización de costes: `images.minimumCacheTTL: 2678400` (31 días) reduce transformaciones repetidas en Vercel Image Optimization.

---

## OG Image Generation (`@vercel/og`)

Para generar imágenes dinámicas de Open Graph (social cards, duel previews):

```tsx
// app/api/og/route.tsx  — App Router incluye @vercel/og via next/og, no instalar aparte
import { ImageResponse } from 'next/og';

export const runtime = 'edge'; // Excepción válida: @vercel/og es stateless + Edge-optimized

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const player = searchParams.get('player') ?? 'Player';
  return new ImageResponse(
    <div style={{ display: 'flex', fontSize: 48, background: '#0a0a0a', color: '#fff', padding: 40 }}>
      {player} · CryptoDuels
    </div>,
    { width: 1200, height: 630 }
  );
}
```

- Bundle limit: **500KB** (incluye JSX, fuentes, imágenes).
- Sólo `Noto Sans` incluida por defecto. Fuentes custom vía opción `fonts`.
- Añadir la ruta a `robots.txt` → `Allow: /api/og` para que crawlers de redes sociales accedan.
- Vercel cachea automáticamente las imágenes generadas en CDN (headers correctos inyectados automáticamente).

Cross-ref: skill `seo` (Q2 2026).

---

## Speed Insights (CWV)

Monitorización de Core Web Vitals en campo (usuarios reales, no synthetic):

> **Speed Insights free tier (Aug 25, 2026)** — Ahora disponible en todos los planes de Vercel (previamente solo Plus). Incluye overview gratuito de performance con datos de campo reales. Paid capabilities continúan en Speed Insights Plus.
> Source: [Vercel Changelog — Aug 25, 2026](https://vercel.com/changelog/speed-insights-free-tier)

> **Soft navigations (17-nov-2026)** — Speed Insights ahora mide **soft navigations por defecto**: reporta CWV también en cambios de ruta client-side de una SPA, no solo en cargas completas. Para CryptoDuels eso significa que la navegación `lobby → duelo → resultado` (App Router, sin full reload) ya suma muestras de INP/LCP propias; antes esas rutas no aparecían y el dashboard subestimaba el coste real. Efecto práctico: el INP del duelo deja de esconderse detrás del LCP del landing. Revisá el dashboard después del próximo deploy a producción antes de concluir que un "no data" es falta de tráfico.
> Source: [Vercel Changelog — 17 Nov 2026](https://vercel.com/changelog/speed-insights-now-measures-soft-navigations).

```bash
pnpm add @vercel/speed-insights
```

```tsx
// apps/web/app/(interactive)/layout.tsx — NO en apps/web/app/layout.tsx
import { SpeedInsights } from '@vercel/speed-insights/next';

export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
```

- Trackea LCP (<2.5s), INP (<200ms), CLS (<0.1) por deployment y por ruta.
- **No trackea en desarrollo local** — solo en deployments de Vercel (Preview + Production).
- Dashboarden Vercel → Analytics → Speed Insights.

Cross-ref: skill `core-web-vitals`.

---

## Native Deployment Checks (Abr 2026)

Vercel corre `lint` y `typecheck` (cualquier script en `package.json`) **en paralelo al build** en cada deployment. Configurable en Dashboard → Settings → Deployment Checks.

> **Deployment check de feature flags (23-nov-2026)**: Vercel añade un check que detecta flags usadas en el código pero ausentes del proyecto. No aplica a CryptoDuels: se rechazó `@vercel/flags` (solo funciona en Vercel; el worker de Railway no podría leer flags — ADR-0018) y el core vive en `packages/shared/src/lib/flags.ts` (home-grown, determinista). Si alguna vez se adoptan flags nativas de Vercel, activar este check en Production.
> Source: [Vercel Changelog — 23 Nov 2026](https://vercel.com/changelog)

Recomendación CryptoDuels:
- **Activar** `lint` (Biome) y `typecheck` (`tsc --noEmit`) marcados como `required` en Production.
- En Preview: `required: false` para no bloquear iteración rápida.

```jsonc
// apps/web/package.json
{
  "scripts": {
    "lint": "biome check .",
    "typecheck": "tsc --noEmit"
  }
}
```

Recordatorio: el workflow type-check de GH Actions está pospuesto (free-tier minutes, commit `797daaf`) — Native Deployment Checks lo reemplaza temporalmente sin gastar minutos del free tier.

---

## Retention Policy (Abr 2026)

- **Hobby plan**: cap máximo 30 días desde 29-Abr-2026. Deployments fuera de la ventana se borran automáticamente.
- **Excepciones (todos los planes)**: las 10 producciones más recientes + cualquier deployment aliased se preservan SIEMPRE.
- **Smart retention para previews (17-Abr-2026, todos los planes)**: previews con PR abierto/no-merged ya NO se borran al expirar. Podés usar ventanas cortas sin perder previews activos.

---

## Free Domain Promo (Pro Plan)

> Source: [Vercel Changelog — Aug 12, 2026](https://vercel.com/changelog/free-domain-for-one-year-now-for-all-pro-teams)

Todos los equipos Pro (nuevos y existentes) pueden reclamar **un dominio gratuito por un año** desde la búsqueda de dominios en el dashboard.

| Detalle | Valor |
|---------|-------|
| TLDs disponibles | `.app`, `.dev`, `.online`, `.site`, `.space`, `.store`, `.tech`, `.website` |
| Cantidad | 1 dominio por equipo |
| Vencimiento | Renueva automáticamente al precio regular tras el primer año |
| Dónde reclamar | `vercel.com/domains` en el dashboard |

**Estrategia de costos:** Para CryptoDuels (Hobby/Pro balanceado):
- **Hobby**: sin dominio custom incluido — usar `*.vercel.app` default (gratis para previews) o `*.now.sh`
- **Pro**: **aprovechar el free domain** para cualquier dominio secundario/landing/checkout que no sea el dominio principal (`duels.gg`) — el dominio principal tiene su propio registro, el free domain es ideal para dominios auxiliares
- **Recomendación**: Reclamar `.tech` (relacionado con gaming/tech) o `.site` (genérico, barato de renew post-year-1)

Cross-ref: `secrets-management` (manejo de domain variables en env).

---

## Step 1: Gather Project State

```bash
git remote get-url origin 2>/dev/null
cat .vercel/project.json 2>/dev/null || cat .vercel/repo.json 2>/dev/null
vercel whoami 2>/dev/null
vercel teams list --format json 2>/dev/null
```

### Team selection

If the user belongs to multiple teams, present all team slugs as a bulleted list and ask which one. Once selected, pass `--scope <team-slug>` on all subsequent CLI commands.

If already linked (`.vercel/project.json` or `.vercel/repo.json` exists), the `orgId` in those files determines the team — no need to ask.

**Do NOT** use `vercel project inspect`, `vercel ls`, or `vercel link` to detect state in an unlinked directory — they will prompt interactively. Only `vercel whoami` is safe to run anywhere.

---

## Step 2: Choose a Deploy Method

### Linked + has git remote → Git Push (preferred)

1. Ask the user before pushing:
   ```
   This project is connected to Vercel via git. I can commit and push to
   trigger a deployment. Want me to proceed?
   ```

2. Commit and push:
   ```bash
   git add .
   git commit -m "deploy: <description>"
   git push
   ```
   Non-production branches → Preview deployment. `main` → Production deployment.

3. Retrieve the preview URL (if CLI authenticated):
   ```bash
   sleep 5
   vercel ls --format json
   ```
   Find the latest entry in the `deployments` array — its `url` field is the preview URL.

---

### Linked + no git remote → `vercel deploy`

```bash
vercel deploy apps/web -y --no-wait
```

For production (only if user explicitly asks):
```bash
vercel deploy apps/web --prod -y --no-wait
```

Check status:
```bash
vercel inspect <deployment-url>
```

---

### Not linked + CLI authenticated → Link first, then deploy

1. Ask which team (if multiple).

2. Link with repo-based linking (preferred):
   ```bash
   vercel link --repo --scope <team-slug>
   ```
   If no git remote:
   ```bash
   vercel link --scope <team-slug>
   ```

3. Verify Vercel project settings (Root Directory = `apps/web`, build command as above).

4. Deploy using the best available method.

---

### Not linked + CLI not authenticated → Install, auth, link, deploy

```bash
# Install CLI (pnpm, as per project convention)
pnpm add -g vercel

# Authenticate (OAuth 2.0 Device Flow desde Feb 2026)
vercel login
```

> **Login flow change (Feb-2026)**: `vercel login your@email.com` y los flags `--github`/`--gitlab`/`--bitbucket`/`--oob` están removidos. El flujo actual es OAuth 2.0 Device Flow — `vercel login` abre una URL para autorizar el dispositivo.

Then link and deploy as above.

---

### Comandos útiles 2026

| Comando | Uso |
|---------|-----|
| `vercel httpstat <path>` | Visualizar timing HTTP del deployment |
| `vercel rolling-release configure/start/approve/complete` | Gradual rollout (ver `deployment-strategies` skill) |
| `vercel redirects list` / `vercel redirects add /old /new --status 301` | Gestionar redirects sin tocar `apps/web/next.config.mjs` |
| `vercel firewall` | Gestionar reglas de firewall, IP blocks, attack mode desde CLI. **Firewall management centralizado en public beta** (30-nov): OWASP, Bot Protection y AI Bots administrables vía CLI, incluidos desde agentes ([changelog](https://vercel.com/changelog)) |
| `vercel discover --format=json` / `vercel guide` | Para AI agents: Marketplace integrations e instrucciones |
| `vercel env update KEY` | Actualizar variable de entorno |
| `vercel help search <texto>` | Buscar comandos CLI por descripción natural (23-nov-2026: [changelog](https://vercel.com/changelog)) |

---

### No-Auth Fallback (Claude Code terminal)

```bash
bash .pi/skills/deploy-to-vercel/resources/deploy.sh apps/web
```

**Tell the user:** "Your deployment is ready at [previewUrl]. Claim it at [claimUrl] to manage your deployment."

---

## Output

Always show the user the deployment URL.

- **Git push:** Use `vercel ls --format json` to find the preview URL. If CLI isn't authenticated, tell the user to check the Vercel dashboard or commit status checks.
- **CLI deploy:** Show the URL returned by `vercel deploy --no-wait`. Use `vercel inspect <url>` to check build status.
- **No-auth fallback:** Show both preview URL and claim URL.

**Do not** curl or fetch the deployed URL to verify it works. Just return the link.

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/troubleshooting.md`](references/troubleshooting.md): Troubleshooting.
