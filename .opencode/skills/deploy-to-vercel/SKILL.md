---
name: deploy-to-vercel
description: Deploy applications and websites to Vercel. Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment".
metadata:
  author: vercel (adapted for CryptoDuels)
  version: "4.4.0"
scope: root
auto_invoke:
  - "Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\""
---

# Deploy to Vercel — CryptoDuels

Deploy the CryptoDuels frontend (`apps/web/`) to Vercel from a Turborepo monorepo. **Always deploy as preview** unless the user explicitly asks for production.

---

## CryptoDuels Monorepo Configuration

> Verificado: 2026-08-25. Deltas May 2026: (a) Next.js security release 13 advisories — upgrade a **16.2.6** obligatorio (ver sección CVEs); (b) `priority` prop de `<Image>` deprecated → usar `preload`; (c) `images.qualities` array requerido en `next.config.ts`; (d) Trusted Sources (OIDC) para bypass de protection sin secrets de larga duración; (e) `vercel firewall` CLI; (f) Fluid Compute GA — advertencia de shared module state; (g) Speed Insights integración (nueva sección).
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
| **Build Command** | `cd ../.. && npx turbo run build --filter=web` |
| **Install Command** | `pnpm install` (auto-detected from root) |
| **Node.js Version** | 22 (required — v20 causes vague build errors) |

> **One-click Node.js upgrade (Aug 2026)**: El dashboard de Vercel ahora permite a team owners y miembros subir cualquier proyecto con Node ≤20 a **Node 24** con un click. Si el proyecto ya define Node en `package.json`, ese debe actualizarse manualmente. Deployments existentes no se ven afectados. Ver: `https://vercel.com/d?to=%2F%5Bteam%5D%23upgrade-deprecated-nodejs-versions`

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
| `NEXT_PUBLIC_SENTRY_DSN` | Production, Preview | Sentry error tracking DSN (client-side) |
| `NEXT_PUBLIC_MOCK_MODE` | Development only | `true` para activar wallet mock en local |
| `SENTRY_AUTH_TOKEN` | Production, Preview | Sentry source maps upload token (server build) |
| `SENTRY_ORG` | Production, Preview | Sentry organization slug |
| `SENTRY_PROJECT` | Production, Preview | Sentry project slug |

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
- **Do NOT enable `cacheComponents: true`** in `next.config.ts` — nonce-based CSP and PPR/Cache Components are fundamentally incompatible (static shell scripts have no access to the per-request nonce). See `next-cache-components` skill for details.
- **XSS en nonces (CVE-2026-44576)**: `next@16.2.6` incluye el fix. Cualquier versión anterior con CSP nonces + App Router es vulnerable.

> **Routing Middleware sigue corriendo en Edge runtime** (V8, no Node.js APIs, 25s response timeout). Esto es lo que necesitamos para `proxy.ts` — Edge Functions standalone están deprecadas (Abr 2026), pero Routing Middleware NO lo está. No migrar `proxy.ts` a Node.js runtime.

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

Configuración recomendada para CryptoDuels en `vercel.toml` (raiz del monorepo o `apps/web/`):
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

Para CryptoDuels (`apps/web` es Next.js 16.3.4 en monorepo Turborepo): **Elastic es recomendado** dado que `turbo run build --filter=web` resuelve dependencias de `packages/shared` y necesita memoria para el cache de Turborepo. Basic puede ser útil solo si se aísla el build de `apps/web` sin cache compartido.

> Source: [Vercel Changelog — Sep 3, 2026](https://vercel.com/changelog/basic-build-machines)

---

## Next.js 16 — `<Image>` Breaking Changes

**`priority` prop deprecated en Next.js 16** → usar `preload`:

```tsx
// ❌ Deprecated
<Image src="/hero.jpg" alt="Hero" priority />

// ✅ Next.js 16+
<Image src="/hero.jpg" alt="Hero" preload />
```

**`images.qualities` ahora requerido** en `next.config.ts`:

```ts
// next.config.ts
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

```bash
pnpm add @vercel/speed-insights
```

```tsx
// app/layout.tsx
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
| `vercel redirects list` / `vercel redirects add /old /new --status 301` | Gestionar redirects sin tocar `next.config.ts` |
| `vercel firewall` | Gestionar reglas de firewall, IP blocks, attack mode desde CLI |
| `vercel discover --format=json` / `vercel guide` | Para AI agents: Marketplace integrations e instrucciones |
| `vercel env update KEY` | Actualizar variable de entorno |

---

### No-Auth Fallback (Claude Code terminal)

```bash
bash ~/.opencode/skills/deploy-to-vercel/resources/deploy.sh apps/web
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

## Troubleshooting

### Build fails with "Cannot find module" or workspace resolution errors

Cause: Vercel ran `npm install` instead of `pnpm install`, or install ran inside `apps/web` instead of the monorepo root.

Fix: In Vercel Dashboard → Settings → Build & Deployment:
- Install Command: `pnpm install` (run from root, Vercel handles this automatically when Root Directory is `apps/web`)
- Ensure `pnpm-workspace.yaml` is in the monorepo root

### Env variables appear stale after redeploy

Cause: Turborepo served a cached build with old inlined `NEXT_PUBLIC_*` values.

Fix: Declare all `NEXT_PUBLIC_*` variables in `turbo.json` under `tasks.build.env`. Forzar rebuild sin cache: Dashboard → Deployments → menú `…` → **Redeploy** sin marcar "Use existing Build Cache".

### Network Egress Error (claude.ai sandbox)

```
Deployment failed due to network restrictions. To fix this:
1. Go to https://claude.ai/settings/capabilities
2. Add *.vercel.com to the allowed domains
3. Try deploying again
```

### CLI Auth Failure

Fall back to the no-auth deploy script (see above).

### CVE-2026-23870 (RSC DoS) — bloqueante producción ⚠️

**`next@16.3.3`** es la versión base requerida. Cubre los CVEs de May 2026 y Aug 2026. Verificar `apps/web/package.json` antes de cada deploy a producción.

Advisories cubiertos por `next@16.3.3`:

**May 2026:**
- **CVE-2026-23870** (RSC DoS, incompleto fix de 23869) — fix en 16.2.6. [Source](https://github.com/vercel/next.js/security/advisories)
- **CVE-2026-44576** (XSS en CSP nonces, App Router) — fix en 16.2.6. Crítico dado nuestro `proxy.ts`. [Source](https://github.com/vercel/next.js/security/advisories)
- **CVE-2026-44578** (WebSocket SSRF via upgrade requests) — afecta self-hosted Node.js. Vercel-hosted NO afectado.
- **CVE-2026-44579** (PPR/Cache Components DoS) — no aplica si `cacheComponents: false` (config obligatoria por nonces).

**Aug 2026 (Critical):**
- **GHSA-2xp9-vwfh-vxw4** — Unauthenticated Remote Code Execution en Image Optimization API con AVIF (libheif upstream). [Advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4) · [Upstream libheif](https://github.com/strukturag/libheif/security/advisories/GHSA-g89c-p67h-r497)
- **CVE-2026-75604** / [GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36) — RCE en Windows-hosted Next.js servers (Pages Router + App Router sin Cache Components).

> **Protección Vercel-hosted**: Las aplicaciones en Vercel están protegidas de ambos CVEs de Aug 2026 sin acción requerida — AVIF optimization deshabilitado en managed service (serven como-is), y el runtime de Vercel usa Linux (no Windows). Solo aplica a self-hosted.
> Source: [Vercel Changelog — Aug 25, 2026](https://vercel.com/changelog/nextjs-august-2026-security-release)

**Nota importante**: En `next@16.3.3`, las imágenes AVIF no se redimensionan ni optimizan — se sirven como-is hasta que libheif tenga una versión fija. Si el proyecto usa `images.qualities` + AVIF formats (sección Next.js 16), esto no afecta el deploy en Vercel pero sí aplica a self-hosted.

Cloudflare WAF tiene reglas para los CVEs previos. Vercel **no desplegó** nuevas reglas WAF para este batch — el upgrade del paquete es la única mitigación para self-hosted.

### Build/output stale tras cambio de env

Si Vercel sirve build stale aun declarando `NEXT_PUBLIC_*` en `turbo.json`: forzar rebuild sin cache desde Dashboard → Deployments → menú `…` del último deploy → **Redeploy** sin marcar "Use existing Build Cache".
