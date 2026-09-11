# Verify Report — patterns group (2026-09-08)

> Fuente: verify-skills (--no-agents) tras el deep refresh de patrones. Read-only.
> Ejecutado por la automatización `.opencode/automations/update-skills-patterns.md` (3 sub-agentes por porciones + 1 reintento).

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| data-validation-patterns | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| error-handling-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| caching-strategies | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| money-decimal-handling | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| logging-best-practices | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| api-patterns | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |
| clean-architecture | 9 | 0 | 0 | 0 | 1 | 100% | Completo |
| clean-code | 4 | 1 | 1 | 0 | 4 | 67% | Violation |
| idempotency-patterns | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| state-machine-patterns | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| systematic-debugging | 3 | 1 | 4 | 0 | 0 | 60% | Violation (FP) |
| typescript-expert | 8 | 1 | 1 | 0 | 0 | 80% | Violation |
| typescript-advanced-types | 6 | 1 | 2 | 0 | 0 | 67% | Violation |
| zod-4 | 11 | 0 | 3 | 0 | 0 | 79% | Completo (FP descartado) |
| verification-before-completion | 5 | 0 | 5 | 0 | 0 | 50% | Parcial |
| code-review | 8 | 1 | 0 | 0 | 0 | 89% | Violation |
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | Completo |

## Violations (con evidencia)

- [ ] **raíz común: `any` explícito en código de producción** (severity: error) — `packages/shared/src/types/cross-machine-invariants.ts:9` — `export type InvariantCheck = (...args: any[]) => boolean | string;` — recomendado `unknown[]`. Es la MISMA raíz reportada por 4 skills:
  - clean-code / `no-implicit-any`
  - typescript-expert / `no-implicit-any`
  - typescript-advanced-types / `unknown-not-any`
  - code-review / `d4-any-type`
- [ ] **`any` en archivos de test** (misma raíz, menor severidad práctica — los fixtures de Hardhat TS usan `any` como patrón común): `contracts/test/vrf-fulfillment.test.ts:127,129`, `contracts/test/vault-vrf-gas-formula.test.ts:386,388`, `contracts/test/skill-games.test.ts:47`, `contracts/test/security/vrf-callback-safety.test.ts:264`, `contracts/test/CryptoDuelsVault.test.ts:895,896`, `contracts/test/emergency-cancel.test.ts:19`, `contracts/test/e2e-duel-flow.test.ts:44,116,156,171`, `apps/worker/src/infra/redis.test.ts:12,45`, `apps/worker/src/infra/pubsub.test.ts:95,115`, `apps/worker/src/infra/redis-blocking-timeout.test.ts:39`, `apps/worker/src/matchmaking/pubsub.test.ts:93,113`, `apps/worker/src/ws/saga/materialize-onreceipt-retry.test.ts:73`, `apps/worker/tests/bdd-mock-redis.ts:309,315-316,329`, `specs/step-definitions/game-resolution/pong-resolution-*.ts` (múltiples)
- [ ] **logging-best-practices / redact-signatures** (severity: error) — firmas SIWE recibidas en auth messages pueden loguearse sin redacción (0 matches de `redact.*signature` en `apps/worker/src/`). Verificar el auth flow real antes de priorizar.

## Falsos positivos descartados

- [x] **systematic-debugging / genie-behavior-guard** (warn) — regex `expect\|assert\|toMatch\|toBeCloseTo` matchea TODO archivo `.test.ts` válido. La regla necesita rediseño (buscar cambios de assertions, no presencia). Descartado.
- [x] **zod-4 / no-merge-zod-object** (warn) — los 2 matches son comments que documentan el reemplazo de `.merge()` (`packages/shared/src/schemas/strict-object.ts:4`, `loose-object.ts:4`), no llamadas reales. No hay `.merge()` en código. Descartado — zod-4 real: 11 OK / 79%.
- [x] **clean-code / d3-empty-catch** — match en comment de test (`create-duel-saga.property.test.ts:274`), no código real. Descartado.
- [x] **idempotency-patterns / vrf-idempotency** — regex no cruza líneas; el check existe en `CryptoDuelsVault.sol:290-296`. Falso-negativo de regex, no de código. NOT_IMPL técnico.

## NOT_IMPL (con evidencia, verificados contra código real)

- [ ] **api-patterns / siwe-nonce-route-handler** — `apps/web/src/app/api/auth/nonce/` no existe como Route Handler.
- [ ] **api-patterns / opaque-cursors** — `nextCursor` es string plain, no Base64/opaque (`apps/web/src/duels/hooks/use-duel-history.ts`).
- [ ] **api-patterns / ulid-correlation** — correlation IDs usan UUID v4 (`z.uuid()`), no ULID/ulidx.
- [ ] **typescript-expert / turborepo-buildinfo** — `turbo.json` sin `tsbuildinfo` (typecheck task no cachea builds incrementales).
- [ ] **typescript-advanced-types / abi-const** — ABIs se cargan via `parseAbi()` / JSON import, no `as const` (patrón no aplicable tal cual).
- [ ] **typescript-advanced-types / type-testing** — no existen archivos `.test-d.ts` en el proyecto.
- [ ] **money-decimal-handling / usdc-formatter-es-ES** — `Intl.NumberFormat('es-ES')` existe en `packages/shared/src/format.ts:25` pero fuera del target scope de la regla (`apps/web/src/**/*.ts`).
- [ ] **logging-best-practices / pino-v10** (severity: info) — el worker usa logger JSON custom estructurado (`apps/worker/src/logger.ts`), no pino. Cumple el mismo objetivo.
- [ ] **verification-before-completion / lint-biome** — 0 matches de `biome check` en package.json (requiere revisión manual: GGA-rules referencia Biome ^2.5.10; puede ejecutarse via turbo/script con otro nombre).
- [ ] **verification-before-completion / saigon-deploy-contracts** — deploy a Saigon es proceso manual offline, no verificable en código.
- [ ] **verification-before-completion / stryker-mutation-score** — `apps/worker/stryker.config.json` existe (thresholds.high: 80, break: 100) pero la regex no matchea el formato JSON. Cumple el espíritu de la regla.
- [ ] **verification-before-completion / aderyn-static-analysis** — sin evidencia de Aderyn ejecutado en el flujo committed de contracts.
- [ ] **clean-code / ui-spanish-RAE** — regla solo busca en `*.tsx`; `es-ES` está en `apps/web/src/shared/lib/format.ts:34` (`.ts`) y `lang="es"` en `app/layout.tsx:64`. Narrowing de regla.
- [ ] **state-machine-patterns / wallet-ui-useReducer** — `apps/web/src/wallet/` usa React Compiler + hooks custom, no `useReducer` manual (patrón no aplicable tras React Compiler).
- [ ] **systematic-debugging / single-hypothesis, multi-component-diagnosis** — proceso de debugging, no documentado en código (por diseño).
- [ ] **systematic-debugging / vitest-inspect, git-bisect** — sin scripts de debug/bisect configurados en package.json/sh.
- [ ] **zod-4 / loose-record, interface-recursive** — patrones no aplicables (no hay records de key opcional ni tipos recursivos Zod).

## Notas

- Porción 1 (6 skills) requirió 1 reintento: la primera ejecución reportó incorrectamente "sin rules.yaml" para las 6 skills cuando todas lo tienen. Reintento correcto: 0 violaciones, 6 NOT_IMPL.
- Gap pre-existente en money-decimal-handling: `references/rounding-strategies.md` y `references/display-formatting.md` citados en SKILL.md pero inexistentes en disco (detectado por el updater, no por verify-skills).
- Drift/UNKNOWN: `clean-architecture/never-serialize-bigint` (regex no puede detectar tipos BigInt — UNKNOWN técnico).

## Anotaciones de revision agnostica (2026-09-11)

Verificacion de cada claim contra el arbol actual (rama `chore/verify-reports-port`). Los hallazgos siguientes NO proceden y quedan marcados en lugar de arrastrarse.

- [x] Claim corregido (2026-09-11): `logging-best-practices` / `redact-signatures` — «las firmas SIWE pueden loguearse sin redaccion (0 matches)». Las firmas nunca entran al logger: `auth:success` loguea solo `{ address }` y `auth:failed` solo booleanos; `apps/worker/src/auth/siwe.ts:178-195` lo comenta explicitamente. El patron defensivo ya existe, con otra forma.
