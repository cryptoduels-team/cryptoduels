# Verify-skills — Grupo patterns (2026-11-10)

Run de `update-skills --deep --group patterns`. Verificación dividida en 3 sub-agentes
(17 skills → 3 porciones, regla 13-20 skills). Todos los sub-agentes completaron.
`verify-skills` es read-only: no edita código ni skills. Este reporte se commitea dentro
del PR de la automatización.

Totales: **128 reglas evaluadas · 118 OK · 12 VIOLATION · 8 NOT_IMPL · 1 DRIFT · 6 UNK
(llm-eval) · coverage global ≈ 86%**.

## Porción A — 6 skills

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| api-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| caching-strategies | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| clean-architecture | 10 | 1 | 0 | 0 | 0 | 91% | Violation |
| clean-code | 4 | 3 | 0 | 1 | 6 | 50% | Violation |
| code-review | 18 | 6 | 0 | 0 | 0 | 75% | Violation |

## Porción B — 6 skills

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| data-validation-patterns | 11 | 0 | 1 | 0 | 0 | 92% | Completo |
| error-handling-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| idempotency-patterns | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| logging-best-practices | 12 | 1 | 0 | 0 | 0 | 92% | Violation |
| money-decimal-handling | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |
| state-machine-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |

## Porción C — 5 skills

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| systematic-debugging | 7 | 1 | 2 | 0 | 0 | 70% | Violation |
| typescript-advanced-types | 6 | 1 | 2 | 1 | 0 | 67% | Violation |
| typescript-expert | 8 | 2 | 0 | 0 | 0 | 80% | Violation |
| verification-before-completion | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| zod-4 | 12 | 1 | 3 | 0 | 0 | 75% | Violation |

## Resuelto en este run

- [x] `logging-best-practices/otel-v3` — la regla reescrita en este PR apunta al estado
  real del repo y pasa: `apps/worker/package.json:40` contiene
  `"pino-opentelemetry-transport": "^4.0.2"`. `apps/web` no tiene SDK OTel.
- [x] DRIFT `typescript-advanced-types` — el doc
  `references/typescript-7-0-breaking-changes-stable-0.md:5` afirmaba "CryptoDuels sigue
  compilando con TS 6.x"; ahora dice estado dual-TS (root/worker/contracts en 7.0.2,
  `apps/web` con alias `typescript6@6.0.2`).
- [x] DRIFT `clean-code/dead-code` — confirmado que `check:dead-code` usa **knip**, no
  jscpd; el SKILL.md quedó alineado en este PR.

## VIOLATION pendientes

- [ ] `clean-code/no-implicit-any` (error) — `apps/worker/src/vrf/vrf-request-machine.ts:162`
  y `apps/worker/src/ws/handlers.ts:263`. Ambas con `biome-ignore` explícito, pero la regla
  no contempla la exención de suppression que sí admite la regla hermana de `typescript-expert`.
- [ ] `clean-code/max-file-lines` (error) — sobre el cap de 400: `apps/worker/src/infra/slo.ts`
  (563), `apps/worker/src/duels/state.ts` (468), `apps/worker/src/games/pong/game-manager.ts`
  (403) están declarados como deuda; además `scripts/check-abi-parity.ts` (508),
  `contracts/scripts/e2e-deposit-test.ts` (820), `contracts/scripts/expire-duel.ts` (751) y
  `contracts/scripts/e2e-vrf-fix-verify.ts` (713) **no** están registrados. La nota de deuda
  está desactualizada (`events/processor.ts` ya bajó a 381).
- [ ] `clean-code/dry-check` (error) — `.jscpd.json:4` tiene `threshold: 5` y
  `package.json:69-71` no pasa `--threshold`; la regla espera `100`.
- [ ] `clean-architecture/screaming-architecture` (error, baja) — `apps/worker/src/duels/adapters/`
  es un folder técnico dentro de un dominio. Probablemente intencional (hexagonal); la regla
  merece una exención para puertos/adaptadores.
- [ ] `code-review/d1-wide-event-missing` (error) — `apps/worker/src/infra/log-file-path.ts:40,54,66`
  usa `console.warn`; la nota de la regla solo exime `otel-logs.ts` y `activity-feed.ts`.
- [ ] `code-review/d1-casino-terminology` (error) — `subgraph/src/mapping.ts:183` y
  `apps/web/src/shared/lib/format.property.test.ts:42` (ambos en comentarios).
- [ ] `code-review/d1-curl-shell-exec` (error) — `docs/runbooks/wsl-setup.md:119,85`,
  `docs/runbooks/stockfish-provisioning.md:120`, `docs/product/SUBGRAPH-DEPLOY.md:159`
  documentan instaladores oficiales con `curl | sh`. Falso positivo alto: la regla necesita
  exención para instaladores verificados.
- [ ] `code-review/d2-dead-code` (warn) — `apps/worker/scripts/capture-golden-events.ts:38`,
  `packages/shared/src/types/brands.test-d.ts:16`.
- [ ] `code-review/d2-jscpd-semantic-clone` (warn) — `apps/web/e2e-integration/fixtures/chain-actions.ts:171`
  vs `duel-actions.saigon.ts:134` (variante Saigon probablemente intencional).
- [ ] `code-review/d1-biome-any-type` (warn) — mismo target que `clean-code/no-implicit-any`.
- [ ] `logging-best-practices/no-unstructured-strings` (warn) — ~42 ficheros de tooling
  ops/e2e/deploy usan `console.log('...')`. Todo el runtime (`apps/worker/src`,
  `apps/web/src`) está limpio: la regla debería acotar el target a runtime.
- [ ] `systematic-debugging/genie-behavior-guard` (warn) — la regla es mecánicamente
  defectuosa: su anti-pattern `expect|assert` matchea cualquier test bien escrito. No indica
  cambio real de aserciones. Reformular la regla.
- [ ] `systematic-debugging` — 2 NOT_IMPL: no hay `vitest --inspect` fuera de `test:inspect`
  ni uso documentado de `git bisect` en scripts. Considerar si la skill debe afirmarlos.
- [ ] `typescript-advanced-types/unknown-not-any` (error, mitigado) — `vrf-request-machine.ts:162`
  y `ws/handlers.ts:263`, ambos con `biome-ignore` intencional. Alinear con la exención de
  `typescript-expert/no-implicit-any`.
- [ ] `typescript-expert/strict-true` (error, cosmético) — `apps/web/tsconfig.json` hereda
  `"strict": true` de `tsconfig.json:9` vía `extends`. Cumple semánticamente; la regla exige
  literal.
- [ ] `typescript-expert/decorators-standard` (error, cosmético) — ningún tsconfig declara
  `experimentalDecorators: false` porque es el default de TS 5+. Cumple por default.
- [ ] `zod-4/strict-object` (warn) — `apps/web/app/api/log/route.ts:49` usa `.strict()` en
  cadena (forma deprecada en Zod 4); debería ser `z.strictObject()`.

## NOT_IMPL (patrón documentado, no adoptado aún)

- [ ] `data-validation-patterns/looseObject-forward-compatible` — 0 hits de `looseObject`
  en `packages/shared`.
- [ ] `idempotency-patterns/idempotency-key-generation` — no existe `generateIdempotencyKey`;
  las keys son compuestas deterministas (`ws:dedup:{playerId}:{correlationId}` en
  `apps/worker/src/ws/dedup.ts:32`, `txHash:logIndex` en `apps/worker/src/events/processor.ts:57`).
- [ ] `money-decimal-handling/usdc-formatter-es-ES` — 0 hits de `Intl.NumberFormat('es-ES'`;
  el display usa `formatUnits`.
- [ ] `money-decimal-handling/bigint-replacer` — 0 hits de `bigintReplacer`; el BigInt se
  serializa por campo con `.toString()`.
- [ ] `money-decimal-handling/reconciliation-invariant` — no existe el check
  `sum(balances)+sum(escrows)==balanceOf` en `apps/worker/src/monitoring`.
- [ ] `verification-before-completion/aderyn-static-analysis` — Aderyn solo vive en
  `.github/workflows/aderyn.yml`, fuera del target `contracts/**/*.sol` de la regla.
- [ ] `zod-4/loose-record`, `zod-4/interface-recursive`, `zod-4/overwrite-normalization`
  — 0 hits; marcados `pre-impl` por diseño.

## Falsos positivos descartados (no requieren acción)

- [x] `code-review/d1-hardcoded-secrets` — claves anvil/hardhat conocidas en fixtures de test.
- [x] `code-review/d1-base64-obfuscation` — `atob` en cursor pagination es la excepción
  documentada de la regla.
- [x] `code-review/d1-prompt-injection-patterns` — usos legítimos ("Developer Mode" de
  Windows, `stdio: "ignore"`).
- [x] `data-validation-patterns/brand-types` — implementado con `.brand<'X'>()` y comilla
  simple; la regex espera comilla doble. Falso negativo mecánico.
- [x] `typescript-advanced-types/branded-domain-types` — mismos branded types, misma causa.
- [x] `error-handling-patterns/cause-chain` y `/result-type` — implementados por clases custom
  con `{ cause }` y por Effect-TS, no por neverthrow.
- [x] `idempotency-patterns/vrf-guard` y `state-machine-patterns/vrf-guard` — el guard existe
  en `contracts/contracts/CryptoDuelsVault.sol:141` con `revert`, no con `return` silencioso.
- [x] `logging-best-practices/heartbeat-no-log` — `heartbeat.ts:103` solo loguea fallo de
  terminación.
- [x] `money-decimal-handling/multiply-before-divide` y `/no-bigint-number-mix` — los hits son
  strings de regex Gherkin y aritmética de números puros en métricas.

## Notas de calidad de las propias reglas

- [ ] `zod-4/error-param` tiene regex malformado (`"message:.*Zod|"` — la alternativa vacía
  matchea todo). Sin efecto hoy (0 usos de `required_error`/`invalid_type_error`).
- [ ] `zod-4/record-two-args` — el anti-pattern `z\.record\(z\.` también flaggea la forma
  correcta de 2 argumentos. Sin efecto hoy.
- [ ] `logging-best-practices/fund-action-enum` — el enum real usa `withdrawal`/`duel_creation`
  y la skill documenta `withdraw`/`duel_create`. Deriva de naming, semánticamente equivalente.
- [ ] DRIFT de naming en `data-validation-patterns/brand-types`: la regex espera comilla doble
  y el código usa comilla simple. Conviene que la regla acepte ambas.
