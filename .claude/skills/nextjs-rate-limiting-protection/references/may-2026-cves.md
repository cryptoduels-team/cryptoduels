# May 2026 Next.js Security Release — CVEs relevantes para rate limiting

> Parche coordinado publicado el 6 de mayo de 2026. **Versiones mínimas requeridas: Next.js 16.2.6 / 15.5.18.**

## CVEs con impacto directo en la arquitectura de rate limiting

### CVE-2026-44574 — Dynamic-route path bypass
Un atacante inyecta parámetros de query manipulados que alteran el valor de segmentos dinámicos de la ruta. El middleware/proxy ve una ruta diferente a la que realmente se renderiza en el backend — blind spot efectivo. **Lección**: rate limiting en `proxy.ts` por path puede ser engañado; el Route Handler es la única frontera fiable.

### CVE-2026-44573 — Pages Router i18n bypass via `_next/data`
Peticiones a `/_next/data/<buildId>/<page>.json` sin locale bypasean el middleware por completo en proyectos con i18n configurado. CryptoDuels usa App Router, no afecta directamente, pero confirma que `proxy.ts` NO es frontera de seguridad.

### CVE-2026-23870 — React Flight DoS (Server Function deserialization)
Una petición HTTP especialmente diseñada a cualquier endpoint de Server Action/Server Function provoca uso excesivo de CPU durante la deserialización del protocolo React "Flight". **El rate limiter se ejecuta DESPUÉS de la deserialización** — no puede mitigar este vector. Única mitigación real: `bodySizeLimit` en `next.config.mjs` + capa de plataforma (Vercel/nginx). Afecta Next.js 13.x–16.x + React 19.x.

### CVE-2026-44578 — SSRF via WebSocket proxy
`proxy.ts` no valida correctamente `X-Forwarded-Host` en handshakes WebSocket (`Connection: Upgrade`). El servidor puede ser inducido a hacer requests internos. Deployments en Vercel no afectados. Self-hosted: bloquear WebSocket upgrades en el reverse proxy. Tangencial al rate limiting pero refuerza "proxy.ts no es frontera de seguridad".

### GHSA-26hh-7cqf-hhc6 — Turbopack incomplete fix (7 mayo 2026)
El fix para el bypass de App Router segment-prefetch fue incompleto para usuarios de Turbopack (no aplicaba a `middleware.ts` con Turbopack activo). Si usas Turbopack, la versión mínima sigue siendo 16.2.6.

## Versiones mínimas requeridas

| Branch | Versión mínima |
|--------|----------------|
| Next.js 16.x | **16.2.6** |
| Next.js 15.x | **15.5.18** |
| Next.js 13/14 | No hay parche — migrar a 15.x o 16.x |
| React 19 (RSC) | **19.0.6 / 19.1.7 / 19.2.6** (según bundler) |

## Takeaways para CryptoDuels

1. Rate limiting en `proxy.ts` puede ser bypaseado estructuralmente — Route Handler / DAL es la única frontera real (CVE-2026-44574).
2. `bodySizeLimit` en Server Actions no es opcional — CVE-2026-23870 confirma que la deserialización React Flight es vectorizable antes de que corra el rate limiter.
3. Vercel deployment de CryptoDuels: SSRF WebSocket (CVE-2026-44578) no aplica.
4. Si CryptoDuels usa Turbopack en dev: verificar que la versión sea ≥ 16.2.6.

## Fuentes

- [Vercel changelog — Next.js May 2026 security release](https://vercel.com/changelog/next-js-may-2026-security-release)
- [Netlify changelog — React/Next.js vulnerabilities](https://www.netlify.com/changelog/2026-05-08-react-nextjs-security-vulnerabilities/)
- [Cloudflare — WAF mitigations for React/Next.js](https://developers.cloudflare.com/changelog/post/2026-05-06-react-nextjs-vulnerabilities/)
- [CyberSecurityNews — Multiple Critical Vulnerabilities](https://cybersecuritynews.com/next-js-react-server-vulnerabilities/)
- [Haposoft — Next.js 13 new security vulnerabilities](https://haposoft.com/en/blog/tech-insight/nextjs-may-2026-security-patch)
