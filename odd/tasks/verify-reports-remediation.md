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

- [x] T1 — Re-verificar los hallazgos contra el código actual. Evidencia: matchmaking (GRACE_PERIOD, queue-keys, Lua, pub/sub), `metrics.ts` (prefijo + buckets), `createRedisSagaEngine` y `pLimit` ya existían; `notifyPlayers` ya serializa una vez. Route: inline. S1,S3.
- [x] T2 — Alinear `rules.yaml`/`SKILL.md` con la implementación real (22 archivos, 20 reglas retargeteadas). Commit `43b03c68`. S1,S3.
- [x] T3 — Eliminar `useCallback` manual en `LiveActivityFeed` (React Compiler). Commit `62db8540`. S3.
- [x] T4 — `RnsAddressInput` con debounce 300 ms, cancelación de resolución obsoleta, estados y a11y; constantes RNS unificadas en `shared/lib/rns.ts`. Commit `62db8540`. S1,S3,S4,S6.
- [x] T5 — Paginación keyset con cursor opaco (base64url), sin duplicados/huecos al insertar en cabeza. Commit `62db8540`. S1,S3,S4,S6.
- [x] T6 — Preload LCP: **N/A con evidencia** — el LCP del hero es texto (`HeroSection.tsx:31-38`), la fuente ya la precarga `next/font`; no hay imagen que precargar. S3.
- [x] T7 — Cliente web de rate-limit contra el worker (HMAC, timeout 1 s, fail-open, fallback in-memory). Commit `adb8e573`. S10.
- [x] T8 — Gateway `/internal/rate-limit`: GCRA atómico en Lua, HMAC-SHA256, cap de body 4 KB, fail-open con métrica, 404 si no hay secreto. Commits `f7b57246`, `c71e3a98`. S10,S4.
- [x] T9 — Persistencia de saga en Redis con TTL 24 h y persist best-effort (nunca aborta el flujo de fondos). Commit `cc6de8e0`. S1,S3,S4.
- [x] T10 — Broadcast ya serializaba una vez (verificado); heartbeat con `close(4004)` + terminate forzado a 1 s. Commit `3c1de58b`. S1,S3,S4.
- [ ] T11 — Recuperación de VRF pendientes vía `readContract` en el path de recovery. **Pendiente** (no ejecutado en esta sesión). S1,S3,S4.
- [ ] T12 — Tests del worker con `as any` tipados. **Pendiente**. S1,S6.
- [x] T13 — Gates: `check:rules:gate` (changed 20, stale-changed 0), `validate:skills` OK, `skill-sync --check` OK, `check:env-sync` PASS, worker 2939 tests, web 2245 tests, type-check limpio en ambos. S6.
- [ ] T14 — Revisión nativa del candidato de mayor riesgo. S4,S8.
- [ ] T15 — Deuda real restante (fuera de esta sesión): singleflight de caché, capa bridge de eventos, `bigintReplacer` central, cadena `error.cause`, `z.looseObject`, `'use cache'` en landing, k6 + aserción LCP en Lighthouse, test tags de Vitest, `noConsole` en Biome, `parallel` en cucumber, analytics de juego, feed de actividad por evento, split de los 4 archivos >400 líneas, contract tests Zod, factories de test.

## Log

- **L1** — "Con los PR mergeados, ahora quiero que revises todos los verify-reports de .pi/automations/verify-reports. Allí residen todos los .md de las verificaciones. Quiero que implementes todos los NOT_IMPL, y que resuelvas todos los DRIFT y VIOLATION. Lo único que debes excluir son cuestiones de herramientas externas. Lo que sea aplicable en código, es lo que debes hacer. Contexto: CryptoDuels es una plataforma web3 profesional, un proyecto serio y de largo plazo, el proyecto de mi vida; todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo, y aunque la previsión inicial es suave con pocos jugadores, el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos gracias a un trabajo excepcional de ingeniería, por lo que debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí. Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy, y aplica tanto estándares del gaming clásico como del gaming web3. Tienes acceso a búsqueda web, así que puedes buscar en internet lo que quieras, priorizando siempre la documentación oficial sobre cualquier otra fuente. Antes de responder, haz una autocrítica de tu solución buscando errores, vulnerabilidades y casos límite; incluye tests automatizados para cada feature (unitarios, de integración y E2E/golden tests cuando aplique) con instrucciones para ejecutarlos; lista los casos de uso y casos límite cubiertos, priorizados por riesgo, junto con los que quedan fuera; y cierra indicando las decisiones clave con sus trade-offs, los riesgos de seguridad y qué falta para llegar a producción. Si falta información crítica (stack, cadena, presupuesto), pregunta antes de asumir, y si existen varias alternativas válidas, compáralas brevemente y recomienda una."
- **L2** — Decisión rate-limit: proxy al worker con Redis propio (S10). Decisión observabilidad: mantener `/metricsz` + contrato de scrape (S11).
- **L3** — Re-verificación: varios NOT_IMPL del worker ya estaban implementados; sus reports eran reglas desalineadas o implementaciones parciales, no ausencias.
- **L4** — Defectos encontrados al revisar lo entregado y corregidos: el "HMAC" era un hash de prefijo (no HMAC), el GCRA permitía `limit+1` y dejaba `limit−1` cupos tras inactividad, el body se leía sin cap antes de autenticar, el terminate forzado del heartbeat nunca disparaba (guard `OPEN/CONNECTING` en vez de `!= CLOSED`), el persist de saga sí abortaba el flujo, y el test de tolerancia a fallo pasaba por la razón equivocada. Todos con test de regresión.
- **L5** — Violación real de Sileo: existían DOS wrappers (`notify.ts` y `toast.ts`) con APIs distintas; consolidados en `toast.ts` con política FIFO (descartar el más antiguo, nunca `clear()` de todo el stack).
- **L6** — Incidente: los primeros cambios de reglas se perdieron del árbol por un comando git destructivo de un worker; rehechos con prohibición explícita y `git status` como prueba.
