---
name: deploy-to-vercel
description: Deploy applications and websites to Vercel. Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment".
metadata:
  author: vercel (adapted for CryptoDuels)
  version: "4.1.0"
scope: root
auto_invoke:
  - "Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\""
---

# Deploy to Vercel — CryptoDuels

Deploy the CryptoDuels frontend (`apps/web/`) to Vercel from a Turborepo monorepo. **Always deploy as preview** unless the user explicitly asks for production.

---

## CryptoDuels Monorepo Configuration

> Verificado: 2026-05-01. Deltas Abr 2026: (a) Retention smart — preview deployments con PR abierto/no-merged ya NO se borran al expirar la ventana (todos los planes); (b) Hobby retention cap 30 días desde 29-Abr (no aplica Pro); (c) Native Deployment Checks (lint/typecheck en paralelo al build, marcables como `required`); (d) `vercel rolling-release` y `vercel redirects` CLI; (e) `vercel httpstat` para timing; (f) Edge Functions standalone DEPRECATED — migrar a Node.js runtime; Routing Middleware sigue Edge OK. Seguridad activa: CVE-2026-23869 (RSC DoS, afecta Next 13/14/15/16) y CVE-2026-29057 (http-proxy request smuggling) — upgrade Next.js obligatorio.
> Q1 2026 (vigente): AI agent CLI (`discover`/`guide`, `--format=json`), OAuth 2.0 Device Flow login (legacy `--github`/`--gitlab`/`--bitbucket`/`--oob` removidos 26-Feb-2026; `team`/SAML hasta 1-Jun-2026). Alerta histórica: axios supply chain (Mar 31) — `axios@1.14.1`/`0.30.4` afectados.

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
> **Alternativa simplificada (Vercel 2026)**: Cuando `Root Directory = apps/web`, `turbo` está disponible globalmente en el build container y el filter se infiere automáticamente desde la root config. Build Command alternativo: `turbo build` (sin `cd ../..`, sin `--filter=web`, sin `npx`). Útil si querés evitar `npx` y dejar que Vercel resuelva el workspace. Tradeoff: menos explícito, depende de que Vercel detecte el monorepo correctamente. **Mantenemos `cd ../.. && npx turbo run build --filter=web` por explicitud y reproducibilidad local.**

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
        "NEXT_PUBLIC_VAULT_ADDRESS"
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
| `NEXT_PUBLIC_WS_URL` | Production, Preview | Worker WebSocket URL (`wss://ws.cryptoduels.gg` in prod) |
| `NEXT_PUBLIC_CHAIN_ID` | Production, Preview | `2020` (mainnet) or `202601` (Saigon testnet) |
| `NEXT_PUBLIC_USDC_ADDRESS` | Production, Preview | USDC contract address per network |
| `NEXT_PUBLIC_VAULT_ADDRESS` | Production, Preview | Vault contract address per network |
| `SENTRY_DSN` | Production, Preview | Sentry error tracking DSN |
| `SENTRY_AUTH_TOKEN` | Production, Preview | Sentry source maps upload token |
| `SENTRY_ORG` | Production, Preview | Sentry organization slug |
| `SENTRY_PROJECT` | Production, Preview | Sentry project slug |

**Tip:** Use different values for Preview vs Production — e.g., point Preview at the Saigon testnet worker, Production at mainnet.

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

> **Routing Middleware sigue corriendo en Edge runtime** (V8, no Node.js APIs, 25s response timeout). Esto es lo que necesitamos para `proxy.ts` — Edge Functions standalone están deprecadas (Abr 2026), pero Routing Middleware NO lo está. No migrar `proxy.ts` a Node.js runtime.

---

## Runtime: Node.js por defecto (Edge deprecation 2026)

**Vercel deprecó Edge Functions standalone** (Abr 2026) — recomienda Node.js runtime para Vercel Functions, con Fluid compute y Active CPU pricing. Para CryptoDuels:

- **Routing Middleware (`proxy.ts`)**: SIGUE en Edge runtime (no migrar — es un caso soportado).
- **Vercel Functions / Route Handlers (`app/api/*/route.ts`)**: usar Node.js runtime (default — no `export const runtime = 'edge'`).
- **Si encontrás `export const runtime = 'edge'` en route handlers**: removerlo (deja default Node.js). Excepción: handlers que necesitan correr en geo-edge específico Y son stateless.

Ventajas Node.js runtime: full npm ecosystem (incluyendo viem 2.47.5, ws), Fluid compute (cold-start mitigation), Active CPU pricing (sólo pagás CPU activa, no idle), full Node APIs.

---

## Native Deployment Checks (Abr 2026)

Vercel ahora corre `lint` y `typecheck` (cualquier script en `package.json`) **en paralelo al build** en cada deployment. Configurable en Dashboard → Settings → Deployment Checks.

Recomendación CryptoDuels:
- **Activar** check `lint` (Biome) y `typecheck` (`tsc --noEmit`) marcados como `required` en Production.
- En Preview: `required: false` para no bloquear iteración rápida.
- **Vercel Agent** investiga fallos automáticamente y propone fix en el PR — útil pero validar manualmente.

```jsonc
// apps/web/package.json — los scripts deben existir para que Vercel los ejecute
{
  "scripts": {
    "lint": "biome check .",
    "typecheck": "tsc --noEmit"
  }
}
```

Si CI ya corre estos checks en GitHub Actions → mantener ambos (defense-in-depth) o desactivar en Vercel para evitar duplicación. Recordatorio: **el workflow type-check de GH Actions está pospuesto** (free-tier minutes, ver commit `797daaf`) — Native Deployment Checks lo reemplaza temporalmente sin gastar minutos del free tier.

---

## Retention Policy (Abr 2026)

Cambios relevantes:
- **Hobby plan**: cap máximo 30 días desde 29-Abr-2026. Deployments fuera de la ventana se borran automáticamente.
- **Excepciones (todos los planes)**: las 10 producciones más recientes + cualquier deployment aliased se preservan SIEMPRE.
- **Smart retention para previews (17-Abr-2026, todos los planes)**: previews con PR abierto/no-merged ya NO se borran al expirar. Podés usar ventanas cortas sin perder previews activos.

Implicación CryptoDuels: si estamos en Hobby, no contamos con previews mayores a 30 días para debugging histórico — usar git tags + redeploy manual si necesitamos un build viejo. Pro plan: configurar retention según necesidad de auditoría.

---

## Step 1: Gather Project State

```bash
# 1. Check for a git remote
git remote get-url origin 2>/dev/null

# 2. Check if locally linked to a Vercel project
cat .vercel/project.json 2>/dev/null || cat .vercel/repo.json 2>/dev/null

# 3. Check if the Vercel CLI is installed and authenticated
vercel whoami 2>/dev/null

# 4. List available teams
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

2. Link with repo-based linking (preferred — matches by git remote URL):
   ```bash
   vercel link --repo --scope <team-slug>
   ```
   If no git remote:
   ```bash
   vercel link --scope <team-slug>
   ```

3. Verify Vercel project settings (Root Directory = `apps/web`, build command as above).

4. Deploy using the best available method (git push if remote exists, else `vercel deploy`).

---

### Not linked + CLI not authenticated → Install, auth, link, deploy

```bash
# Install CLI (pnpm, as per project convention)
pnpm add -g vercel

# Authenticate (OAuth 2.0 Device Flow desde Feb 2026)
vercel login
```

> **Login flow change (Feb-2026)**: `vercel login your@email.com` (email-based) y los flags `--github`/`--gitlab`/`--bitbucket`/`--oob` están **deprecados/removidos**. El flujo actual es OAuth 2.0 Device Flow — `vercel login` abre una URL para autorizar el dispositivo. SAML team login (`--team`) sigue soportado hasta 1-Jun-2026.

Then link and deploy as above.

---

### Comandos útiles 2026 (post-Abr)

| Comando | Uso |
|---------|-----|
| `vercel httpstat <path>` | Visualizar timing HTTP del deployment con bypass de protection automático |
| `vercel rolling-release configure/start/approve/complete` | Gestionar rolling releases para gradual rollout (ver `deployment-strategies` skill) |
| `vercel redirects list` / `vercel redirects add /old /new --status 301` | Gestionar redirects a nivel proyecto sin tocar `next.config.ts` |
| `vercel discover --format=json` / `vercel guide` | (Para AI agents) descubrir Marketplace integrations e instrucciones de setup en JSON/markdown |
| `vercel env update KEY` | Mismas guards de Development que `vercel env add` |

---

### No-Auth Fallback (Claude Code terminal)

```bash
bash ~/.claude/skills/deploy-to-vercel/resources/deploy.sh apps/web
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

Fix: Declare all `NEXT_PUBLIC_*` variables in `turbo.json` under `tasks.build.env`. After adding new variables, always trigger a fresh deploy (not from cache).

### Network Egress Error (claude.ai sandbox)

```
Deployment failed due to network restrictions. To fix this:
1. Go to https://claude.ai/settings/capabilities
2. Add *.vercel.com to the allowed domains
3. Try deploying again
```

### CLI Auth Failure

Fall back to the no-auth deploy script (see above).

### CVE-2026-23869 (RSC DoS) — bloqueante producción

Vulnerabilidad high-severity en React Server Components que provoca DoS. Afecta Next.js 13.x/14.x/15.x/16.x. **Antes de deploy a producción**: confirmar que `apps/web/package.json` tiene una versión patched de Next.js (16.2.4 actual del proyecto incluye el fix). Si CI muestra warning de Vercel sobre RSC DoS → upgrade ya. Vercel aplicó mitigaciones a nivel plataforma pero el upgrade del paquete sigue siendo obligatorio.

### CVE-2026-29057 (http-proxy request smuggling)

Backport fix incluido en parches recientes de Next.js. Si el deploy depende de proxying de requests (rewrite/redirect via `next.config.ts` con destino externo), validar que estás en la última patch.

### Build/output stale tras cambio de env

Aún después de declarar `NEXT_PUBLIC_*` en `turbo.json`, si Vercel sirve build stale: forzar rebuild sin cache desde Dashboard → Deployments → menú `…` del último deploy → **Redeploy** sin marcar "Use existing Build Cache".
