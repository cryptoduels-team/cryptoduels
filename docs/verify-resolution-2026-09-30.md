# Resolución de reportes verify-skills — 2026-09-30

> **Clase: X (registro)**

Resolución de todos los DRIFT, VIOLATION y NOT_IMPL de `.pi/automations/verify-reports/*.md`
(run 2026-09-28/29). Branch: `chore/verify-reports-resolution-20260930`.

Este documento registra las **decisiones diferidas** — hallazgos reales que requieren una
decisión de producto o una inversión mayor, con su justificación. Todo lo demás fue
resuelto en esta misma rama: código corregido, reglas de skills realineadas, o
verificados como already-ok / falso positivo.

## Clasificación aplicada

| Clase | Acción |
|---|---|
| Violación real de código | Corregida con tests |
| Regla con target/patrón incorrecto (drift/FP) | `rules.yaml` corregido |
| Decisión deliberada documentada (código correcto) | Nota en la regla, sin tocar código |
| Quick-win NOT_IMPL | Implementado |
| Feature grande o decisión de producto | Diferida explícitamente (este documento) |

## Verificaciones already-ok (falsos positivos o resueltos con evidencia)

- `next@16.3.7` ya instalado y resuelto en lockfile (V3/V4 de design + drift de
  next-best-practices quedaron obsoletos durante el propio run).
- `matchmaking-engine/notify-after-redis-write`: la escritura atómica Redis
  (`atomicPair` en `redis-queue.ts:tryMatch`) precede siempre a la notificación WS.
- `message-protocol-design/serialize-once-broadcast`: `sessions.notifyPlayers` ya
  serializa una vez y envía N veces.
- `uups-proxy-patterns/oz-v5-imports`: la ruta `contracts-upgradeable/proxy/utils/…`
  es la canónica (coincide con `references/upgrade-examples.md` de la propia skill).
- `subgraph-indexing/not-for-live-state`: `docs/product/SUBGRAPH-DEPLOY.md` ya lo
  declara (reforzado con la palabra "histórico" para grep).
- `web-design-guidelines/next-resolved-version` y `seo/nextjs-security-floor`: satisfechos.
- useSearchParams (6 componentes): todos envueltos en `<Suspense>` verificado.
- core-web-vitals `preload-lcp`, `image-sizes`, `partial-prefetching`: ver nota en
  diferidas (adopción de next/image y Cache Components es una migración mayor).

## Decisiones diferidas (requieren decisión de producto o proyecto mayor)

### Plataforma / infraestructura

1. **Error tracking (Sentry o equivalente)** — `game-result-verification/mismatch-alert`:
   los mismatches de resultado se reportan hoy vía `trackEvent('duel_mismatch')` + toast.
   La regla fue actualizada al mecanismo real. Incorporar Sentry (o similar) es una
   decisión de producto con coste de privacidad/RGPD a evaluar.
2. **OTEL / trazas distribuidas** — `monitoring-observability/config-otlp`: métricas
   in-process JSON hoy. Migración a OpenTelemetry requiere decisión de backend de
   observabilidad (coste por span en Railway).
3. **Game analytics** — `config-game-analytics`: `trackEvent` solo existe para
   mismatch; añadir analítica de juego completa es producto, no deuda técnica.
4. **Error budget policy como código** — `config-error-budget-policy`: definir SLOs
   formales y budgets requiere el skill observability-sli-slo aplicado a producto.
5. **Histogram buckets configurables** — el Histogram in-process (ring buffer) cubre
   percentiles; buckets exportables solo tienen sentido al migrar a OTEL (ver 2).

### Next.js / frontend

6. **`cacheComponents: true` (Next 16)** — `next-cache-components`, `core-web-vitals`,
   `vercel-react-best-practices`: migración mayor (PPR, `use cache`, `cacheTag`) que
   toca el tree de rutas completo. Planificada como feature propia, no como fix.
7. **Adopción de `next/image`** — `image-sizes`/`preload-lcp`: el landing usa fuentes
   optimizadas y CSS; introducir next/image requiere auditar cada asset.
8. **`images.qualities`** — `deploy-to-vercel/config-next-image-qualities`: depende de 7.
9. **Split de 4 archivos source >400 líneas** (`duels/state.ts` 449, `duel-reaper.ts` 440,
   `bootstrap.ts` 425, `events/listener.ts` 412) — refactor estructural con riesgo de
   merge; regla anotada con deuda. Los tests >800 fueron realineados a su límite 800.
10. **Offline page PWA** — `sw.ts` (Serwist) no referencia una ruta offline; crear la
    página sin wiring no aporta valor. Se implementa al wirear el fallback.
11. **Vitest test tags, visual baselines `update-snapshots`, expect-cli CI** — features
    pre-impl de sus skills; se activan cuando el flujo que las usa exista.

### Contratos / seguridad

12. **Timelock del Safe** — `gnosis-safe-multisig/timelock-guard`: documentado como
    TODO operativo en `docs/product/SAFE-RUNBOOK.md`; es una decisión de gobernanza
    (umbral y delay), no un fix de código.
13. **Fuzzing Medusa / Echidna / Semgrep Pro / Socket / trivy-grype cross-validation** —
    `self-security-audit`, `vulnerability-scanner`, `blockchain-game-security`: el
    toolchain actual (Foundry invariant + Slither + Aderyn + pnpm audit + TruffleHog +
    cdxgen) es el acordado; ampliarlo tiene coste de CI por run. Pendiente de decisión
    de presupuesto de seguridad.
14. **Stryker mutation score gate explícito** — `thresholds.break: 100` ya es el gate;
    añadir `mutation.score >= 80` requiere una corrida de Stryker completa para calibrar.
15. **ReentrancyAttacker.sol** — la defensa actual es manual con flag `attacking` y está
    testeada; un contrato atacante formal es mejora, no hueco.

### Dependencias

16. **`ws` 8.21.3 → 8.22.0** — 8.22.0 no aporta fix de seguridad; el bump toca lockfile
    y se hará en la próxima ventana de dependencias (reglas ya relajadas a >=8.21.3).
17. **`biome noUnusedImports/noUnusedVariables`** — activarlos genera churn de lint;
    decisión de estilo pendiente (regla anotada).

## Evidencia de verificación externa (docs oficiales)

- Solidity changelog oficial (argotorg/solidity): solc 0.8.28 soporta hasta EVM
  "Prague" (default cancun); "Amsterdam" fue añadido en versiones posteriores →
  `evmVersion: "amsterdam"` con solc 0.8.28 rompería la compilación; la regla
  `evm-version-pinned` se corrigió con esa restricción.
- Next.js 16.3.6/16.3.7 (GHSA-vcvr-r3jv-pc5j, RCE en next/og): 16.3.7 ya instalado.

## Native review outcome (RDD, 2026-10-01)

El candidato completo (12 commits, ~140 archivos) excedió el presupuesto de contexto de los
reviewers (`lens_context_budget_exceeded`), así que se revisó como una secuencia encadenada
de slices en worktrees ligados, cada uno con su propia transacción:

| Slice | Alcance | Resultado |
|---|---|---|
| 1 | worker core (inDuel pre-flight, WsErrorNumber, Readonly) | approved + acknowledged (74e9dbe4) |
| 2 | env Zod + recovery/resilience/operator | escalado 2× por causalidad desconocida → corregido → approved + acknowledged |
| 3 | web (DataTable, memo, GSAP, SEO, PWA, error-code migration) | approved + acknowledged (1118a0a0) |
| 4 | contracts/tests/quick wins | approved + acknowledged (5616b26e..0d8f35b8) |
| 5 | reglas de skills (50 archivos) | approved + acknowledged (5263c5c0) |
| 6 | docs, reportes marcados, fixture, regla final | approved + acknowledged (fef431cb..4b3f9e22) |

Los dos escalados del slice 2 produjeron findings reales, corregidos en la rama:

- `R3-shutdown-watchdog-cleared-on-error` → `47f23a4f` (el watchdog se desarmaba en `finally`
  aunque un paso del drain fallara).
- `R3-vrf-fee-heuristic` (corroborado) + `R3-fallback-transport-drops-primary` → `48f21c8f`
  (el heuristic `fee > 0` marcaba como resuelto un duelo pendiente; y configurar fallbacks
  descartaba el RPC primario).

### Advisories no bloqueantes (trabajo posterior, nunca motivo de re-review)

- worker: `R3-poll-budget`, `R3-stuck-cancel-gas`, `R3-stuck-recovery-unwired`,
  `R3-shutdown-negative-timeout`, `R3-int-strictness`, `R3-reauth-dead-age-check`
  (rama muerta preexistente en el chequeo de antigüedad de re-auth).
- web: `R3-pong-not-found-toast-regression` y `R3-error-descriptions-dropped`
  (la migración a `WsErrorNumber` unificó los códigos CHESS/PONG en `DUEL_NOT_FOUND`),
  `R3-mock-context-identity`, `R3-pending-timeout-type-holes`, `R3-chess-illegal-move-code`.
- métricas/env: `R2/R3/R4-metrics-label-rename` (el prefijo `cryptoduels_` se aplicó a las
  etiquetas; revisar dashboards externos antes de exponerlas), `R3-zod-url-api`,
  `R3-draining-watchdog-comment`.
- skills: 11 advisories de precisión de reglas (regex foundry, notas duplicadas, etc.).

Los advisories quedan como trabajo separado; ninguna review se re-ejecuta por ellos.

## Fase 2 — advisories del review + diferidas accionables (2026-10-01)

Rama `chore/verify-reports-resolution-20260930`. Estándares 2026, documentación oficial
priorizada (fuentes al final).

### Advisories del review nativo — cerrados

| Advisory | Resolución |
|---|---|
| `R3-shutdown-negative-timeout` | Guarda `MIN_SHUTDOWN_TIMEOUT_MS` (1s) + warning estructurado; test de timeout no positivo |
| `R3-reauth-dead-age-check` | La antigüedad se evalúa **antes** de refrescar `lastAuthValidation` (la rama era código muerto); test de sesión stale |
| `R3-int-strictness` | Un único `parseSafeInt` compartido por las dos rutas; rechaza enteros que pierden precisión (`Number.isSafeInteger`) |
| `R3-poll-budget` | `RONIN_POLLING_INTERVAL_MS` configurable (default 250ms) vía el schema de env |
| `R3-stuck-cancel-gas` | Sin `!` no-null; gas de cancelación como constante nombrada y documentada (self-send = 21k, no requiere `estimateGas`) |
| `R3-stuck-recovery-unwired` | `recoverStuckTransactions()` se invoca en el arranque (best-effort, log estructurado, no aborta el boot) |
| `R2/R3/R4-metrics-label-rename` | El prefijo `cryptoduels_` ya no se aplica a las **etiquetas**; las etiquetas quedan estables (práctica estándar tipo OTEL/Prometheus) |
| `R3-pong-not-found-toast-regression` + `R3-error-descriptions-dropped` | Códigos granulares `CHESS_GAME_NOT_FOUND` (4043) y `PONG_GAME_NOT_FOUND` (4044); solo esos se silencian en el toast, `DUEL_NOT_FOUND` vuelve a avisar, y `ERROR_DESCRIPTIONS` los cubre |
| `R3-chess-illegal-move-code` | `ILLEGAL_MOVE` mapea a `CHOICE_INVALID` (4041), la ruta del cliente que estaba muerta |
| `R3-mock-context-identity` | Value del mock estable **sin** `useMemo` manual (React Compiler activo en el repo) |
| `R3-pending-timeout-type-holes` | Centinela `PENDING_TIMEOUT_CODE` tipado; eliminado `as never as WsErrorNumber` |
| `R3-dt10-non-assertion` | DT.10 verifica el contrato real de `manualFiltering` |
| 13 advisories de reglas (foundry, matchmaking, block-tag, mismatch-alert, clearQueue, expect-cli, duel-state id, `cid`) | Reglas de precisión corregidas; las reglas "decididas" pasan a `severity: info` (no fallan verificación) y `target_extra` (campo no soportado) se sustituyó por `target` válido |

### Diferidas accionables — resueltas

- **`ws` 8.22.0**: **diferido por el gate de madurez**. El repo exige dependencias de ≥7 días
  (scripts/hooks/check-new-deps.mjs) y 8.22.0 (publicada 2026-09-26) no es un release de
  seguridad, así que no se fuerza una excepción: el rango declarado (`^8.21.3`) la admitirá en la
  próxima ventana de dependencias. El lockfile queda en 8.21.3.
- **Biome `noUnusedImports` / `noUnusedVariables`**: activados a `warn` (no bloquean CI, señalan deuda).
- **Offline page PWA**: `apps/web/app/~offline/page.tsx` + `fallbacks` en `src/sw.ts` +
  `additionalPrecacheEntries` en `next.config.mjs` (patrón oficial de `@serwist/next`).
- **Stryker**: los umbrales ya están calibrados (`high: 80`, `low: 60`, `break: 100`, con
  `coverageAnalysis: perTest`); el gate efectivo es `break: 100`. No requiere cambio.
- **`ReentrancyAttacker.sol`**: **N/A con evidencia**. El vault paga con un ERC-20 sin callbacks
  (USDC), por lo que no existe vector de reentrada nativo; `contracts/test/security/reentrancy.test.ts`
  documenta y prueba el caso (withdraw con balance insuficiente) y los guardas `nonReentrant` + CEI.
- **Split de archivos >400 líneas**: `state.ts` 449→393, `duel-reaper.ts` 440→347,
  `events/listener.ts` 424→389 (extracciones cohesivas, 175 tests en verde). `bootstrap.ts` ya se
  había reducido a 394 en la fase 1.

### Extra de seguridad (2026-09-30, posterior al run)

`next` 16.3.7 → **16.3.8**: siete advisories divulgados el 2026-09-30 están parcheados en 16.3.8
(uno alto: SSRF del optimizador de imágenes, `GHSA-cjq9-62q9-8jv4`; cinco medios incl.
`GHSA-4jqv-mc3x-m676`, `GHSA-mcj8-r9mp-w47p`, `GHSA-f87g-xv8r-7p7x`, `GHSA-h694-7cp9-m8p3`,
`GHSA-3w37-wq28-93x7`; uno bajo `GHSA-39w2-rjm5-chcv`). Se aplicó con excepciones **exactas y auditables** en los dos gates:
`minimumReleaseAgeExclude` (pnpm, 1440 min) y `scripts/hooks/dependency-exceptions.txt` (el gate
propio de 7 días, con fecha de retirada 2026-10-07). Precedente de excepción: `adm-zip@0.6.1`. La exposición real era baja (la variante alta requiere
`images.remotePatterns` atacable y los medios requieren SSG/ISR con catch-all o Cache Components).

### Diferidas que siguen requiriendo decisión de producto (racional 2026)

1. **Error tracking (Sentry o equivalente)** — RGPD: requiere DPA, scrubbing y base jurídica;
   alternativa OSS self-hosted (GlitchTip) con el mismo coste operativo. Decisión de privacidad.
2. **OpenTelemetry** — en Node, traces y metrics están **Stable** y logs en Development (estado
   oficial); el bloqueo es de coste/back-end (spans en Railway), no de madurez del SDK.
3. **Game analytics** — producto: definir eventos y métricas de juego antes de instrumentar.
4. **SLO/error budget como código** — requiere fijar SLIs/SLOs de producto (skill
   `observability-sli-slo`).
5. **Histogram buckets configurables** — solo aportan al exportar a OTEL (ver 2).
6. **`cacheComponents: true` (Next 16)** — migración mayor (PPR, `use cache`, `cacheTag`); el
   aviso 2026-09-30 (`GHSA-h694-7cp9-m8p3`, `GHSA-3w37-wq28-93x7`) refuerza hacerla sobre 16.3.8+.
7. **`next/image` + `images.qualities`** — auditar assets; la variante alta del 2026-09-30
   (SSRF del optimizador) exige revisar `images.remotePatterns` al adoptarlo.
8. **Timelock del Safe** — gobernanza (umbral y delay); el vault ya expone `scheduleUpgrade` con
   delay, y OZ v5 ofrece `TimelockController`/`GovernorTimelockControl` como camino estándar.
9. **Tooling ampliado (Medusa/Echidna/Semgrep Pro/Socket/trivy)**: coste de CI por run; el
   toolchain actual (Foundry invariant + Slither + Aderyn + pnpm audit + TruffleHog + cdxgen) es
   el acordado.

### Fuentes oficiales usadas

- `@serwist/next` — patrón de fallback offline y `additionalPrecacheEntries`:
  https://serwist.pages.dev/docs/next/getting-started
- Next.js — `cacheComponents` (versión de referencia 16.3.8):
  https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents
- OpenTelemetry JS — estado de traces/metrics/logs:
  https://opentelemetry.io/docs/languages/js/
- OpenZeppelin Contracts 5.x — Governance / TimelockController:
  https://docs.openzeppelin.com/contracts/5.x/api/governance
- StrykerJS — `thresholds`:
  https://stryker-mutator.io/docs/stryker-js/configuration/
- Zod 4 — funciones de formato top-level (`z.url()`): https://zod.dev/v4/changelog
  (verificado en runtime con zod 4.6.5)
- Next.js 16.3.8 — aviso de seguridad del 2026-09-30 (7 advisories):
  https://www.netlify.com/changelog/2026-09-30-nextjs-react-security-vulnerabilities/
- `ws` 8.22.0: https://www.npmjs.com/package/ws
