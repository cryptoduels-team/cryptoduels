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

### Build instala una versión de pnpm distinta a `packageManager`

Cause: el `installCommand` de `apps/web/vercel.json` crea un shim con un path de pnpm fijo (`.../pnpm/12.1.0/bin`), mientras `package.json` declara `packageManager: pnpm@12.5.1`. Vercel ejecuta el shim, no el dashboard.

Fix: es una divergencia de config versionada, no de UI. No la parchees desde el dashboard ni regenerando lockfiles (`hooks-guard`). Reportá la diferencia y que la decida un humano editando `apps/web/vercel.json` + `packageManager` en el mismo commit.

### Network Egress Error (claude.ai sandbox)

```
Deployment failed due to network restrictions. To fix this:
1. Go to https://claude.ai/settings/capabilities
2. Add *.vercel.com to the allowed domains
3. Try deploying again
```

### CLI Auth Failure

Fall back to the no-auth deploy script (see above).

### CVE-2026-23870 (RSC DoS) y batch nov-2026 — bloqueante producción ⚠️

**`next@16.4.5`** es el floor actual en `apps/web/package.json`. Cubre todas las advisories publicadas hasta 2026-11-03, incluidos los críticos de ago/oct 2026. `16.4.5` es la rama **Active LTS** según el blog oficial de seguridad de nov-2026 ([source](https://nextjs.org/blog/november-2026-security-release)). `16.4.6` es el último stable en npm; subir es cosmético-salvo-regresión, no un requisito de seguridad (16.5.0 solo existe como `rc.1` pre-release). Verificar `apps/web/package.json` antes de cada deploy a producción.

Advisories cubiertos por `next@16.4.5`:

**Nov 2026 (7 issues publicadas 2026-11-03, parcheadas en 16.4.5 — la más grave es `High`):**
- [GHSA-f3mh-rxg3-f5g2](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2) (CVE-2026-119346) — cookies expuestas vía header `x-middleware-set-cookie` en rutas Edge runtime. Relativo a nuestro stack: `proxy.ts` corre en Edge middleware; no usamos route handlers Edge (regla `anti-edge-runtime`), así que la superficie es mínima y el parche ya está en el pin.
- [GHSA-7qx7-33qx-rqx2](https://github.com/vercel/next.js/security/advisories/GHSA-7qx7-33qx-rqx2) — bypass del rechazo de SVG en Image Optimization.
- [GHSA-pc58-hwjq-p385](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385) — cross-client response injection en self-hosted (detrás de proxy HTTP/1.1 con pipelining).
- `GHSA-mfr8-8qww-v76h` (**High**) — cross-tenant cache disclosure combinando `unstable_cache` + `use cache`, solo con Cache Components; el resto del batch (`GHSA-rhh4-g77r-r9qj`, `GHSA-vvgp-ww4w-46vf`, `GHSA-vc7v-qv4w-wrv8`, `medium`) son leaks/poisoning en `use cache` y Cache Components. Ninguno aplica con `cacheComponents: false` (config obligatoria por nonces), pero entran igual por el paquete. [Security release nov-2026](https://nextjs.org/blog/november-2026-security-release)

**Oct 2026 (Critical):**
- [GHSA-673q-mjm6-r5xr](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr) — RCE no autenticado en `use cache` con typed args (parcheado 16.4.1).
- [GHSA-2464-fhr4-w9xw](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw) — RCE no autenticado en Image Optimization con SVG (parcheado 15.5.28 / línea 16).
- [GHSA-vcvr-r3jv-pc5j](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j) — RCE en `next/og` `ImageResponse` (parcheado 16.3.6).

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

**Nota importante**: en las líneas 15.5.x/16.0–16.3.5 las imágenes AVIF no se redimensionan ni optimizan (se sirven como-is) hasta que libheif tuviera versión fija; `16.4.5` ya incluye el fix del batch nov-2026 y no necesita workaround en Vercel (AVIF optimization del managed service sirve como-is igualmente).

Cloudflare WAF tiene reglas para los CVEs previos. Vercel **no desplegó** nuevas reglas WAF para este batch — el upgrade del paquete es la única mitigación para self-hosted.

### Build/output stale tras cambio de env

Si Vercel sirve build stale aun declarando `NEXT_PUBLIC_*` en `turbo.json`: forzar rebuild sin cache desde Dashboard → Deployments → menú `…` del último deploy → **Redeploy** sin marcar "Use existing Build Cache".
