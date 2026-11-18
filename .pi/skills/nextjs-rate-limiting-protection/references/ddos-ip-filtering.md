# DDoS Protection: IP Filtering in proxy.ts

> Patrón adicional (NO sustituto del rate limiting en Route Handler / DAL).
> Desde CVE-2025-29927 y el May 2026 security release, `proxy.ts` es defensa-en-profundidad, NO la frontera de seguridad principal.

## IP Filtering y Geo-blocking

```typescript
// proxy.ts (filtros adicionales — ejecutar ANTES del rate limit en Route Handler)
import { geolocation, ipAddress } from '@vercel/functions'
import { NextRequest, NextResponse } from 'next/server'

const SUSPICIOUS_PATTERNS = {
  maxRequestsPerSecond: 10,
  suspiciousUserAgents: ['scanner', 'crawler', 'bot'],
  blockedCountries: ['XX'], // ISO country codes — ajustar según compliance
}

export async function proxy(request: NextRequest) {
  const ip = ipAddress(request)
  const geo = geolocation(request)
  const userAgent = request.headers.get('user-agent') || ''

  // Bloquear países por regulación o patrones de abuso
  if (SUSPICIOUS_PATTERNS.blockedCountries.includes(geo.country || '')) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })
  }

  // Bloquear user agents de scanners conocidos
  const isSuspiciousUA = SUSPICIOUS_PATTERNS.suspiciousUserAgents.some(
    (pattern) => userAgent.toLowerCase().includes(pattern),
  )
  if (isSuspiciousUA) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })
  }

  // Los checks de rate limit (429) van en el Route Handler, no aquí
  return NextResponse.next()
}
```

## Notas

- `geolocation()` e `ipAddress()` son de `@vercel/functions` — solo disponibles en Vercel.
- El geo-blocking en proxy.ts es apropiado (es una decisión de routing, no de seguridad de datos).
- El bloqueo de body-stream DoS se hace con `experimental.proxyClientMaxBodySize` en `next.config.mjs` — no con código en proxy.ts. Ojo con el anidamiento: va bajo `experimental`, y al exceder el límite Next.js bufferea solo los primeros N bytes, loguea un warning y **sigue procesando** la request ([docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize)).
- Para bloqueos declarativos sin código: usar Vercel WAF custom rules (más eficiente, sin redeploy).
