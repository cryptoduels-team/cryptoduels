---
name: nextjs-rate-limiting-protection
description: Advanced Next.js 16+ API rate limiting with sliding window algorithms, token bucket patterns, per-user/IP throttling, and DDoS mitigation. Use when implementing subscription-based rate limiting, protecting serverless APIs, or preventing abuse with tiered limits and proxy.ts integration.
version: "2.1"
verificado: 2026-05-01
next_version: "16.2.4"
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

**Patron recomendado**: chequeo en `proxy.ts`, respuesta en Route Handler.

```typescript
// proxy.ts — SOLO puede marcar, no responder
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api')) {
    const ip = ipAddress(request) ?? '127.0.0.1'
    const { success } = await ratelimit.limit(ip)

    if (!success) {
      // Reescribir a un route handler dedicado para 429
      return NextResponse.rewrite(new URL('/api/rate-limited', request.url))
      // O: pasar info via header y manejar en el Route Handler
      return NextResponse.next({
        headers: { 'x-rate-limited': 'true', 'x-retry-after': '60' }
      })
    }
  }
  return NextResponse.next()
}

export const config = { matcher: '/api/:path*' }
```

```typescript
// app/api/route.ts — detectar el header y retornar 429 aqui
export async function GET(request: Request) {
  if (request.headers.get('x-rate-limited') === 'true') {
    const retryAfter = request.headers.get('x-retry-after') ?? '60'
    return Response.json(
      { error: 'Rate limit exceeded' },
      { status: 429, headers: { 'Retry-After': retryAfter } }
    )
  }
  // ... logica normal
}
```

**Alternativa recomendada**: implementar rate limiting **dentro del Route Handler** directamente (sin depender de proxy.ts para la respuesta 429).

**Migración**: Ejecutar codemod oficial: `npx @next/codemod@latest middleware-to-proxy .`

> **OpenNext**: aun NO soporta el rename a `proxy.ts`. Si self-hosteas con OpenNext, manten `middleware.ts` hasta que se libere el adapter compatible. Verificar antes de migrar en proyectos con `open-next` en `package.json`.

> **Contexto CVE-2025-29927**: En marzo 2025, un bug critico permitia bypasear middleware via el header `x-middleware-subrequest`. La respuesta del equipo Next.js fue redisenar el layer y mover lógica sensible de auth/rate-limiting hacia Route Handlers — esta es la razon de fondo del rename. **Nunca depender exclusivamente de `proxy.ts` para seguridad critica.**

> **Nota**: Al correr en Node.js runtime, las soluciones in-memory funcionan mejor que en Edge (sin las limitaciones de cold starts del Edge runtime). Sin embargo, para producción distribuida sigue siendo necesario Redis/Upstash.

## When to Apply

- Implementing subscription-tiered rate limits per user
- Protecting serverless API routes from abuse and DDoS
- Adding per-IP throttling with burst tolerance
- Protecting Server Actions (son endpoints HTTP públicos bajo la abstracción)
- Migrating from simple counters to sliding window algorithms

## Critical Rules

**Rate Limiting en Route Handlers**: `proxy.ts` NO puede retornar response bodies (429). El chequeo va en `proxy.ts`, pero la respuesta va en el Route Handler.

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
  enableDynamicLimits: true,  // cambiar límites en runtime sin redeploy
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

```typescript
// apps/web/app/api/auth/siwe/challenge/route.ts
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

  // ... emitir nonce SIWE
}
```

> **Nomenclatura CryptoDuels**: en mensajes de error usar SIEMPRE "duelo/desafio/peticion", NUNCA "bet/wager/gamble". Esto incluye los textos del 429 que ve el usuario en lobby.

### DDoS Protection with IP Filtering

```typescript
// proxy.ts (protección adicional)
import { geolocation, ipAddress } from '@vercel/functions'

const SUSPICIOUS_PATTERNS = {
  maxRequestsPerSecond: 10,
  suspiciousUserAgents: ['scanner', 'crawler', 'bot'],
  blockedCountries: ['XX'] // ISO country codes
}

export async function proxy(request: NextRequest) {
  const ip = ipAddress(request)
  const geo = geolocation(request)
  const userAgent = request.headers.get('user-agent') || ''

  // Block suspicious countries
  if (SUSPICIOUS_PATTERNS.blockedCountries.includes(geo.country || '')) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })
  }

  // Block suspicious user agents
  const isSuspiciousUA = SUSPICIOUS_PATTERNS.suspiciousUserAgents.some(
    pattern => userAgent.toLowerCase().includes(pattern)
  )

  if (isSuspiciousUA) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })
  }

  // High-frequency IP protection
  const highFreqKey = `ddos:${ip}:${Math.floor(Date.now() / 1000)}`
  const secondlyLimit = await checkHighFrequencyLimit(
    highFreqKey,
    SUSPICIOUS_PATTERNS.maxRequestsPerSecond
  )

  if (!secondlyLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  return NextResponse.next()
}
```

### Proteger Server Actions

Server Actions son endpoints HTTP publicos. Protegerlos con rate limiting:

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
    throw new Error('Too many requests. Please try again later.')
  }
}

// Uso en Server Action
'use server'
export async function submitForm(data: FormData) {
  await rateLimitAction('submitForm')
  // ... lógica del action
}
```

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

export async function checkPlayerLimit(playerAddress: string) {
  const result = await checkRateLimit('per-player-deposit', {
    rateLimitKey: playerAddress, // condicion app-level (no IP)
  })
  if (!result.rateLimitExceeded) return null
  return new Response('Demasiadas peticiones', {
    status: 429,
    headers: { 'Retry-After': '60' },
  })
}
```

> **Body-stream DoS (Oct 2025, fixed en 15.5.5 / 16.0.0)**: el bug en `cloneBodyStream` permite a un atacante mandar un stream infinito y agotar la memoria del server **antes** de que el rate limiter corra. Mitigacion correcta: reverse proxy con `client_max_body_size` (nginx default 1MB), o estar en Vercel/Cloudflare delante. CryptoDuels (Vercel) esta cubierto por defecto, pero verificar `client_max_body_size` si se introduce un reverse proxy custom.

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

## Common Mistakes

- **Responder con bodies desde `proxy.ts`**: tecnicamente posible, pero la guia oficial Next 16 ubica el 429 en el Route Handler. Evita inflar el unico `proxy.ts` del proyecto.
- **Memory leaks in serverless**: Clean up expired rate limit data to prevent memory bloat. En Next.js 16+ (Node.js runtime) esto es menos problemático pero sigue aplicando
- **Missing IP forwarding**: Always check `x-forwarded-for` header for real client IP behind proxies. Preferir `ipAddress()` de `@vercel/functions` en Vercel
- **Inconsistent user identification**: Use stable user IDs from JWT tokens, not session cookies. En CryptoDuels: usar la `address` del SIWE session, NUNCA cookie raw
- **No proteger Server Actions**: Son endpoints HTTP publicos, necesitan rate limiting igual que API routes (ver patron `rateLimitAction`)
- **Usar `middleware.ts` en Next.js 16+**: Renombrar a `proxy.ts` y exportar `proxy()`. Codemod: `npx @next/codemod@latest middleware-to-proxy .`. Excepcion: OpenNext aun no soporta el rename
- **Seguridad exclusiva en `proxy.ts`**: Post CVE-2025-29927, nunca depender solo de `proxy.ts` para auth/rate-limiting. Siempre tener fallback en Route Handlers.
- **Confiar el rate limit para mitigar DoS body-stream**: el limiter se ejecuta despues de `cloneBodyStream`. Mitigacion real = capa de plataforma + `bodySizeLimit`
- **Missing burst protection**: Sliding windows alone allow sudden spikes — combine with token buckets
- **In-memory en produccion distribuida**: Usar Redis/Upstash cuando hay multiples instancias. In-memory solo para desarrollo o single-instance
- **Lenguaje casino en errores 429**: usar "duelo/peticion", NUNCA "bet/wager/gamble" en mensajes visibles al usuario
