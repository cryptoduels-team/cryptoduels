---
name: deploy-to-vercel
description: Deploy applications and websites to Vercel. Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment".
metadata:
  author: vercel (adapted for CryptoDuels)
  version: "4.3.0"
scope: root
auto_invoke:
  - "Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\""
---

# Deploy to Vercel — CryptoDuels

Deploy the CryptoDuels frontend (`apps/web/`) to Vercel from a Turborepo monorepo. **Always deploy as preview** unless the user explicitly asks for production.

---

## CryptoDuels Monorepo Configuration

> Verificado: 2026-05-29. Deltas 29-may vs 22-may: (a) `vercel.ts` — config programática TypeScript con `@vercel/config`, alternativa a `vercel.json`; (b) CLI native binary `@vercel/vc-native` (may-2026) — sin dependencia Node.js, code-signed; (c) `experimental.nodeMiddleware` documentado como opción futura para middleware Node.js adicional; (d) `now.json` removido el 31-mar-2026; (e) sección OG Image movida a `references/og-image.md`.
> Deltas 22-may vs 15-may (vigentes): `proxy.ts` solo Node.js; `after()` de `next/server`; variables sensibles por defecto CLI; Trusted Sources OIDC GA → `references/trusted-sources.md`; Skew Protection max age = lifetime; Remote Cache gratuito.
> Q2 2026: Bytecode caching Node.js 20+ (solo producción). Scale to One en Pro (warm instance hasta 14 días). Active CPU billing — solo se paga CPU activa, no I/O idle.
> Q1 2026 (vigente): Retención smart para previews con PR abierto; Native Deployment Checks; AI agent CLI (`discover`/`guide`); OAuth 2.0 Device Flow (legacy `--github`/`--gitlab`/`--bitbucket` removidos 26-Feb-2026).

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

**Remote Cache gratis**: Vercel Remote Cache es gratuito para todos los planes (Hobby, Pro, Enterprise) sujeto a fair use. Se activa automáticamente en monorepos con Turborepo en Vercel — no requiere configuración adicional.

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

### Variables sensibles (obligatorio desde abril 2026)

`vercel env add` marca como **sensitive por defecto** en prod/preview desde el CLI. Las variables sensibles se encriptan sin posibilidad de lectura posterior — solo se descifran durante el build. Usar siempre para tokens, claves privadas, DSNs y signing keys.

```bash
vercel env add SENTRY_AUTH_TOKEN   # sensitive por defecto en prod/preview
vercel env add NEXT_PUBLIC_WS_URL  # no sensible — OK leer en dashboard
```

> **Incidente de seguridad Vercel (abril 2026)**: variables no-sensibles de un subconjunto de clientes fueron comprometidas vía un tercero con OAuth sobre Google Workspace. Si alguna variable crítica no estaba marcada como sensible en esa fecha, rotarla. Revisar el activity log del proyecto. Fuente: [vercel.com/kb/bulletin/vercel-april-2026-security-incident](https://vercel.com/kb/bulletin/vercel-april-2026-security-incident)

---

## CSP / Nonce Note

Our `proxy.ts` middleware generates a per-request nonce injected into CSP headers. This means:

- **All pages are dynamically rendered** — no static HTML shell at CDN edge.
- `unsafe-eval` is allowed in dev/preview (for Turbopack HMR); **blocked in production**.
- **Do NOT enable `cacheComponents: true`** in `next.config.ts` — nonce-based CSP and PPR/Cache Components are fundamentally incompatible (static shell scripts have no access to the per-request nonce). See `next-cache-components` skill for details.
- **XSS en nonces (CVE-2026-44576)**: `next@16.2.6` incluye el fix. Cualquier versión anterior con CSP nonces + App Router es vulnerable.

> **`proxy.ts` corre en Node.js únicamente** — el Edge runtime NO está soportado en `proxy.ts` (Next.js 16). No es configurable. `apps/web/proxy.ts` ya está en Node.js (confirmado en código). Si en algún momento se necesita Edge, usar `middleware.ts` (deprecated) — pero NO es nuestro caso.
>
> **`experimental.nodeMiddleware`** (Next.js 16): si en el futuro se necesita middleware Node.js adicional (distinto de `proxy.ts`), añadir `experimental: { nodeMiddleware: true }` en `next.config.ts` y exportar `export const config = { runtime: 'nodejs' }` en el archivo de middleware. Conlleva coste de Vercel Functions + Fluid Compute. No requerido para la configuración actual.

---

## Runtime: Node.js (Edge Functions deprecated 2026)

**Vercel deprecó Edge Functions standalone** (Abr 2026) — Node.js es el runtime recomendado para Vercel Functions. Para CryptoDuels:

- **`proxy.ts`**: corre en Node.js únicamente (Next.js 16 — no configurable, no hay opción de Edge).
- **Route Handlers (`app/api/*/route.ts`)**: Node.js por defecto. No añadir `export const runtime = 'edge'`. Excepción válida: `/api/og` para `@vercel/og` (stateless, Edge-optimized).
- **Si encontráis `export const runtime = 'edge'` en route handlers**: eliminarlo.

Ventajas Node.js runtime: ecosistema npm completo (viem, ws), Fluid Compute, Active CPU pricing (solo se paga CPU activa — crítico para endpoints que esperan I/O, como validaciones on-chain).

### Fluid Compute — Advertencias CryptoDuels

Fluid Compute (GA, habilitado por defecto en proyectos nuevos) permite que múltiples requests compartan una misma instancia de función warm, eliminando cold starts para el 99% de requests en producción.

**⚠️ Shared module state**: múltiples requests concurrentes comparten el scope de módulo Node.js. Cualquier variable mutable declarada fuera de un request handler puede ser leída/escrita por requests concurrentes. Antes de añadir lógica con estado a un Route Handler, auditar que no haya variables de módulo mutables (contadores, caches en memoria, etc.).

**`after()` para tareas post-respuesta** (Next.js 16, `next/server`): ejecuta trabajo después de enviar la respuesta sin bloquear el render. Usar en lugar de `waitUntil` de `@vercel/functions`:

```ts
import { after } from 'next/server';

export async function POST(req: Request) {
  const result = await processRequest(req);
  after(async () => {
    await logDuelResult(result); // se ejecuta tras enviar la respuesta
  });
  return Response.json(result);
}
```

Habilitarlo: Dashboard → Project → Functions tab → activar Fluid Compute. No requiere cambios de código.

Extras en Pro: **Scale to One** (instancia warm hasta 14 días desde el último request), **Bytecode Caching** (Node 20+, solo producción — reduce cold starts en funciones poco frecuentes).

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

Ver detalle completo en `references/og-image.md`.

- Usar `ImageResponse` de `next/og` (incluido en App Router — no instalar aparte).
- `export const runtime = 'edge'` en `/api/og/route.tsx` — única excepción válida a la regla Node.js.
- Bundle limit: **500KB**. Vercel cachea en CDN automáticamente.
- Cross-ref: skill `seo`.

---

## Speed Insights (CWV)

Monitorización de Core Web Vitals en campo (usuarios reales, no synthetic):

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

## Skew Protection (Pro/Enterprise)

Evita que cliente y servidor corran versiones distintas del bundle tras un redeploy. Proyectos creados después del 19-nov-2024 con Next.js lo tienen activo por defecto. Para proyectos anteriores: Dashboard → Project → Settings → Deployment Protection → Skew Protection.

- Requiere plan Pro o Enterprise.
- **Max age = lifetime del deployment** (desde nov-2025): sin límite de 12h/7d anterior — los requests de sesiones activas se enrutan a la versión correcta durante toda la vida del deployment.
- **Prebuilt deployments** (ene-2026): compatible con `vercel deploy --prebuilt`. Definir `deploymentId` en `next.config.ts` para controlar el ciclo de vida.
- Cross-origin requests ignoran el header de deployment ID (no se pina la versión para terceros).

---

## Retention Policy (Abr 2026)

- **Hobby plan**: cap máximo 30 días desde 29-Abr-2026. Deployments fuera de la ventana se borran automáticamente.
- **Excepciones (todos los planes)**: las 10 producciones más recientes + cualquier deployment aliased se preservan SIEMPRE.
- **Smart retention para previews (17-Abr-2026, todos los planes)**: previews con PR abierto/no-merged ya NO se borran al expirar. Podés usar ventanas cortas sin perder previews activos.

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

If already linked (`.vercel/project.json` or `.vercel/repo.json` exists), the `orgId` in those files determines the team — confirm it with the user before proceeding if uncertain.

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

> **CLI native binary (may-2026)**: alternativa experimental sin dependencia de Node.js — arranque más rápido, binario firmado con certificado de código, credenciales en macOS Keychain:
> ```bash
> pnpm i -g @vercel/vc-native -f
> ```
> El flag `-f` es obligatorio porque instala los mismos nombres globales `vercel` / `vc`. Disponible para macOS, Linux y Windows en x64 y arm64.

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
| `vercel env add KEY --sensitive` | Añadir variable encriptada no legible tras creación |

> Para bypassar Deployment Protection en CI sin secrets de larga duración → ver `references/trusted-sources.md` (OIDC Trusted Sources, may-2026).

---

### No-Auth Fallback (Claude Code terminal)

```bash
bash ~/.claude/skills/deploy-to-vercel/resources/deploy.sh apps/web
```

**Tell the user:** "Your deployment is ready at [previewUrl]. Claim it at [claimUrl] to manage your deployment."

---

## `vercel.ts` — Configuración programática (2026)

`vercel.ts` es la alternativa TypeScript a `vercel.json`: ejecuta en build time, permite lógica dinámica y tiene tipado completo vía `@vercel/config`. Ambos formatos son mutuamente excluyentes — usar uno u otro.

```bash
pnpm add -D @vercel/config
```

```ts
// vercel.ts (en raíz del monorepo)
import type { VercelConfig } from '@vercel/config/v1';

export const config: VercelConfig = {
  fluid: true, // Fluid Compute per-deployment (alternativa al toggle de Dashboard)
  functions: {
    'apps/web/app/api/**': { maxDuration: 15 },
  },
};
```

Ventaja vs `vercel.json`: podés leer `process.env` para cambiar config según entorno, compartir helpers entre proyectos del monorepo, y tener autocompletado del IDE.

> **Nota CryptoDuels**: `now.json` fue removido el 31-mar-2026. Si existe un `now.json` en el repo, renombrarlo a `vercel.json` — sin cambios de contenido. `vercel.ts` es la vía recomendada para configuración no trivial.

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

**16.2.4 NO es suficiente.** CVE-2026-23870 confirma que el fix de CVE-2026-23869 (incluido en 16.2.4) fue incompleto. La versión parcheada correcta es **`next@16.2.6`** (la del proyecto actualmente). Verificar `apps/web/package.json` antes de cada deploy a producción.

Advisories adicionales del security release de mayo 2026 relevantes para CryptoDuels:
- **CVE-2026-44576** (XSS en CSP nonces, App Router) — fix en 16.2.6. Crítico dado nuestro `proxy.ts`.
- **CVE-2026-44578** (WebSocket SSRF via upgrade requests) — afecta self-hosted Node.js. Vercel-hosted NO afectado, pero validar si el worker de Railway expone endpoints de upgrade.
- **CVE-2026-44579** (PPR/Cache Components DoS) — no aplica si `cacheComponents: false` (que es nuestra config obligatoria por nonces).

Cloudflare WAF tiene reglas para los CVEs previos. Vercel **no desplegó** nuevas reglas WAF para este batch — el upgrade del paquete es la única mitigación.

### Build/output stale tras cambio de env

Si Vercel sirve build stale aun declarando `NEXT_PUBLIC_*` en `turbo.json`: forzar rebuild sin cache desde Dashboard → Deployments → menú `…` del último deploy → **Redeploy** sin marcar "Use existing Build Cache".
