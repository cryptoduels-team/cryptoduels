---
name: nextjs-rate-limiting-protection
description: Advanced Next.js 16+ API rate limiting with sliding window algorithms, token bucket patterns, per-user/IP throttling, and DDoS mitigation. Use when implementing subscription-based rate limiting, protecting serverless APIs, or preventing abuse with tiered limits and proxy.ts integration.
version: "2.0"
verificado: 2026-03-20
next_version: "16.1.7"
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
| Response bodies | `NextResponse.json(...)` OK | **PROHIBIDO** — solo redirect/rewrite/headers |
| Matcher config | Igual | Igual |
| Rate limit 429 | Desde middleware | **Desde Route Handler** |

### Limitacion Critica: `proxy.ts` NO puede retornar response bodies

**`proxy.ts` solo puede**: rewrite, redirect, y modificar headers. **No puede** devolver `NextResponse.json(...)`.

Esto cambia el patron de rate limiting: la respuesta 429 debe generarse en el **Route Handler**, no en `proxy.ts`.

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

**Migración**: Ejecutar codemod oficial: `npx @next/codemod@canary middleware-to-proxy .`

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

**Token Bucket for Burst**: Use token bucket algorithm for APIs that need burst tolerance

```typescript
// lib/token-bucket.ts
interface TokenBucket {
  capacity: number
  tokens: number
  refillRate: number // tokens per second
  lastRefill: number
}

export class TokenBucketLimiter {
  private buckets = new Map<string, TokenBucket>()

  async consume(key: string, tokens = 1, capacity = 100, refillRate = 10): Promise<boolean> {
    const now = Date.now()
    let bucket = this.buckets.get(key)

    if (!bucket) {
      bucket = { capacity, tokens: capacity, refillRate, lastRefill: now }
      this.buckets.set(key, bucket)
    }

    // Refill tokens based on time passed
    const timePassed = (now - bucket.lastRefill) / 1000
    bucket.tokens = Math.min(capacity, bucket.tokens + (timePassed * refillRate))
    bucket.lastRefill = now

    if (bucket.tokens >= tokens) {
      bucket.tokens -= tokens
      return true
    }

    return false
  }
}
```

**Sliding Window Precision**: Implement sliding window counters for accurate rate limiting

```typescript
// lib/sliding-window.ts
export class SlidingWindowLimiter {
  private windows = new Map<string, { count: number; window: number }[]>()

  async checkLimit(
    key: string,
    limit: number,
    windowMs: number,
    precision = 60 // sub-windows
  ): Promise<{ allowed: boolean; resetTime: number }> {
    const now = Date.now()
    const windowSize = windowMs / precision
    const currentWindow = Math.floor(now / windowSize)

    if (!this.windows.has(key)) {
      this.windows.set(key, [])
    }

    const windows = this.windows.get(key)!

    // Remove expired windows
    const cutoff = currentWindow - precision
    const activeWindows = windows.filter(w => w.window > cutoff)

    // Count requests in sliding window
    const totalCount = activeWindows.reduce((sum, w) => sum + w.count, 0)

    if (totalCount >= limit) {
      const oldestWindow = Math.min(...activeWindows.map(w => w.window))
      const resetTime = (oldestWindow + precision + 1) * windowSize
      return { allowed: false, resetTime }
    }

    // Add/update current window
    const existing = activeWindows.find(w => w.window === currentWindow)
    if (existing) {
      existing.count++
    } else {
      activeWindows.push({ count: 1, window: currentWindow })
    }

    this.windows.set(key, activeWindows)
    return { allowed: true, resetTime: (currentWindow + precision) * windowSize }
  }
}
```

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

// Uso en proxy.ts
export async function proxy(request: NextRequest) {
  const ip = ipAddress(request) ?? '127.0.0.1'
  const { success, limit, remaining, reset } = await ratelimit.limit(ip)

  if (!success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      {
        status: 429,
        headers: {
          'X-RateLimit-Limit': limit.toString(),
          'X-RateLimit-Remaining': remaining.toString(),
          'X-RateLimit-Reset': reset.toString(),
          'Retry-After': Math.ceil((reset - Date.now()) / 1000).toString(),
        }
      }
    )
  }
  return NextResponse.next()
}
```

### Tiered Rate Limits by Subscription

```typescript
// lib/rate-limit.ts
interface RateLimitTier {
  requestsPerHour: number
  burstCapacity: number
  name: string
}

const RATE_LIMIT_TIERS: Record<string, RateLimitTier> = {
  free: { requestsPerHour: 100, burstCapacity: 10, name: 'Free' },
  pro: { requestsPerHour: 1000, burstCapacity: 50, name: 'Pro' },
  enterprise: { requestsPerHour: 10000, burstCapacity: 200, name: 'Enterprise' }
}

export async function checkRateLimit({ key, request }: {
  key: string
  request: NextRequest
}) {
  const userTier = request.headers.get('x-user-tier') || 'free'
  const tier = RATE_LIMIT_TIERS[userTier] || RATE_LIMIT_TIERS.free

  const slidingWindow = new SlidingWindowLimiter()
  const tokenBucket = new TokenBucketLimiter()

  // Check sliding window (per hour)
  const windowResult = await slidingWindow.checkLimit(
    `${key}:hour`,
    tier.requestsPerHour,
    60 * 60 * 1000
  )

  // Check token bucket (burst)
  const burstAllowed = await tokenBucket.consume(
    `${key}:burst`,
    1,
    tier.burstCapacity,
    tier.burstCapacity / 60 // refill per minute
  )

  const rateLimited = !windowResult.allowed || !burstAllowed

  return {
    rateLimited,
    resetTime: windowResult.resetTime,
    tier: tier.name
  }
}
```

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

## Common Mistakes

- **`NextResponse.json()` en `proxy.ts`**: En Next.js 16+, `proxy.ts` no puede retornar response bodies. Pasar via headers y responder desde el Route Handler.
- **Memory leaks in serverless**: Clean up expired rate limit data to prevent memory bloat. En Next.js 16+ (Node.js runtime) esto es menos problemático pero sigue aplicando
- **Missing IP forwarding**: Always check `x-forwarded-for` header for real client IP behind proxies. Preferir `ipAddress()` de `@vercel/functions` en Vercel
- **Inconsistent user identification**: Use stable user IDs from JWT tokens, not session cookies
- **No proteger Server Actions**: Son endpoints HTTP publicos, necesitan rate limiting igual que API routes (ver patron `rateLimitAction`)
- **Usar `middleware.ts` en Next.js 16+**: Renombrar a `proxy.ts` y exportar `proxy()`. Codemod: `npx @next/codemod@canary middleware-to-proxy .`
- **Seguridad exclusiva en `proxy.ts`**: Post CVE-2025-29927, nunca depender solo de `proxy.ts` para auth/rate-limiting. Siempre tener fallback en Route Handlers.
- **Missing burst protection**: Sliding windows alone allow sudden spikes — combine with token buckets
- **In-memory en produccion distribuida**: Usar Redis/Upstash cuando hay multiples instancias. In-memory solo para desarrollo o single-instance
