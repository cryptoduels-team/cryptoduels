---
name: nextjs-rate-limiting-protection
description: Advanced Next.js 16+ API rate limiting with sliding window algorithms, token bucket patterns, per-user/IP throttling, and DDoS mitigation. Use when implementing subscription-based rate limiting, protecting serverless APIs, or preventing abuse with tiered limits and proxy.ts integration.
version: "2.4"
verificado: 2026-05-29
next_version: "16.2.6"
trigger: "cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js"
scope: frontend
auto_invoke:
  - "implementar rate limiting API"
  - "proteger contra DDoS/abuso"
  - "configurar throttling por usuario/IP"
  - "integrar proxy.ts con rate limiting"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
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
| Response bodies | `NextResponse.json(...)` OK | Tecnicamente posible, **desaconsejado** — preferir Route Handler |
| Matcher config | Igual | Igual |
| Rate limit 429 | Desde middleware | **Desde Route Handler** (recomendado) |

### Limitacion Critica: `proxy.ts` debe quedarse fino

La doc oficial Next 16.2 (`docs/01-app/03-api-reference/03-file-conventions/proxy.mdx`) dice que `proxy.ts` puede "rewrite, redirect, modify request or response headers, **or respond directly**". Tecnicamente, retornar `NextResponse.json(...)` aun funciona — pero la guia oficial **Backend-for-Frontend** ubica el chequeo `checkRateLimit()` y la respuesta 429 dentro del **Route Handler**, no en `proxy.ts`.

Razones para no responder bodies desde `proxy.ts`:

1. **Single proxy file**: solo se admite un `proxy.ts` por proyecto. Mezclar auth + i18n + rate limiting + 429 inflama el archivo.
2. **OpenNext incompatibility**: si self-hosteas con OpenNext, `proxy.ts` aun no esta soportado — tener la logica en Route Handler te aisla del binding.
3. **CVE-2025-29927**: la lógica sensible no debe vivir solo en proxy. Route Handler = defense-in-depth.
4. **Body-stream DoS (CVE Oct 2025)**: el rate limit middleware se ejecuta **despues** de `cloneBodyStream`, asi que no protege contra streams infinitos. Mitigacion real = reverse proxy (`client_max_body_size` en nginx) o Vercel/Cloudflare delante.

**Patrón primario (post-CVE-2025-29927)**: rate limiting implementado directamente en el **Route Handler o DAL**, sin depender de `proxy.ts`. `proxy.ts` puede añadir una capa de pre-chequeo opcional, pero NUNCA como única línea de defensa.

> **Nota arquitectural**: el patrón `proxy.ts` → header → Route Handler sigue siendo técnicamente válido como capa adicional de defensa, pero desde CVE-2025-29927 y el May 2026 security release de Next.js (13 CVEs incluyendo proxy/middleware bypass — ver `references/may-2026-cves.md`) el patrón primario es: **rate limit dentro del Route Handler o DAL, sin depender de proxy.ts**.
>
> **Versiones mínimas requeridas**: Next.js **16.2.6** (o **15.5.18** en branch 15). El fix para Turbopack fue incompleto en versiones anteriores (GHSA-26hh-7cqf-hhc6).

**Migración**: Ejecutar codemod oficial: `npx @next/codemod@latest middleware-to-proxy .`

> **Config rename**: `skipMiddlewareUrlNormalize` pasó a llamarse `skipProxyUrlNormalize`. El codemod lo actualiza automáticamente, pero comprueba `next.config.mjs` si lo usabas manualmente.

> **OpenNext**: la Deployment Adapters API se estabilizó en Next.js 16.2 (marzo 2026) gracias al Deployment Adapters Working Group (Vercel + Cloudflare + Netlify + AWS). Los nuevos adaptadores para AWS, Cloudflare y Netlify están en desarrollo activo y se esperan para finales de 2026. Si usas OpenNext con un adaptador que todavía no tiene soporte estable de `proxy.ts`, mantén `middleware.ts` (deprecado pero funcional) hasta que el adaptador lo soporte. Comprueba la release notes de tu proveedor antes de migrar.

> **Contexto CVE-2025-29927**: bug critico vía `x-middleware-subrequest` que motivó el rename y el patrón "lógica sensible en Route Handler". **Nunca depender exclusivamente de `proxy.ts` para seguridad critica.**

> **Node.js runtime**: in-memory funciona mejor que en Edge, pero para producción distribuida sigue siendo necesario Redis/Upstash.

## When to Apply

- Implementing subscription-tiered rate limits per user
- Protecting serverless API routes from abuse and DDoS
- Adding per-IP throttling with burst tolerance
- Protecting Server Actions (son endpoints HTTP públicos bajo la abstracción)
- Migrating from simple counters to sliding window algorithms

## Critical Rules

> **Regla post-CVE-2025-29927 / May 2026**: Rate limiting DEBE vivir en el Route Handler, Server Action, o DAL. `proxy.ts` no es una frontera de seguridad — CVE-2026-44574 demuestra que inyección de query params puede hacer que el proxy vea una ruta diferente a la que renderiza el backend. 13 CVEs en el May 2026 release confirman esta arquitectura. Ver `references/may-2026-cves.md` para detalles.
>
> **CVE-2026-23870 (React Flight DoS)**: El rate limiter se ejecuta DESPUÉS de la deserialización del protocolo Flight — no puede mitigar este vector. Única protección: `bodySizeLimit` en `next.config.mjs` + capa de plataforma.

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
      // NO usar NextResponse.json() — proxy.ts no puede retornar bodies
      // Pasar info via headers al Route Handler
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

> Para una implementacion in-memory educativa (no apta para produccion distribuida), ver el repo `upstash/ratelimit-js`. CryptoDuels en Vercel usa siempre Upstash + Redis — NO escribir limiters in-memory propios.

## Key Patterns

### Producción: Upstash Ratelimit (@upstash/ratelimit v2.0.8)

Para producción distribuida, usar `@upstash/ratelimit` (v2.0.8, GA). Soporta sliding window, token bucket y fixed window con Redis serverless. Nuevo en 2026: **Dynamic Rate Limits** para cambiar límites en runtime.

```typescript
// lib/rate-limit-production.ts
import { Ratelimit } from '@upstash/ratelimit'  // v2.0.8
import { Redis } from '@upstash/redis'

// Sliding window: 100 requests per 60 seconds
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, '60 s'),
  analytics: true,  // habilitar dashboard de analytics
  prefix: 'cryptoduels',
})

// Con dynamic limits (nuevo en @upstash/ratelimit v2.0.8, enero 2026)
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

CryptoDuels tiene 3 superficies sensibles en `apps/web` que necesitan rate limits distintos. Usar limiters separados por dominio para que SIWE no compita con matchmaking.

```typescript
// apps/web/lib/rate-limits.ts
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

### DDoS Protection with IP Filtering

> Para patrones de IP filtering y geo-blocking en `proxy.ts` (filtros adicionales, no rate limiting primario), ver `references/ddos-ip-filtering.md`.

### Patrón DAL (Data Access Layer) — Recomendado por Next.js docs oficiales

El patrón DAL centraliza auth, authz, y rate limiting en un módulo `server-only`. Server Actions y Route Handlers delegan a la DAL, que aplica todas las verificaciones de seguridad en un único punto. Esto garantiza que incluso si `proxy.ts` es bypaseado, la seguridad se mantiene.

```typescript
// lib/dal/rate-limit.ts — módulo server-only
import 'server-only'
import { headers } from 'next/headers'
import { siweChallengeLimiter, fundsLimiter } from '@/lib/rate-limits'

export async function requireRateLimit(
  limiter: typeof siweChallengeLimiter,
  key?: string,
) {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0] ?? '127.0.0.1'
  const identifier = key ?? ip
  const { success, reset, limit } = await limiter.limit(identifier)

  if (!success) {
    const retryAfter = Math.ceil((reset - Date.now()) / 1000)
    const error = Object.assign(new Error('Demasiadas peticiones'), {
      status: 429,
      retryAfter,
      limit,
    })
    throw error
  }
}

// Uso en Server Action — DAL aplica rate limit antes de tocar datos
'use server'
import { requireRateLimit } from '@/lib/dal/rate-limit'
import { siweChallengeLimiter } from '@/lib/rate-limits'

export async function requestSiweChallenge(address: string) {
  await requireRateLimit(siweChallengeLimiter, address)
  // ... emitir nonce SIWE — rate limit ya verificado en DAL
}
```

> **Fuente oficial**: `docs/01-app/02-guides/data-security.mdx` y `use-server.mdx` — "implement rate limiting for expensive operations to protect against abuse" dentro de la DAL.

### Proteger Server Actions

Server Actions son endpoints HTTP publicos. Usar el patrón DAL descrito arriba (`requireRateLimit`) — centraliza el check y evita duplicar lógica. Además: **CVE-2026-23870** confirma que el rate limiter corre DESPUÉS de la deserialización Flight, por lo que `bodySizeLimit` en `next.config.mjs` es obligatorio como segunda línea de defensa.

## Response Headers (Best Practice)

Siempre incluir headers informativos en respuestas rate-limited:

| Header | Propósito |
|--------|-----------|
| `X-RateLimit-Limit` | Máximo de requests permitidos |
| `X-RateLimit-Remaining` | Requests restantes en ventana |
| `X-RateLimit-Reset` | Timestamp (epoch ms) cuando se resetea |
| `Retry-After` | Segundos hasta que se puede reintentar |

### Defense-in-depth: capa de plataforma (Vercel)

Rate limiting en codigo es la 3a linea de defensa. Capas anteriores:

| Capa | Mecanismo | Cubre |
|------|-----------|-------|
| 1 | Cloudflare / Vercel Attack Challenge Mode (free, todos los planes) | DDoS volumetrico, bots |
| 2 | Vercel WAF rate limiting + `@vercel/firewall` SDK | Reglas declarativas que aplican sin redeploy |
| 3 | `proxy.ts` + `@upstash/ratelimit` | Logica fina por dominio (SIWE, matchmaking) |
| 4 | `next.config.js` `serverActions.bodySizeLimit` | DoS por body inflado en Server Actions |

```typescript
// apps/web/lib/firewall.ts — rate limit con condiciones de aplicacion
import { checkRateLimit } from '@vercel/firewall'

export async function checkPlayerLimit(request: Request, playerAddress: string) {
  // API: checkRateLimit retorna { rateLimited: boolean } — NO rateLimitExceeded
  const { rateLimited } = await checkRateLimit('per-player-deposit', {
    request,
    rateLimitKey: playerAddress, // condicion app-level (no IP)
  })
  if (!rateLimited) return null
  return new Response('Demasiadas peticiones', {
    status: 429,
    headers: { 'Retry-After': '60' },
  })
}
```

> **Body-stream DoS (Oct 2025, fixed en 15.5.5 / 16.0.0)**: el bug en `cloneBodyStream` permite a un atacante mandar un stream infinito y agotar la memoria del server **antes** de que el rate limiter corra. Mitigacion correcta: reverse proxy con `client_max_body_size` (nginx default 1MB), o estar en Vercel/Cloudflare delante. CryptoDuels (Vercel) esta cubierto por defecto.
>
> **React Flight DoS — CVE-2026-23870 (Mayo 2026)**: petición especialmente diseñada a cualquier Server Action/Server Function provoca uso excesivo de CPU en la deserialización del protocolo Flight — el rate limiter corre DESPUÉS, no puede bloquearlo. Requiere `bodySizeLimit: '256kb'` + Vercel/capa de plataforma. Parche: Next.js 16.2.6 / 15.5.18.

```javascript
// next.config.mjs — limitar body de Server Actions
export default {
  experimental: {
    serverActions: {
      bodySizeLimit: '256kb', // override del default 1MB
      allowedOrigins: ['cryptoduels.com'],
    },
  },
}
```

### Opciones avanzadas de `@upstash/ratelimit` (v2.0.8)

Tres opciones de configuración que reducen latencia y aumentan resiliencia — declarar la instancia **fuera del handler** para que el cache persista entre invocaciones "calientes".

```typescript
// apps/web/lib/rate-limits.ts
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const redis = Redis.fromEnv()

// ephemeralCache: Map declarado fuera del handler — persiste en hot instances.
// Para desactivarlo explícitamente: ephemeralCache: false
const cache = new Map()

export const siweChallengeLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '60 s'),
  prefix: 'cd:siwe:challenge',
  analytics: true,
  ephemeralCache: cache,   // evita llamadas a Redis para IDs ya bloqueados
  timeout: 2000,           // ms; default 5000. Ajustar para p99 bajo (Vercel ~50ms p50)
})
```

**`blockUntilReady`** — útil para matchmaking (reintentos sin rechazar): espera hasta que el token esté disponible en vez de retornar inmediatamente `success: false`. Úsalo solo en contextos donde el tiempo de espera es aceptable (no en endpoints críticos de fondos).

```typescript
// Espera hasta 5 segundos antes de rechazar — útil en enqueue de matchmaking
const { success } = await matchmakingLimiter.blockUntilReady(playerId, 5_000)
```

**Fail-open mode** — cuando Redis no está disponible, el limiter puede permitir el tráfico con `allowOnFailure: true`. Recomendado en CryptoDuels solo para endpoints no financieros (matchmaking); los endpoints de fondos deben fallar cerrado (omitir la opción o `allowOnFailure: false`).

```typescript
export const matchmakingLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.tokenBucket(20, '60 s', 30),
  prefix: 'cd:match:enqueue',
  allowOnFailure: true,  // falla abierto — solo para matchmaking, NO para fondos
})
```

> **Regla CryptoDuels**: `siweChallengeLimiter`, `siweVerifyLimiter`, y `fundsLimiter` siempre fallan **cerrado** (comportamiento por defecto). Solo `matchmakingLimiter` puede fallar abierto.

## Common Mistakes

- **Rate limiting exclusivo en `proxy.ts`**: desde CVE-2025-29927 y el May 2026 security release (13 CVEs, ver `references/may-2026-cves.md`), `proxy.ts` NO es una frontera de seguridad. CVE-2026-44574 en particular bypasea el proxy via query params. Rate limiting DEBE vivir en Route Handler / Server Action / DAL.
- **`rateLimitExceeded` en `@vercel/firewall`**: el campo correcto es `rateLimited` (no `rateLimitExceeded`). El SDK retorna `{ rateLimited: boolean }` — usar el nombre incorrecto da siempre `undefined` (falsy) y bypasea el rate limit silenciosamente.
- **Memory leaks in serverless**: Clean up expired rate limit data to prevent memory bloat. En Next.js 16+ (Node.js runtime) esto es menos problemático pero sigue aplicando
- **Missing IP forwarding**: Always check `x-forwarded-for` header for real client IP behind proxies. Preferir `ipAddress()` de `@vercel/functions` en Vercel
- **Inconsistent user identification**: Use stable user IDs from JWT tokens, not session cookies. En CryptoDuels: usar la `address` del SIWE session, NUNCA cookie raw
- **No proteger Server Actions**: Son endpoints HTTP publicos, necesitan rate limiting igual que API routes (ver patron `rateLimitAction`)
- **Usar `middleware.ts` en Next.js 16+**: Renombrar a `proxy.ts` y exportar `proxy()`. Codemod: `npx @next/codemod@latest middleware-to-proxy .`. También renombrar `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize` en `next.config.mjs`. Excepción: si el adaptador OpenNext de tu proveedor aún no tiene soporte estable de `proxy.ts`, mantén `middleware.ts` (deprecado pero funcional) hasta que lo soporte — comprueba la release notes antes de migrar
- **Confiar el rate limit para mitigar DoS body-stream o React Flight DoS**: el limiter se ejecuta DESPUÉS de `cloneBodyStream` y DESPUÉS de la deserialización Flight (CVE-2026-23870). Mitigacion real = `bodySizeLimit` en `next.config.mjs` + capa de plataforma
- **Missing burst protection**: Sliding windows alone allow sudden spikes — combine with token buckets
- **In-memory en produccion distribuida**: Usar Redis/Upstash cuando hay multiples instancias. In-memory solo para desarrollo o single-instance
- **Lenguaje casino en errores 429**: usar "duelo/peticion", NUNCA "bet/wager/gamble" en mensajes visibles al usuario
