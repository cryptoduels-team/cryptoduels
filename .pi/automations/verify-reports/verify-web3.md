# Verify-skills — Grupo web3 (2026-10-13)

Run: automatización `[A] Skills — web3` (deep refresh semanal), rama `cryptoduels-team/auto-a-skills-web3-run-7-20261013T0611`.
Método: 2 sub-agentes verify-skills inline (`--no-agents`), read-only, sobre las 7 skills del grupo (porción A = 4 skills, porción B = 3 skills).
Falsos positivos descartados: las 3 coincidencias de `MaxUint256` en `apps/web/src/wallet/hooks/useDepositFlow.ts:39` y `:206` son comentarios/docstrings (`@security ALWAYS exact approval. NEVER MaxUint256.`), no uso de la constante — no es violation.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| game-result-verification | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| rns-integration | 7 | 0 | 2 | 0 | 0 | 78% | Parcial |
| ronin-waypoint-integration | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| siwe-authentication | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| usdc-erc20-approval-flows | 13 | 0 | 1 | 0 | 0 | 93% | Parcial |
| websocket-client-react | 17 | 0 | 0 | 0 | 0 | 100% | Completo |

**Totales (verificadores): 92 reglas · 0 VIOLATION · 3 NOT_IMPL · 0 DRIFT · 0 UNKNOWN**

## Checklist del run

- [x] `frontend-web3` — 13/13 reglas verificadas contra `apps/web/src/wallet/**`, incluyendo USDC exact approval y patrón BigInt→string en JSON.
- [x] `game-result-verification` — 12/12. La regla `verification-state-machine` no matcheó el regex literal `pending.*optimistic.*verified.*mismatch` pero la unión discriminada existe en `apps/web/src/duels/hooks/useDuelResultVerification.ts:22` y en sus tests: OK confirmado con evidencia, no por indulgencia.
- [x] `siwe-authentication` — 15/15. Evidencia dura: `verifySiweMessage` en `apps/worker/src/auth/siwe.ts:29,160`, `redis.getdel` en `apps/worker/src/auth/nonce.ts:7,41`, `NONCE_TTL_SECONDS = 300` en `apps/worker/src/auth/nonce.ts:17`. Anti-patrones (ethers, nonce en body, JWT en query, HS256/none, localStorage, jwks-rsa) todos con grep vacío.
- [x] `ronin-waypoint-integration` — 15/15. `keylessWalletConfig` en `apps/web/src/wallet/config/wagmi.ts:210`, `createRemoteJWKSet` + `cooldownDuration` en `apps/worker/src/auth/waypoint.ts:12,27-28`, deprecaciones `tanto-connect`/`tanto-wagmi` sin uso (grep vacío).
- [x] `websocket-client-react` — 17/17. `useEffectEvent` en `apps/web/src/ws/hooks/useWebSocket.ts:3,129,367`, `useSyncExternalStore` en `apps/web/src/ws/hooks/connection-store.ts:1,75`, Page Visibility en `useWebSocket.ts:383-384`, circuit breaker en `useWebSocket.ts:35,284,306` + `close-policy.ts:72`. Las reglas `BroadcastChannel` y `Activity` son tipo `note`/`info` y quedan marcadas en la skill como "described but not yet implemented" — no cuentan como NOT_IMPL.
- [x] `usdc-erc20-approval-flows/no-receipt-only-verify` — NOT_IMPL resuelto dentro de este run. La regla exigía `parseEventLogs` sobre `apps/web/**/useDeposit*`, pero el repo verifica eventos con `decodeEventLog`: import en `apps/web/src/wallet/hooks/useDepositFlow.ts:5`, uso en `:262`. Causa: desincronización G6/G7 entre SKILL.md §2.4 y `rules.yaml`. Corregida: el tipo pasó de `anti-pattern` (que invertía la semántica: hallar `parseEventLogs` se leía como violación y además `check-rules.mjs` solo evalúa `pattern`/`config`) a `pattern` con `expect: "decodeEventLog|parseEventLogs"`, conservando la prohibición de confiar solo en `receipt.status`. `check:rules:gate` confirma que la regla retargeteada matchea su target.
- [ ] `rns-integration/rns-input-resolution` — NOT_IMPL real. La skill documenta un campo de resolución `.ron`→address con debounce cuyo componente `RnsAddressInput` no existe: `apps/web/src/wallet/ui/RnsAddressInput*` no encontrado. **No se toca código en esta automatización** (verify-skills es read-only). Queda como trabajo futuro con alcance de UI; la skill describe el patrón como objetivo, no como implementado.
- [x] `rns-integration/aria-label-rns` — falso positivo descartado: `apps/web/src/shared/ui/PlayerName.tsx:39` ya renderiza `<span className="sr-only">{`${rnsName} (${shortAddress})`}</span>`, que cumple el requisito de accesibilidad. No se cambia nada.

## Hallazgos de la revisión nativa (gentle-ai, tier high, 4 lentes, 2 corridas)

Primera corrida — candidato `8a1ea48f`, lineage `review-3978c334c8c09ea6`: **approved** con 18 hallazgos, todos `disposition: informational`. Uno era un error factual real y se corrigió en el commit de remediación:

- [x] `usdc-erc20-approval-flows/SKILL.md` §1.3.1 afirmaba que el `latest` de `@sky-mavis/tanto-widget` en el registry era **0.0.6**. Verificado con `pnpm view @sky-mavis/tanto-widget dist-tags` → `{"latest":"0.0.5"}`: 0.0.6 solo existe como release de GitHub y no está publicada en npm. Corregido en el header y en §1.3.1, eliminando también la nota que racionalizaba la contradicción.

Segunda corrida — candidato `6785d421` (rango base→HEAD, mismo scope de 18 archivos), lineage `review-6ad934d92e6f8c51`: **approved** con 20 hallazgos `informational`. La primera captura del lens `review-reliability` fue rechazada en admisión (`evidence_path_out_of_scope`: el revisor citó una ruta fuera del repo congelado); tras STATUS se reofreció ese único slot y quedó admitido. Del lens `reliability` salieron errores factuales de fecha que sí se corrigieron:

- [x] Fecha de publicación de **viem 2.57.5**. Se afirmaba `2026-10-06` (usdc) y `since 2026-10-03` (game-result-verification). Verificado contra `https://registry.npmjs.org/viem` (`time["2.57.5"] = 2026-10-12T20:25:42.952Z`) y `api.github.com` release `viem@2.57.5` (`published_at 2026-10-12T20:18:31Z`): la fecha correcta es **2026-10-12**. Corregida en `usdc-erc20-approval-flows/SKILL.md` (3 sitios), `references/approval-alternatives.md`, `references/rules.yaml` y `game-result-verification/SKILL.md` (3 sitios). Las marcas `Verified: 2026-10-06` / `(verificado 2026-10-06)` que son fecha de verificación del archivo se conservaron, no son la fecha del release.
- [x] Fila de tabla sin cierre `|` en `rns-integration/references/8-truncation-helper.md:151` y newline final ausente en `websocket-client-react/SKILL.md`.
- [x] Texto corrupto `Nuero aqui;` en el §introductorio de `usdc-erc20-approval-flows/SKILL.md:54` → redacción correcta.
- [ ] Sugerencias puramente estilísticas de `readability` (largos de línea, orden de secciones) y drift menor de docs (`websocket-client-react` §circuit breaker, `hook-implementation.md` polling terminal): no bloqueantes, quedan como trabajo posterior separado.

El assessment del tercer cambio devolvió riesgo `medium` con `reviewDue: false` (under budget) y plan de auto-verificación del escritor sin verificador separado: se aplicó ese plan (grep de fechas + gates) en lugar de una tercera captura.

## Fuera de este run (deuda preexistente detectada al correr los gates)

- [ ] `validate:skills` fallaba en `main` limpio antes de este run por `group-orphan`: `agent-harness-construction` y `latency-critical-systems` (skills traídas por `fc6d2244` / PR #1462) no estaban en ningún grupo de `groups.yaml`. El job `Skills Layer` es `if: github.event_name == 'schedule'`, así que en push/PR solo corre `rules-gate` y el desfase no se veía. **Resuelto en este PR**: `agent-harness-construction` → grupo `tooling` (scope `root`, herramientas del agente), `latency-critical-systems` → grupo `backend` (scope `backend`, triggers de latencia de duelo/WS/queue depth).

## Gates ejecutados en local (node_modules instalados con `pnpm install --frozen-lockfile --ignore-scripts`, lockfile sin cambios)

- [x] `node .pi/skills/skill-sync/assets/sync.mjs --check` → exit 0, "AGENTS.md is in sync"
- [x] `pnpm run validate:skills` → exit 0, "OK — skills layer is consistent" (22 WARN informativos de cobertura/targets, 0 FAIL)
- [x] `pnpm run test:skills` → exit 0
- [x] `pnpm run check:rules:gate` → exit 0, "every retargeted rule matches its target" (evaluated 893, changed 1)
- [x] `pnpm exec biome check scripts/skills skills` → exit 0

### Tercera corrida (candidato `12336fd9`)

Lineage `review-58b45d0ac0b1a1bd`: 4 lentes admitidos en un solo grupo, **approved**, 11 hallazgos todos `informational` (ninguno abrió corrección). Ya no apareció ningún error factual de versión: las fechas y dist-tags quedaron consistentes. Quedan como trabajo posterior puntual, sin reabrir esta revisión:

- [ ] `rns-integration/SKILL.md:296` atribución del breaking 2.57.x y `:312` veredicto de bump en aparente conflicto con §1.5.4 de usdc (decisión de rango `^2.56.7` vs `^2.57.0`).
- [ ] `game-result-verification/SKILL.md:136` tensión con la nota de deprecación de Waypoint; `references/hook-implementation.md:55` y `:57-62` estado del polling terminal sin aviso explícito.
- [ ] `usdc-erc20-approval-flows/SKILL.md:193` errata `patrion`; `:190-196` claims de código sin `path:line`.
- [ ] `frontend-web3/SKILL.md:51-52` deprecación cruzada de TanStack; `references/rules.yaml:71-73` semántica de la regla retargeteada; `hook-implementation.md:8-9` timeout delegado.
