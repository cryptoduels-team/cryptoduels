# DDoS IP Filtering & Platform Defense-in-Depth

## Defense-in-depth: capa de plataforma (Vercel)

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
  const { rateLimited } = await checkRateLimit('per-player-deposit', {
    request,
    rateLimitKey: playerAddress,
  })
  if (!rateLimited) return null
  return new Response('Demasiadas peticiones', {
    status: 429,
    headers: { 'Retry-After': '60' },
  })
}
```

> **Body-stream DoS (Oct 2025, fixed en 15.5.5 / 16.0.0)**: el bug en `cloneBodyStream` permite a un atacante mandar un stream infinito y agotar la memoria del server **antes** de que el rate limiter corra. Mitigacion correcta: reverse proxy con `client_max_body_size` (nginx default 1MB), o estar en Vercel/Cloudflare delante. CryptoDuels (Vercel) esta cubierto por defecto.

```javascript
// next.config.mjs — limitar body de Server Actions
export default {
  experimental: {
    serverActions: {
      bodySizeLimit: '256kb',
      allowedOrigins: ['cryptoduels.com'],
    },
  },
}
```

## Patrón DAL (Data Access Layer)

El patrón DAL centraliza auth, authz, y rate limiting en un módulo `server-only`.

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

// Uso en Server Action
'use server'
import { requireRateLimit } from '@/lib/dal/rate-limit'
import { siweChallengeLimiter } from '@/lib/rate-limits'

export async function requestSiweChallenge(address: string) {
  await requireRateLimit(siweChallengeLimiter, address)
}
```

## bodySizeLimit en Route Handlers (Next.js 16.3+)

Nueva opcion en `RequestInit` para limitar el size del body directamente desde el handler. Previene DoS de body-stream a nivel handler cuando no se puede depender de `@upstash/ratelimit` (se ejecuta despues de `cloneBodyStream`).

```typescript
// Route Handler bodySizeLimit (16.3+)
export async function POST(request: Request) {
  // 1MB body limit en handler
  if (request.body) {
    const reader = request.body.getReader()
    let totalBytes = 0
    const maxBytes = 1 * 1024 * 1024 // 1MB
    
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value?.length ?? 0
      if (totalBytes > maxBytes) {
        throw new Error('Body too large')
      }
    }
  }
  // ... rest of handler
}
```