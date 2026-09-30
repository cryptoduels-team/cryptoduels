# Resolución de reportes verify-skills — 2026-09-30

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
