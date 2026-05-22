# Security Patch — Next.js 16.2.6 (mayo 2026)

**13 advisories** en un solo release coordinado (7 High, 4 Moderate, 2 Low).

| Severidad  | Descripcion resumida                                                            |
|------------|---------------------------------------------------------------------------------|
| Critical   | SSRF via WebSocket upgrade (solo self-hosted)                                   |
| High       | Dynamic route param injection / middleware bypass                               |
| High       | App Router segment-prefetch middleware bypass                                   |
| High       | Pages Router i18n default-locale path bypass                                    |
| High       | DoS en React Server Components                                                  |
| High       | SSRF adicional en Image Optimization API                                        |
| High       | RSC cache poisoning                                                             |
| Moderate   | XSS en apps con CSP nonces                                                      |
| Moderate   | Image Optimization API DoS                                                      |
| Moderate   | (adicional — ver advisory list oficial)                                          |
| Low        | (2 advisories de baja severidad)                                                |

> Fuente oficial: https://nextjs.org/blog/next-16-2 y https://github.com/vercel/next.js/security/advisories
> Los CVE IDs exactos no han sido verificados de forma independiente — consultar el advisory list oficial para confirmacion.

**Accion inmediata**: `pnpm --filter web add next@16.2.6` y verificar que `react-server-dom-*` sea 19.2.6.
Versiones anteriores de 16.x **no reciben backport** de estos fixes.
