# deploy-to-vercel — material de referencia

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
