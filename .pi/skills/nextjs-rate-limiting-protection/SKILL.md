---
name: nextjs-rate-limiting-protection
description: Advanced Next.js 16+ API rate limiting with sliding window algorithms, token bucket patterns, GCRA leaky bucket, per-user/IP throttling, and DDoS mitigation. Use when implementing subscription-based rate limiting, protecting serverless APIs, or preventing abuse with tiered limits and proxy.ts integration.
version: "2.8"
verificado: 2026-11-18
next_version: "16.4.6"
upstash_ratelimit_version: "2.2.1"
trigger: "cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js"
scope: frontend
auto_invoke:
  - "implementar rate limiting API"
  - "proteger contra DDoS/abuso"
  - "configurar throttling por usuario/IP"
  - "integrar proxy.ts con rate limiting"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
refs_version_history: true
---

# Next.js Rate Limiting & API Protection

Advanced rate limiting patterns for Next.js 16+ serverless APIs with sliding window algorithms, token bucket patterns, and per-user throttling.

## Cambio Clave: Next.js 16 — `middleware.ts` → `proxy.ts`

A partir de Next.js 16, `middleware.ts` fue **renombrado a `proxy.ts`** y la función exportada pasa de `middleware()` a `proxy()`. Este cambio tiene implicaciones arquitecturales importantes:

| Aspecto | `middleware.ts` (Next.js ≤15) | `proxy.ts` (Next.js 16+) |
|---------|-------------------------------|--------------------------|
| Estado | Deprecado (muestra warning) | Actual |
| Runtime | Edge Runtime | **Node.js Runtime** (no configurable) |
| Node.js APIs | No disponibles | Disponibles |
| Response bodies | `NextResponse.json(...)` OK | **Permitido**: `return Response.json(...)` desde `proxy()` ([Producing a response](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#producing-a-response)). En CryptoDuels, por convención, `proxy.ts` solo estampa headers |
| Runtime config | `runtime` configurable | **No configurable** — `export const runtime` en `proxy.ts` lanza error |
| Flag avanzado | `skipMiddlewareUrlNormalize` | `skipProxyUrlNormalize` |
| Export | `middleware()` | `proxy()` — **default o named export** |
| Matcher config | Igual | Igual |
| Rate limit 429 | Desde middleware | **Desde Route Handler** (recomendado) |

> **Runtime fijo (fuente)**: "Proxy defaults to using the Node.js runtime. The runtime config option is not available in Proxy files. Setting the runtime config option in Proxy will throw an error." — [Proxy file convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#runtime). No lo declares en el archivo: `proxy.ts` ya corre en Node.js.
>
> **Export (fuente)**: "The file must export a single function, either as a default export or named `proxy`." — [Exports](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#exports). `apps/web/proxy.ts` usa `export default async function proxy(request: NextRequest)`; el codemod deja el named export. Ambos son válidos.

### Limitacion Critica: `proxy.ts` debe quedarse fino

La [doc oficial](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) dice que `proxy.ts` puede "rewrite, redirect, modify request or response headers, **or respond directly**", y que "You can respond from Proxy directly by returning a `Response` or `NextResponse` instance" ([Producing a response](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#producing-a-response)). **Si se puede devolver un body desde `proxy.ts`.** La razón para no hacerlo en CryptoDuels no es técnica del framework, es: el 429 con su lógica vive donde ya vive la lógica del endpoint (Route Handler), y así el limitador no depende de una capa bypasseable.

Razones para no responder bodies desde `proxy.ts`:

1. **Single proxy file**: solo se admite un `proxy.ts` por proyecto. Mezclar auth + i18n + rate limiting + 429 inflama el archivo.
2. **Acoplamiento al adaptador de hosting**: la lógica en Route Handler no depende de cómo se empaqueta `proxy.ts` (OpenNext ya lo soporta desde 1.20.15, pero el bundle de `proxy.ts` tiene su propia vida: ver [#1489](https://github.com/opennextjs/opennextjs-cloudflare/pull/1489)).
3. **CVE-2025-29927**: la lógica sensible no debe vivir solo en proxy. Route Handler = defense-in-depth.
4. **Body-stream DoS (CVE Oct 2025)**: el rate limit middleware se ejecuta **despues** de `cloneBodyStream`, asi que no protege contra streams infinitos. Mitigacion real = reverse proxy (`client_max_body_size` en nginx) o Vercel/Cloudflare delante.

**Patrón primario (post-CVE-2025-29927)**: rate limiting implementado directamente en el **Route Handler o DAL**, sin depender de `proxy.ts`. `proxy.ts` puede añadir una capa de pre-chequeo opcional, pero NUNCA como única línea de defensa.

> **Nota arquitectural**: el patrón `proxy.ts` → header → Route Handler sigue siendo técnicamente válido como capa adicional de defensa, pero desde CVE-2025-29927 y el May 2026 security release de Next.js (12 CVEs incluyendo proxy/middleware bypass) el patrón primario es: **rate limit dentro del Route Handler o DAL, sin depender de proxy.ts**.

**Migración**: codemod oficial (la doc usa el tag `canary`): `pnpm dlx @next/codemod@canary middleware-to-proxy .` — en este repo **nunca `npx`** (convención del repo: solo pnpm; la aplica `git-conventions-guard`). Renombra archivo y función, y con ello migra `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`.

```ts
// next.config.mjs — el flag avanzado también cambió de nombre
- skipMiddlewareUrlNormalize: true
+ skipProxyUrlNormalize: true
```

> **OpenNext**: **ya soporta `proxy.ts`**. Soporte de Node.js middleware en `@opennextjs/cloudflare` desde **1.20.15** (2026-10-30, [#1430](https://github.com/opennextjs/opennextjs-cloudflare/pull/1430)); el fix de bundle de `proxy.ts` ([#1489](https://github.com/opennextjs/opennextjs-cloudflare/pull/1489)) se mergeó el 2026-11-13 y entra en la siguiente release ([releases](https://github.com/opennextjs/opennextjs-cloudflare/releases/tag/%40opennextjs/cloudflare%401.20.17)). La nota anterior ("mantén `middleware.ts`") está obsoleta.

> **Contexto CVE-2025-29927**: En marzo 2025, un bug critico permitia bypasear middleware via el header `x-middleware-subrequest`. La respuesta del equipo Next.js fue redisenar el layer y mover lógica sensible de auth/rate-limiting hacia Route Handlers — esta es la razon de fondo del rename. **Nunca depender exclusivamente de `proxy.ts` para seguridad critica.**

> **Nota**: Al correr en Node.js runtime, las soluciones in-memory funcionan mejor que en Edge (sin las limitaciones de cold starts del Edge runtime). Sin embargo, para producción distribuida sigue haciendo falta un store compartido — en este repo, el GCRA sobre Redis del worker (ver "Arquitectura real de rate limiting").

## When to Apply

- Implementing subscription-tiered rate limits per user
- Protecting serverless API routes from abuse and DDoS
- Adding per-IP throttling with burst tolerance
- Protecting Server Actions (son endpoints HTTP públicos bajo la abstracción)
- Migrating from simple counters to sliding window algorithms

## Critical Rules

> **Regla post-CVE-2025-29927**: Rate limiting DEBE vivir en el Route Handler, Server Action, o DAL. `proxy.ts` no es una frontera de seguridad y puede ser bypaseado (demo'd en producción con `x-middleware-subrequest`). Next.js May 2026 security release (12 CVEs incluyendo proxy bypass) confirma esta arquitectura. Nunca depender exclusivamente de `proxy.ts` para rate limiting.

**Patrón primario — Rate Limiting en Route Handler (sin proxy.ts)**:

```typescript
// apps/web/app/api/auth/siwe/challenge/route.ts
// Rate limiting completo en Route Handler — NO depende de proxy.ts
import { siweChallengeLimiter } from '@/lib/rate-limits'
import { headers } from 'next/headers'

export async function POST(request: Request) {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0] ?? '127.0.0.1'
  const { success, reset, limit } = await siweChallengeLimiter.limit(ip)

  if (!success) {
    return Response.json(
      { error: 'Demasiadas peticiones. Espera unos segundos.' },
      {
        status: 429,
        headers: {
          'Retry-After': Math.ceil((reset - Date.now()) / 1000).toString(),
          'X-RateLimit-Limit': limit.toString(),
          'X-RateLimit-Remaining': '0',
        },
      },
    )
  }
  // ... lógica del endpoint
}
```

**Patrón opcional — proxy.ts como capa adicional** (NO como sustituto del Route Handler):

`proxy.ts` puede pasar señales via header al Route Handler como defensa-en-profundidad extra, pero el Route Handler debe siempre tener su propio chequeo independiente.

```typescript
// proxy.ts (Next.js 16+) — SOLO marca via header, no responde
import { NextRequest, NextResponse } from 'next/server'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { ipAddress } from '@vercel/functions'

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, '60 s'),
  prefix: 'cryptoduels',
})

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api')) {
    const ip = ipAddress(request) ?? '127.0.0.1'
    const { success, limit, remaining, reset } = await ratelimit.limit(ip)

    if (!success) {
      // En CryptoDuels: pasar la señal por header, no devolver el 429 aquí.
      // (El framework sí permite devolver un body desde proxy(); es una decisión de diseño.)
      return NextResponse.next({
        headers: {
          'x-rate-limited': 'true',
          'x-ratelimit-limit': limit.toString(),
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': reset.toString(),
        }
      })
    }
  }
  return NextResponse.next()
}

export const config = { matcher: '/api/:path*' }
```

```typescript
// lib/check-rate-limited.ts — helper para Route Handlers
export function getRateLimitHeaders(request: Request) {
  const limited = request.headers.get('x-rate-limited') === 'true'
  if (!limited) return null
  return {
    limit: request.headers.get('x-ratelimit-limit') ?? '100',
    reset: request.headers.get('x-ratelimit-reset') ?? '0',
  }
}

// app/api/duels/route.ts — responder 429 desde el Route Handler
export async function POST(request: Request) {
  const rl = getRateLimitHeaders(request)
  if (rl) {
    return Response.json(
      { error: 'Rate limit exceeded' },
      {
        status: 429,
        headers: {
          'Retry-After': Math.ceil((Number(rl.reset) - Date.now()) / 1000).toString(),
          'X-RateLimit-Limit': rl.limit,
          'X-RateLimit-Remaining': '0',
        }
      }
    )
  }
  // ... logica del endpoint
}
```

### Eleccion de algoritmo

| Algoritmo | Cuando | API Upstash |
|-----------|--------|-------------|
| **Sliding window** | Default. Sin "burst at boundary". Para SIWE, deposit, withdraw | `Ratelimit.slidingWindow(N, '60 s')` |
| **Token bucket** | Tolera spikes legitimos hasta `capacity`. Para matchmaking enqueue (reconnects) | `Ratelimit.tokenBucket(refill, '60 s', capacity)` |
| **Fixed window** | Solo si necesitas el menor coste; permite burst en el limite | `Ratelimit.fixedWindow(N, '60 s')` |

> Para una implementacion in-memory educativa (no apta para produccion distribuida), ver el repo `upstash/ratelimit-js`. **En CryptoDuels los limiters distribuidos pasan por el gateway del worker** (ver "Arquitectura real de rate limiting"), no por un limiter in-memory nuevo. `apps/web/src/shared/lib/rate-limit.ts` ya trae el in-memory como fallback deliberado: reusarlo, no escribir otro.

## Upstash Ratelimit Version History

> Latest: **v2.2.1** (2026-11-12). Fuente: [releases](https://github.com/upstash/ratelimit-js/releases/tag/v2.2.1).
> **Estado en CryptoDuels**: `@upstash/ratelimit` **no es dependencia de `apps/web`**. El camino real es el gateway del worker (ver "Arquitectura real" abajo). Esta tabla queda como referencia para el día que se adopte, y para no instalar una versión con un bug de token bucket ya arreglado.

Cada version de `@upstash/ratelimit` tiene cambios que impactan la configuracion en CryptoDuels.

| Version | Fecha | Cambios | Impacto en CryptoDuels |
|---------|-------|---------|----------------------|
| **v2.2.1** | 2026-11-12 | Bundlea el source de `Ratelimit` y sus docs en el paquete ([#160](https://github.com/upstash/ratelimit-js/pull/160)) | Sin cambio de API. Es la versión a pinnear si se adopta |
| **v2.2.0** | 2026-09-23 | **Rechaza peticiones de token bucket que exceden los tokens restantes**; parser de duración acepta decimales y unidad `week`; fixes en `cachedFixedWindow` y `blockUntilReady` ([release](https://github.com/upstash/ratelimit-js/releases/tag/v2.2.0)) | ⚠️ Cambio de comportamiento: un token bucket configurado a ojo admite **menos** ráfagas que en 2.1.x. Re-medir el limiter de matchmaking con esta versión |
| **v2.1.0** | 2026-09-14 | Telemetría del SDK; ejecuta los Lua scripts con `allow-key-locking` ([release](https://github.com/upstash/ratelimit-js/releases/tag/v2.1.0)) | Neutro para el caller. La telemetría es del SDK |
| **v2.0.8** | 2026-01-12 | **Dynamic rate limits** (`dynamicLimits`), fix de CVE de React Server Components ([release](https://github.com/upstash/ratelimit-js/releases/tag/v2.0.8)) | API verificada en código: `dynamicLimits: true` + `setDynamicLimit({ limit })` / `{ limit: false }` ([src/ratelimit.ts](https://github.com/upstash/ratelimit-js/blob/main/src/ratelimit.ts)) |
| **v2.0.7** | 2025-11-03 | Negative rate values permitidos (útil para test) | ⚠️ No usar en produccion; solo en tests |
| **v2.0.3** | 2025-10 | Hardcode script hash, `cacheScripts` deprecated | ✅ Migrar: si existia `cacheScripts: []`, remover y confiar en los hash hardcodeados |
| **v2.0.2** | 2025-09 | Exponer `duration` en resultado de `limit()`, analytics preview | ✅ Usar `result.duration` cuando necesites window duration en logs/metrics |
| **v2.0.0** | 2025-06 | Breaking: API de construeccion, `Ratelimit` class nueva | ✅ Migrar de `new RateLimit(...)` → `new Ratelimit({...})` |

### Breaking Changes: Next.js v16.2.11 Security Fixes (2026-07-24)

Tres CVEs nuevos en v16.2.11 son directamente relevantes para rate limiting y `proxy.ts`:

| CVE | ID | Severidad | Impacto |
|-----|----|-----------|---------|
| [Middleware/Proxy bypass en Turbopack con locale único](https://github.com/vercel/next.js/security/advisories/GHSA-6gpp-xcg3-4w24) | GHSA-6gpp-xcg3-4w24 | **High** | Si se configura un unico locale, el proxy/middleware puede ser bypaseado en Turbopack. Mitigacion: asegurar que el matcher en `proxy.ts` no dependa de I18n solo. |
| [Middleware/Proxy bypass via segment-prefetch](https://github.com/vercel/next.js/security/advisories/GHSA-26hh-7cqf-hhc6) | GHSA-26hh-7cqf-hhc6 | **High** | Headers de segment-prefetch pueden evadir la ejecucion del proxy. Confirma: el rate limiter TAMBIEN debe vivir en el Route Handler / DAL. |
| [Unauthenticated disclosure of internal Server Function endpoints](https://github.com/vercel/next.js/security/advisories/GHSA-955p-x3mx-jcvp) | GHSA-955p-x3mx-jcvp | **Moderate** | Server Functions internas pueden exponerse sin auth. Mitigacion: usar `serverActions.allowedOrigins` (ver patron Server Actions abajo). |

> **Conclusion practica**: Los tres CVEs refuerzan el mismo patrón — `proxy.ts` NO es suficiente por si solo. El rate limiting DEBE estar en Route Handler, Server Action, o DAL.

---

### Breaking Changes Criticos

**v2.0.3 — `cacheScripts` deprecated**: La opcion de config `cacheScripts` fue eliminada. Los script hash de Redis se hardcodean internamente. Si tu codigo usa `cacheScripts`, remove:

```diff
- const ratelimit = new Ratelimit({
-   redis: Redis.fromEnv(),
-   limiter: Ratelimit.slidingWindow(100, '60 s'),
-   cacheScripts: [/* custom scripts */],
- })
+ const ratelimit = new Ratelimit({
+   redis: Redis.fromEnv(),
+   limiter: Ratelimit.slidingWindow(100, '60 s'),
+ })
```

**v2.0.0 — Constructor cambio**: `RateLimit` constructor cambió a `Ratelimit`. Los limites usaban `limit: N, duration: T` — ahora usan `slidingWindow(N, T)`. Ver migracion en [upstash/ratelimit-js](https://github.com/upstash/ratelimit-js).

### Breaking Change: `limit()` retorno agrega `duration`

Desde v2.0.2, el resultado de `.limit()` incluye `duration: number` — los mili segundos restantes en la ventana de rate limiting:

```typescript
const { success, limit, remaining, reset, duration } = await ratelimit.limit(key)
// duration: ms restantes en la ventana (solo v2.0.2+)
// Útil para: logging, dashboards, analytics
```

## Arquitectura real de rate limiting en CryptoDuels (2026-11)

`apps/web` **no usa `@upstash/ratelimit`**. El limitador autoritativo vive en el worker y `apps/web` lo consulta por HTTP interno. Fuente: `apps/web/src/shared/lib/rate-limit.ts` + `apps/worker/src/infra/rate-limit-gateway.ts`.

```
Route Handler (apps/web)  --POST /internal/rate-limit-->  worker (GCRA sobre Redis)
   createDistributedLimiter({limit, windowMs, name})        rate-limit-gateway.ts
```

| Pieza | Dónde | Detalle |
|---|---|---|
| Limiter distribuido | `createDistributedLimiter()` | HMAC-SHA256 sobre `${timestamp}.${body}` con `INTERNAL_RATE_LIMIT_SECRET`; `AbortSignal.timeout(1_000)` |
| Autoridad | `apps/worker/src/infra/rate-limit-gateway.ts` | GCRA sobre Redis — una sola autoridad para todas las réplicas serverless |
| Fallback | `createSlidingWindowLimiter()` | In-memory **por instancia**, solo cuando faltan `WORKER_INTERNAL_URL`/`INTERNAL_RATE_LIMIT_SECRET` (dev/preview) |
| Sin secret configurado en el worker | `apps/worker/src/health/server.ts` | El gateway responde **404** (feature apagada). En `apps/web` ese 404 cae en fail-open |

**Por qué aguanta miles de conexiones concurrentes**: el estado no vive en la función serverless (cada instancia tendría su propio contador y el límite real sería `N_instancias × límite`). Vive en Redis, en un solo sitio, en un único script Lua atómico ([`rate-limit-gateway.ts`](apps/worker/src/infra/rate-limit-gateway.ts)), y el coste por request es un POST interno con `AbortSignal.timeout(1_000)` — no una conexión Redis nueva por request desde `apps/web`.

**Política de fallo: FAIL OPEN.** Si el worker no responde, el limiter devuelve `success: true` y loguea un warning throttled (30 s por limiter). Es una decisión explícita: una caída del worker no puede tumbar el login (el SIWE nonce es la puerta de entrada). El coste es que durante una caída del worker no hay límite distribuido — el CDN/reverse proxy sigue siendo la barrera de volumen.

```typescript
// apps/web/app/api/auth/nonce/route.ts — patrón vigente del repo
const nonceLimiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'nonce' });

export async function GET(): Promise<Response> {
  const ip = getClientIp(await headers());
  const result = await nonceLimiter.limit(`nonce:${ip}`);
  if (!result.success) {
    return NextResponse.json({ error: 'Demasiadas peticiones. Espera unos segundos.' }, {
      status: 429,
      headers: {
        'Retry-After': String(Math.max(1, Math.ceil(result.retryAfterMs / 1_000))),
        'X-RateLimit-Limit': '5',
        'X-RateLimit-Remaining': '0',
      },
    });
  }
  // ...
}
```

Consumidores actuales: `app/api/auth/nonce/route.ts` (5/60 s por IP), `app/api/log/route.ts` (30/60 s por IP), `app/api/debug-env/route.ts`. Un limiter nuevo = una línea `createDistributedLimiter({ limit, windowMs, name })`; no hace falta tocar el worker por cada endpoint (el body lleva `limit`/`windowMs`).

## Key Patterns

### Producción distribuida: Upstash Ratelimit (@upstash/ratelimit v2.2.1) — alternativa, no el camino actual

> **Solo aplica si el limiter NO puede pasar por el worker** (p. ej. un deploy de `apps/web` sin worker detrás). En este repo el camino es `createDistributedLimiter` → gateway GCRA (sección anterior). Si se adopta Upstash, pinnear `@upstash/ratelimit@2.2.1`.

Para producción distribuida sin worker, usar `@upstash/ratelimit` (v2.2.1, GA). Soporta sliding window, token bucket y fixed window con Redis serverless. **Dynamic Rate Limits** (`dynamicLimits`, v2.0.8+) permite cambiar límites en runtime.

```typescript
// lib/rate-limit-production.ts — SOLO si no hay worker detrás
import { Ratelimit } from '@upstash/ratelimit'  // 2.2.1
import { Redis } from '@upstash/redis'

// Sliding window: 100 requests per 60 seconds
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, '60 s'),
  analytics: true,  // habilitar dashboard de analytics (v2.0.2+)
  prefix: 'cryptoduels',
})

// Con dynamic limits (v2.0.8+; API verificada en src/ratelimit.ts)
const dynamicRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, '60 s'),
  dynamicLimits: true,  // cambiar límites en runtime sin redeploy
  // Uso: await dynamicRatelimit.setDynamicLimit({ limit: 50 })
  // Para revertir al default: await dynamicRatelimit.setDynamicLimit({ limit: false })
  // NOTA: in-memory cache puede demorar en propagarse al aumentar un límite
})

// Uso en proxy.ts (chequeo, NO respuesta) — la respuesta 429 vive en el Route Handler
export async function proxy(request: NextRequest) {
  const ip = ipAddress(request) ?? '127.0.0.1'
  const { success, limit, remaining, reset } = await ratelimit.limit(ip)

  if (!success) {
    return NextResponse.next({
      headers: {
        'x-rate-limited': 'true',
        'x-ratelimit-limit': limit.toString(),
        'x-ratelimit-remaining': remaining.toString(),
        'x-ratelimit-reset': reset.toString(),
      },
    })
  }
  return NextResponse.next()
}
```

### Limites por endpoint en CryptoDuels (P2P duels, NO casino)

**Estado real** (verificado en `apps/web/app/api/**`, 2026-11-18):

| Ruta | Limite | Implementación |
|---|---|---|
| `api/auth/nonce` | 5 / 60 s por IP | `createDistributedLimiter({ name: 'nonce' })` |
| `api/log` | 30 / 60 s por IP | `createDistributedLimiter({ name: 'weblog' })` |
| `api/debug-env` | limiter propio | `createDistributedLimiter` |
| `api/activity`, `api/healthcheck` | sin limiter | lectura pública / probe |

El resto (SIWE verify, matchmaking enqueue, funds) **aún no existe como Route Handler**: se ilustra abajo como el diseño a seguir si se añade. Un limiter separado por dominio evita que SIWE compita con matchmaking por la misma ventana.

```typescript
// apps/web/lib/rate-limits.ts — diseño objetivo (Upstash) o createDistributedLimiter
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const redis = Redis.fromEnv()

// SIWE challenge: protege contra fuerza bruta de nonces. Por IP.
export const siweChallengeLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '60 s'),
  prefix: 'cd:siwe:challenge',
  analytics: true,
})

// SIWE verify: ventana corta para limitar replay de firmas. Por IP + address.
export const siweVerifyLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '60 s'),
  prefix: 'cd:siwe:verify',
})

// Matchmaking enqueue: token bucket para tolerar spikes (un usuario activo puede
// reintentar si se cae el WS), pero capar abuse. Por playerId autenticado.
export const matchmakingLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.tokenBucket(20, '60 s', 30), // 20 tokens/min, capacity 30
  prefix: 'cd:match:enqueue',
})

// USDC deposit/withdraw signaling: muy restrictivo. Por playerId.
// El movimiento de fondos real es on-chain — esto solo cubre los endpoints
// que firman intent o consultan allowance.
export const fundsLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '60 s'),
  prefix: 'cd:funds',
})
```

> **Nomenclatura CryptoDuels**: en mensajes de error usar SIEMPRE "duelo/desafio/peticion", NUNCA "bet/wager/gamble". Esto incluye los textos del 429 que ve el usuario en lobby. El ejemplo de Route Handler en "Critical Rules" muestra el patrón completo para SIWE challenge.

### WebSocket Rate Limiting

> El WS rate limiting NO se maneja con `@upstash/ratelimit`. Se gestiona en el worker (backend) con GCRA (leaky bucket) por `(playerId, messageType)` — permite burst controlados con tasa media estricta. Ver skill `ws-protocol` + `redis-patterns` (GCRA Lua script) y `matchmaking-engine` para los limites por action.

- **Baseline**: 100 msg/min por `playerId` (global) — GCRA `rate=100, interval=60000`
- **Matchmaking**: 5 msg/min por `playerId` (join/leave queue) — `matchmaking-engine` + GCRA `rate=5, interval=60000`
- **Código de cierre**: 1008 (policy violation), NUNCA 1000
- **Causa**: GGA rules — sin rate-limit por `(playerId, messageType)` = memory exhaustion + spam
- **GGA BLOCKER**: `Origin` validate on upgrade (CVE-2026-32302), MAX 20 concurrent/IP sin CAPTCHA (DDoS protection)

### Proteger Server Actions

> **Estado en CryptoDuels**: no hay ningún `'use server'` en `apps/web` hoy. Este patrón es preventivo para el día que se añada el primero.

Server Actions son endpoints HTTP publicos. Protegerlos con rate limiting + CSRF guard:

```typescript
// lib/rate-limit-action.ts
import { headers } from 'next/headers'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const actionLimiter = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '60 s'),
  prefix: 'action',
})

export async function rateLimitAction(actionName: string) {
  const headersList = await headers()
  const ip = headersList.get('x-forwarded-for') ?? '127.0.0.1'
  const { success } = await actionLimiter.limit(`${actionName}:${ip}`)

  if (!success) {
    throw new Error('Demasiadas peticiones. Espera unos segundos.')
  }
}

// Uso en Server Action
'use server'
export async function submitForm(data: FormData) {
  await rateLimitAction('submitForm')
  // ... lógica del action
}
```

> **CSRF guard — `allowedOrigins` (Next.js 16)**: Cuando se despliega detras de proxy/CDN multi-capas (Vercel → Cloudflare), configurar los orígenes extra permitidos. Ojo con el **anidamiento**: va bajo `experimental.serverActions`, no top-level — top-level se ignora en silencio y el action sigue rechazando el Origin. [Docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions).

```typescript
// apps/web/next.config.mjs — ojo: experimental.serverActions, no serverActions
const nextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: ['cryptoduels.com', 'www.cryptoduels.com'],
    },
  },
}
```

> **Comportamiento documentado que muerde en tests**: "If not provided, only the same origin is allowed. A request that carries no Origin header at all is allowed through **with a warning** rather than rejected." — un `curl`/test sin `Origin` **pasa**; un test CSRF siempre debe mandar el header ([docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)).

> **Server Functions y el matcher (fuente oficial)**: "Server Functions are not separate routes in this chain. They are handled as POST requests to the route where they are used, so a Proxy matcher that excludes a path will also skip Server Function calls on that path. […] Always verify authentication and authorization inside each Server Function rather than relying on Proxy alone." — [Proxy › Execution order](https://nextjs.org/docs/app/api-reference/file-conventions/proxy). Es el mismo argumento que ya usamos para el rate limiter: la comprobación vive en el handler, no en `proxy.ts`.

## Response Headers (Best Practice)

Siempre incluir headers informativos en respuestas rate-limited:

| Header | Propósito |
|--------|-----------|
| `X-RateLimit-Limit` | Máximo de requests permitidos |
| `X-RateLimit-Remaining` | Requests restantes en ventana |
| `X-RateLimit-Reset` | Timestamp (epoch ms) cuando se resetea |
| `Retry-After` | Segundos hasta que se puede reintentar |

> **Body-stream DoS (Oct 2025, fixed en 15.5.5 / 16.0.0)**: Ver `references/ddos-advanced.md` para defense-in-depth completo y patrón DAL.

## Next.js 16.4.x Impacto en Rate Limiting

Updated: 2026-11-12 — latest stable es **16.4.6** (2026-11-09). Los tres (16.4.4, 16.4.5, 16.4.6) son backports de bugfixes, sin breaking changes entre 16.4.3 y 16.4.6.

### 16.4.6 — LTS active actual (2026-11-09)

[Releases](https://github.com/vercel/next.js/releases/tag/v16.4.6) | [npm](https://registry.npmjs.org/-/package/next/dist/tags)

LTS active. **Cero breaking changes** que afecten rate limiting, `proxy.ts`, o Route Handlers.

#### Cambios relevantes para CryptoDuels

| Cambio | Impacto | Nota |
|--------|---------|------|
| [#101280] Auto-compresion de respuestas de Route Handlers | **Bajo** — compresion automatica de response bodies. No cambia API de rate limiting pero reduce payload size en respuestas 429. | [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6) |
| [#100279, #100370, #101308] Fixes de GC / fugas de memoria en Turbopack dev | **Sin impacto** — dev-only (Turbopack), no prod. | [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6) |

### 16.4.5 — Release de SEGURIDAD (2026-11-03)

[Releases](https://github.com/vercel/next.js/releases/tag/v16.4.5) | [npm](https://registry.npmjs.org/-/package/next/dist/tags)

**7 CVEs moderate** directamente relevantes para el stack de CryptoDuels:

| CVE | ID | Impacto en CryptoDuels |
|-----|----|----------------------|
| Disclosure cross-tenant en `use cache` / `unstable_cache` | GHSA-mfr8-8qww-v76h | Cache poisoning cross-tenant. CryptoDuels usa Cache Components — actualizar prioritario. |
| Cache poisoning por placeholder params | N/A | Misma familia de cache, impacto en routes con params dinamicos. |
| Bypass de validacion SVG en Image Optimization | N/A | CryptoDuels no usa `next/og` en rutas publicas — impacto mitigado pero actualizar. |
| Exposicion de cookie HttpOnly en Edge runtime | N/A | `proxy.ts` usa Node.js runtime (no Edge) — impacto bajo. |
| Disclosure cross-user con binary args en cache keys | GHSA-rhh4-g77r-r9qj | Cache key con datos de usuario expuestos. Revisar cache tags en routes de usuario. |
| Inyeccion de respuesta cross-client | N/A | Response injection via cache. Impacto en cualquier endpoint con `use cache`. |

> **CryptoDuels**: Upgrade a **16.4.6** inmediatamente (contiene los fixes de 16.4.5). Estado del repo (`apps/web/package.json`, 2026-11-18): pin **16.4.5**, todavía sin el backport — el upgrade a 16.4.6 sigue pendiente y no rompe nada del patrón de rate limiting.

### 16.4.4 — Bugfixes (2026-11-02)

[Releases](https://github.com/vercel/next.js/releases/tag/v16.4.4) | [npm](https://registry.npmjs.org/-/package/next/dist/tags)

Bugfix release. **Cero breaking changes** que afecten rate limiting.

#### Cambios relevantes para CryptoDuels

| Cambio | Impacto | Nota |
|--------|---------|------|
| CSP nonce ahora se aplica al bootstrap de Turbopack con PPR | **Medio** — refuerza CSP en dev mode. Compatible con security-hardening-app y proxy.ts nonce-based CSP. | [v16.4.4](https://github.com/vercel/next.js/releases/tag/v16.4.4) |
| Next.js reemplaza `jsonwebtoken` por `fast-jwt` | **Bajo** — rendimiento de verificacion JWT. No cambia API. CryptoDuels usa SIWE → `viem/siwe` — impacto nulo. | [v16.4.4](https://github.com/vercel/next.js/releases/tag/v16.4.4) |

### 16.4.0 — Previous (2026-10-07)

[Verified](https://github.com/vercel/next.js/releases/tag/v16.4.0) | [npm](https://registry.npmjs.org/-/package/next/dist-tags)

Bugfix release. **Cero breaking changes** que afecten rate limiting, `proxy.ts`, o Route Handlers.

#### Cambios relevantes para CryptoDuels

| Cambio | Impacto | Nota |
|--------|---------|------|
| [#93246] Detectar `proxy.ts` con `pageExtensions` compuestos | **Mínimo** — bugfix de detección de archivos. Solo afecta proyectos que usan `pageExtensions` no-default. CryptoDuels usa defaults → **sin impacto** |
| [#99061] Harden `next/og` SVG serialization | **Bajo** — refuerza protección contra XSS via SVG. Si se usa `next/og` (metadatos OG), ya está protegido. Ver CVE en 16.3.6 (GHSA-vcvr-r3jv-pc5j) y 16.4.5 |
| [#99057] Stabilize `forbidden()` / `unauthorized()` | **Sin impacto** — APIs de auth, no rate limiting (revertido parcialmente en #99734) |
| `next/og` RCE (GHSA-vcvr-r3jv-pc5j) — 16.3.6 | **CRITICO** — si se usa `next/og`, actualizar a 16.3.6+. Ver sección 16.3.6 abajo |
| Durable `use-cache` entries | **Sin impacto** — caching, no rate limiting. Ver también CVE cross-tenant en 16.4.5 (GHSA-mfr8-8qww-v76h) |
| PPF `unstable_navigation()` → `navigation()`, `unstable_prefetch()` → `prefetch()` | **Sin impacto** — APIs de navegación, no rate limiting |

> **Resumen**: 16.4.0 es seguro para el patrón de rate limiting de CryptoDuels. No se requieren cambios.

### 16.3.x — (pinna `next@^16.3.8`)

Si el repo pinna `next@^16.3.8`, `pnpm install` resuelve a 16.4.x ya que 16.4.x satisface `^16.3.8`. Para forzar 16.3.8 exacto, usar `next@16.3.8`. Para usar latest, actualizar el caret a `^16.4.6`.

Drift actual: latest stable es 16.4.6; el repo pinna 16.4.5 (ver arriba). Si se sube el pin, `^16.4.6` cubre el resto de la línea 16.4.

### 16.3.8 — Bugfix (2026-09-30)

Bugfix-only, sin impacto en rate limiting.

### 16.3.7 — Bugfix Backports (2026-09-29)

Bugfix backports, sin impacto en rate limiting. Supercede 16.3.6.

### 16.3.6 — Security Patch (2026-09-22)

RCE en `next/og ImageResponse`. Si CryptoDuels usa `next/og` en algun endpoint (metadatos OG, preview de duelos), vulnerabilidad permite ejecucion remota via SVG/OG images maliciarios. Mitigacion: si NO se usa `next/og`, impacto nulo. Si se usa, actualizar a 16.3.6 inmediatamente.

- Fuente: [GitHub Advisory GHSA-vcvr-r3jv-pc5j](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j)
- **CryptoDuels**: Upgrade a **16.3.6** como prioridad CRITICA. Verificar si se usa `next/og`.

### 16.3.5 — Bugfixes (2026-09-11)

Backports sin impacto en rate limiting:

- Skip 0-byte disk LRU cache (#98185) — Sin impacto
- Reject empty images in cache (#98186) — Sin impacto
- Emit whole-app server NFTs (#98167) — Sin impacto
- CSP nonce a script tags de loading (#98403) — **Relevante**: refuerza CSP, compatible con security-hardening-app
- Fix `use cache` prerender signal (#98448) — Sin impacto
- Fuente: [v16.3.5 release notes](https://github.com/vercel/next.js/releases/tag/v16.3.5)

### 16.3.4 (2026-08-31)

follow-up de 16.3.3, solo bugfixes — re-habilita AVIF Image Optimization (#97949), fix recursión infinita en testmode passthrough fetch (#97691), fix alias `@typescript/typescript6` (#97997), fix `crossOrigin` sin set en manifests de Turbopack (#97930). Sin breaking changes en `proxy.ts`/middleware ni Route Handlers y sin CVEs nuevos tras el security release del 2026-08-25 → **sin impacto en rate limiting**. Fuente: [v16.3.4 release notes](https://github.com/vercel/next.js/releases/tag/v16.3.4)

Breaking / deprecations relevantes:

| Cambio | Impacto en CryptoDuels |
|--------|----------------------|
| `experimental.useCache` deprecated → `cacheComponents: true` | Sin break — ya configurado |
| `experimental.dynamicIO` removed → `cacheComponents` | Sin break — ya configurado |
| Edge runtime deprecated (`runtime: "edge"` → `runtime: "nodejs"`) | Sin break — ya usamos `nodejs` |
| `prefetchInlining` enabled by default | Sin break — no configurado explicitamente |
| `serverFastRefresh` → top-level config | Sin break — no configurado |
| `moduleResolution: "node"` deprecated → `"bundler"` | Check tsconfig si usa `"node"` |
| GCRA stable en Redis (`@upstash/ratelimit`) | No cambia API de `@upstash/ratelimit` |
| `next lint` fully removed (16.3) | Sin break — ya se usa ESLint CLI |
| Native Node.js streams en App Router rendering | +22% throughput requests — mejora implicita en rate limiting throughput |
| Immutable static assets (16.3 canary.89+) | Sin impacto en rate limiting |

### DDoS Mitigations (16.3)

Ver `references/ddos-advanced.md` para patrón `bodySizeLimit` en Route Handlers (16.3+) y defense-in-depth completo contra body-stream DoS.

### CRITICO: CVEs 16.3.3 (2026-08-25) — RCE

**BLOCKER upgrade obligatorio.** Múltiples vulnerabilidades Criticas acumuladas que afectan directamente la superficie de ataque de rate limiting y proxy.ts:

| CVE | Advisory | Severidad | Impacto |
|-----|----------|-----------|---------|
| **CVE-2026-75604** (path traversal) | [GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36) | **Critical (CVSS 9.0)** | Unauthenticated RCE en servidores Windows. Path traversal (CWE-22) en Pages/App Router sin Cache Components. `proxy.ts` en Node.js — vector de ataque directo si se despliega en Windows. |
| **Sin CVE asignado** | [GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4) | **Critical (CVSS 9.5)** | Unauthenticated RCE en Image Optimization API via `libheif`/`sharp` con AVIF. CryptoDuels no usa AVIF — impacto mitigado. |

> **CryptoDuels**: Upgrade a **16.3.6** como prioridad CRITICA inmediata. CVE-2026-75604 afecta Windows — Railway usa Linux, pero dev environments pueden ser Windows. `proxy.ts` + Windows RCE = superficie de ataque directa. Verificar si se usa `next/og` para cerrar GHSA-vcvr-r3jv-pc5j. Fuentes: [GitHub Advisory GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36) + [GHSA-vcvr-r3jv-pc5j](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j)

---

## Common Mistakes

- **Rate limiting exclusivo en `proxy.ts`**: desde CVE-2025-29927, GHSA-6gpp-xcg3-4w24 (locale bypass), GHSA-26hh-7cqf-hhc6 (segment-prefetch bypass), y May 2026 security release (12 CVEs), `proxy.ts` NO es una frontera de seguridad. Rate limiting DEBE vivir en Route Handler / Server Action / DAL — con o sin capa adicional en proxy.ts.
- **`rateLimitExceeded` en `@vercel/firewall`**: el campo correcto es `rateLimited` (no `rateLimitExceeded`). El SDK retorna `{ rateLimited: boolean }` — usar el nombre incorrecto da siempre `undefined` (falsy) y bypasea el rate limit silenciosamente.
- **Missing `result.duration` en logs**: Desde v2.0.2, `duration` (ms restantes en ventana) esta disponible en el retorno de `limit()`. Usarlo para observabilidad y alertas tempranas de rate limit. Clean up expired rate limit data to prevent memory bloat. En Next.js 16+ (Node.js runtime) esto es menos problemático pero sigue aplicando
- **Missing IP forwarding**: Always check `x-forwarded-for` header for real client IP behind proxies. Preferir `ipAddress()` de `@vercel/functions` en Vercel
- **Inconsistent user identification**: Use stable user IDs from JWT tokens, not session cookies. En CryptoDuels: usar la `address` del SIWE session, NUNCA cookie raw
- **No proteger Server Actions**: Son endpoints HTTP publicos, necesitan rate limiting igual que API routes (ver patron `rateLimitAction`)
- **Usar `middleware.ts` en Next.js 16+**: Renombrar a `proxy.ts` y exportar `proxy()` (default o named). Codemod oficial: `pnpm dlx @next/codemod@canary middleware-to-proxy .` — **`npx` está prohibido en este repo** ([Proxy › Migration](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#migration-to-proxy)). OpenNext ya soporta `proxy.ts` desde 1.20.15: la excepción anterior ya no aplica.
- **Creer que `proxy.ts` no puede devolver un body**: sí puede (`return Response.json(...)`) desde v13.1.0. Si no lo hacemos es por diseño, no por límite del framework ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#producing-a-response)).
- **Declarar `export const runtime` en `proxy.ts`**: lanza error, el runtime es Node.js fijo ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#runtime)).
- **Anidar mal `allowedOrigins`**: va en `experimental.serverActions.allowedOrigins`. Top-level `serverActions` se ignora sin error.
- **Asumir que el matcher cubre los Server Functions**: son POST a la ruta de la página; si el matcher la excluye, el action queda sin la capa de proxy ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#execution-order)).
- **Token bucket de `@upstash/ratelimit` sin re-medir tras 2.2.0**: desde esa versión las peticiones que exceden los tokens restantes se rechazan ([release](https://github.com/upstash/ratelimit-js/releases/tag/v2.2.0)).
- **Seguridad exclusiva en `proxy.ts`**: Post CVE-2025-29927, nunca depender solo de `proxy.ts` para auth/rate-limiting. Siempre tener fallback en Route Handlers.
- **Confiar el rate limit para mitigar DoS body-stream**: el limiter se ejecuta despues de `cloneBodyStream`. Mitigacion real = capa de plataforma + `bodySizeLimit` (16.3+ en Route Handler)
- **Missing burst protection**: Sliding windows alone allow sudden spikes — combine with token buckets
- **In-memory en produccion distribuida**: Usar Redis/Upstash cuando hay multiples instancias. In-memory solo para desarrollo o single-instance
- **Lenguaje casino en errores 429**: usar "duelo/peticion", NUNCA "bet/wager/gamble" en mensajes visibles al usuario
- **WS rate limiting sin`(playerId, messageType)`**: El backend WS debe tener GCRA (leaky bucket) por conexion + accion (matchmaking ≤5/min, global ≤100/min). Ver skill `ws-protocol` + GGA rules. Codigo de cierre: 1008 (policy violation), no 1000.
- **Sin `serverActions.allowedOrigins` detras de CDN multi-capas**: Vercel → Cloudflare bypasea la validacion de Origin por defecto. Configurar `allowedOrigins` en `next.config.ts` para cerrar el vector GHSA-955p-x3mx-jcvp.
