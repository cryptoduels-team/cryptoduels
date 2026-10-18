# Verify-reports remediation (2026-10-18)

Cierra los hallazgos de `.pi/automations/verify-reports/*.md` (10 reports, 2026-10-06/12/13) implementando NOT_IMPL aplicables, y resolviendo DRIFT/VIOLATION con evidencia de código.

## Specs

- **S1** — "Quiero que implementes todos los NOT_IMPL, y que resuelvas todos los DRIFT y VIOLATION."
- **S2** — "Lo único que debes excluir son cuestiones de herramientas externas." (Semgrep Pro, Socket, Medusa, OZ Monitor, CertiK, Aderyn MCP, Lighthouse/k6 como servicios, bumps de dependencias de terceros.)
- **S3** — "Lo que sea aplicable en código, es lo que debes hacer."
- **S4** — Calidad de producción, no prototipo: diseño para miles de concurrentes y decenas de miles de DAU.
- **S5** — Versiones y prácticas vigentes 2026; nada deprecado ni legacy.
- **S6** — Tests automatizados por feature (unitarios, integración, E2E/golden cuando aplique) con instrucciones de ejecución.
- **S7** — Listar casos de uso y casos límite cubiertos por riesgo, y los que quedan fuera.
- **S8** — Cierre con decisiones clave y trade-offs, riesgos de seguridad y qué falta para producción.
- **S9** — Preguntar antes de asumir si falta información crítica.
- **S10** — Decisión del director (2026-10-18): rate limiting distribuido de `apps/web` **por proxy al worker** (Redis/Lua propios, sin vendor nuevo).
- **S11** — Decisión del director (2026-10-18): observabilidad **in-process** (`/metricsz`), con contrato de scrape documentado y testeado; sin backend externo.

## Tasks

- [ ] T1 — Re-verificar los ~50 hallazgos contra el código actual (los reports son de hace días y varios ya están implementados). Route: inline. S1,S3.
- [ ] T2 — Alinear `rules.yaml`/`SKILL.md` de los grupos security, blockchain, games, patterns, testing, frontend, devops con la implementación real (falsos positivos documentados por los propios reports). Route: worker. S1,S3.
- [ ] T3 — `apps/web`: eliminar `useCallback` manual en `LiveActivityFeed` (React Compiler). Route: inline. S3.
- [ ] T4 — `apps/web`: `RnsAddressInput` con resolución `.ron`→address, debounce y accesibilidad. Route: worker. S1,S3,S4,S6.
- [ ] T5 — `apps/web`: paginación keyset (cursor opaco) en historial de duelos. Route: worker. S1,S3,S4,S6.
- [ ] T6 — `apps/web`: preload del recurso LCP en landing. Route: worker. S1,S3,S4.
- [ ] T7 — `apps/web`: cliente de rate-limit contra el worker, con degradación fail-open documentada. Route: worker. S1,S10.
- [ ] T8 — `apps/worker`: gateway interno `/internal/rate-limit` (HMAC, GCRA sobre Redis). Route: worker. S10,S4.
- [ ] T9 — `apps/worker`: persistencia de saga en Redis + TTL 24h en el flujo create-duel. Route: worker. S1,S3,S4.
- [ ] T10 — `apps/worker`: serializar el frame de broadcast una sola vez; heartbeat con close code 4008. Route: worker. S1,S3,S4.
- [ ] T11 — `apps/worker`: recuperación de VRF pendientes vía `readContract` en el path de recovery. Route: worker. S1,S3,S4.
- [ ] T12 — `apps/worker`: tests con `as any` tipados (deuda de testing). Route: worker. S1,S6.
- [ ] T13 — Gates: `check:rules:gate`, `validate:skills`, `skill-sync --check`, suites worker/web. Route: inline. S6.
- [ ] T14 — Revisión nativa del candidato de mayor riesgo. Route: inline. S4,S8.

## Log

- **L1** — "Con los PR mergeados, ahora quiero que revises todos los verify-reports de .pi/automations/verify-reports. Allí residen todos los .md de las verificaciones. Quiero que implementes todos los NOT_IMPL, y que resuelvas todos los DRIFT y VIOLATION. Lo único que debes excluir son cuestiones de herramientas externas. Lo que sea aplicable en código, es lo que debes hacer. Contexto: CryptoDuels es una plataforma web3 profesional, un proyecto serio y de largo plazo, el proyecto de mi vida; todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo, y aunque la previsión inicial es suave con pocos jugadores, el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos gracias a un trabajo excepcional de ingeniería, por lo que debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí. Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy, y aplica tanto estándares del gaming clásico como del gaming web3. Tienes acceso a búsqueda web, así que puedes buscar en internet lo que quieras, priorizando siempre la documentación oficial sobre cualquier otra fuente. Antes de responder, haz una autocrítica de tu solución buscando errores, vulnerabilidades y casos límite; incluye tests automatizados para cada feature (unitarios, de integración y E2E/golden tests cuando aplique) con instrucciones para ejecutarlos; lista los casos de uso y casos límite cubiertos, priorizados por riesgo, junto con los que quedan fuera; y cierra indicando las decisiones clave con sus trade-offs, los riesgos de seguridad y qué falta para llegar a producción. Si falta información crítica (stack, cadena, presupuesto), pregunta antes de asumir, y si existen varias alternativas válidas, compáralas brevemente y recomienda una."
- **L2** — Decisión rate-limit: proxy al worker con Redis propio (S10). Decisión observabilidad: mantener `/metricsz` + contrato de scrape (S11).
- **L3** — Re-verificación: matchmaking (GRACE_PERIOD, queue-keys, Lua, pub/sub), `metrics.ts` (prefijo + buckets), `createRedisSagaEngine`, `pLimit` (chess queue) ya existen; sus NOT_IMPL son reglas desalineadas o implementaciones parciales, no ausencias.
