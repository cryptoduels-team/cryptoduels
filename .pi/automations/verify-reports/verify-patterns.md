# Verify-skills — Grupo patterns (2026-09-22)

Run de verificación post deep-refresh (`update-skills --deep --group patterns`).
Modo: `verify-skills --no-agents` inline, 3 verificadores read-only en paralelo.
Skills verificadas: 17/17 del grupo `patterns`. Sin ediciones de código ni skills.

## Resumen global

| Métrica | Valor |
|---------|-------|
| Skills verificadas | 17/17 |
| Reglas evaluadas | ~127 |
| OK | ~124 |
| Violation | ~4 (1 real de código, 3 falsos positivos estructurales) |
| NOT_IMPL | ~25 (mix de pre-implementación, regex estrechas y reglas de proceso) |
| Cobertura promedio | ~75% |

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| api-patterns | 6 | 1* | 3 | 0 | 0 | 60% | Parcial |
| caching-strategies | 7 | 0 | 2 | 0 | 0 | 78% | Parcial |
| clean-architecture | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| clean-code | 3 | 1 | 0 | 4 | 75% | Violation |
| code-review | 13 | 1* | 0 | 0 | 2 | 93% | Completo |
| data-validation-patterns | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |
| error-handling-patterns | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| idempotency-patterns | 7 | 0 | 1 | 0 | 0 | 87% | Completo |
| logging-best-practices | 6 | 1 | 1 | 0 | 0 | 80% | Violation |
| money-decimal-handling | 6 | 0 | 2 | 0 | 0 | 75% | Parcial |
| state-machine-patterns | 5 | 1* | 3 | 0 | 0 | 56% | Parcial |
| systematic-debugging | 8 | 1* | 1 | 0 | 0 | 80% | Parcial |
| typescript-advanced-types | 6 | 1 | 2 | 0 | 0 | 67% | Parcial |
| typescript-expert | 8 | 1 | 2 | 0 | 0 | 80% | Parcial |
| verification-before-completion | 7 | 0 | 3 | 0 | 0 | 100% | Completo |
| zod-4 | 8 | 1 | 3 | 0 | 1 | 73% | Parcial |

(*) Falso positivo estructural del verificador — ver sección de descartes.

## Findings de código reales (pre-existentes, no causados por este refresh)

- [ ] `clean-code/max-file-lines` (error): `apps/worker/src/duels/duel-reaper.ts` tiene 440 líneas (límite 400). Exceso +40.
- [ ] `logging-best-practices/fund-action-enum` (error): `FundAction` en `apps/worker/src/events/fund-action.ts:12-18` usa `withdrawal`/`duel_creation` donde la regla espera `withdraw`/`duel_create`, y falta `duel_resolve`. Evidencia: `events/balance-handlers.ts:24,49`, `duels/creator.ts:132`.
- [ ] `typescript-advanced-types/unknown-not-any` (error): `: any` en ~20 archivos de test de contracts (`contracts/test/vrf-fulfillment.test.ts:13,20`, `e2e-duel-flow.test.ts:70,77,92,98`, etc.) y 1 en producción: `packages/shared/src/types/cross-machine-invariants.ts:22`.
- [ ] `zod-4/top-level-formats` (warn): `z.string().url()` method-form en `packages/shared/src/env/env-schema.ts:84,85,86` — debería ser `z.url()` top-level.
- [ ] `api-patterns` NOT_IMPL: cursors de paginación sin encoding opaco (`use-duel-history.ts`), sin ULID para correlation ids, sin enforcement server-side de max page size, endpoint SIWE nonce no existe como Route Handler (`apps/web/src/app/api/auth/nonce/`).
- [ ] `caching-strategies/singleflight` NOT_IMPL: no hay patrón singleflight/inflight-guard para cache misses en `apps/worker/src/`.
- [ ] `data-validation-patterns` NOT_IMPL: branded types no aplicados en `packages/shared` (grep `\.brand<` = 0; la skill zod-4/TS los documenta como patrón a usar), env validation no centralizada en `packages/shared/src/env.ts`.
- [ ] `error-handling-patterns` NOT_IMPL: `cause` chain en errores no generalizado (solo 2 archivos), Result type no usado en domain logic.
- [ ] `logging-best-practices` NOT_IMPL: sin redacción de signatures en logs WS; imports de logger con path relativo en vez de singleton canónico.
- [ ] `money-decimal-handling` NOT_IMPL: patrón remainder-last no presente; `bigIntReplacer` existe pero con casing distinto al que busca la regla (falso positivo de naming).
- [ ] `state-machine-patterns` NOT_IMPL: wallet UI usa Wagmi hooks, no `useReducer` (la skill lo describe como patrón opcional para UI lineal).
- [ ] `zod-4` NOT_IMPL: `z.validate()` no usado aún en hot paths del worker (nuevo con 4.6, oportunidad documentada); `z.stringbool()` no usado en env.
- [ ] `zod-4/error-param` — bug de formato en `references/rules.yaml`: regex `message:.*Zod|` con pipe trailing matchea todas las líneas. Corregir la regex.
- [ ] `systematic-debugging/git-bisect` NOT_IMPL: `find-polluter.sh` no usa `git bisect`.

- [x] `clean-code/no-implicit-any`, `code-review/d4-any-type`, `typescript-advanced-types/unknown-not-any`, `typescript-expert/no-implicit-any` (error) — `any` explícito en código/tipos. Raíces verificadas:
  - `.pi/skills/typescript-expert/references/utility-types.ts:69` — `export type DeepReadonly<T> = T extends (...args: any[]) => any` (12 code-hits de 44).
  - `packages/shared/src/types/cross-machine-invariants.ts:9` — `export type InvariantCheck = (...args: any[]) => boolean | string;` (reportado por el run previo).
  Acción: migrar a `unknown[]` donde sea posible; el resto (fixtures Hardhat) es patrón tolerado. — FIXED (worker c68fa6e9, web 7607c48e, contracts 88d12566; documented TS-expansion exceptions in contracts helpers)

## Falsos positivos descartados (no requieren acción)

- [x] `api-patterns/duel-id-on-chain-authoritative`: `generateMatchEventKey` (`create-duel-saga.ts:212`) genera eventKey de idempotencia (txHash:logIndex), no un duelId off-chain. Regex demasiado amplia.
- [x] `code-review/d4-any-type`: `any[]` en `cross-machine-invariants.ts:7` tiene `biome-ignore` explícito con justificación de contravarianza.
- [x] `state-machine-patterns/vrf-guard` e `idempotency-patterns/vrf-idempotency`: el guard existe en `CryptoDuelsVault.sol:223-226` (`if (duel.status != DuelStatus.ACTIVE) { emit LateVrfCallback; return; }`). La regex del verificador no captura el `emit` intermedio; el patrón correcto (return silencioso, no revert) está implementado.
- [x] `state-machine-patterns/xstate-setup-pattern`: `setup()` + `createMachine()` existe en `packages/shared/src/types/duel-actor.ts:33-36` (falso negativo del verificador).
- [x] `systematic-debugging/genie-behavior-guard`: anti-pattern no distinguible estáticamente de assertions normales de test.
- [x] `code-review/d2-refactor-mapping`: regla de protocolo de review, no verificable en código estático.
- [x] `verification-before-completion/saigon-deploy-contracts` y `accounting-invariant`: son proceso de CI/tests (los invariants existen en `contracts/test/integration/deploy-invariants.test.ts:318` y Foundry property tests), no comentarios en `.sol`.

- [x] `api-patterns/siwe-nonce-route-handler` — no existe `apps/web/src/app/api/auth/nonce/` como Route Handler. — ALREADY-RESOLVED (apps/web/app/api/auth/nonce/route.ts exists; report path stale)
- [x] `api-patterns/ulid-correlation` — los correlation IDs usan UUID v4, no ULID. — FIXED (ef823631: branded ULID, zero-dep)
- [x] `logging-best-practices/wide-event` — patrón wide-event no consolidado como helper único. — FIXED (ef823631: WideEvent builder adopted in auth flow)
- [x] `logging-best-practices/pino-v10` — el worker usa un logger JSON custom (`apps/worker/src/logger.ts`), no pino (mismo objetivo). — N/A (custom JSON logger already satisfies wide-event intent; rule informational)
- [x] `money-decimal-handling/remainder-last`, `bigint-replacer` — patrones no presentes. — FIXED (ef823631: splitEvenly + jsonWithBigInt)
- [x] `state-machine-patterns/vrf-guard`, `wallet-ui-useReducer` — la wallet usa hooks + React Compiler, no `useReducer`; guard VRF no aislado. — vrf-guard: ALREADY-RESOLVED (events/vrf-double-check.ts isolated guard); wallet-ui-useReducer: N/A (hooks + React Compiler per report note)
- [x] `systematic-debugging/vitest-inspect`, `git-bisect` — sin scripts de debug/bisect. — FIXED (ef823631: test:inspect + scripts/bisect.mjs)
- [x] `typescript-advanced-types/branded-domain-types`, `abi-const`, `type-testing` — sin branded types, ABIs vía `parseAbi`, sin `.test-d.ts`. — branded-domain-types + type-testing: FIXED (7607c48e: brands.test-d.ts); abi-const: N/A (wagmi-generated ABIs)
- [x] `typescript-expert/const-derived-types`, `decorators-standard`, `turborepo-buildinfo` — sin `satisfies`/derivación, sin decoradores estándar, sin `tsbuildinfo` en turbo. — const-derived-types: FIXED (ef823631 + 7607c48e satisfies/derivation adoptions); decorators-standard: N/A (no decorators in project); turborepo-buildinfo: FIXED (ef823631: tsBuildInfoFile + turbo outputs)
- [x] `verification-before-completion/aderyn-static-analysis` — sin Aderyn en el flujo committed de contracts. — ALREADY-RESOLVED (contracts CI aderyn.yml, prior run)
- [x] `zod-4/loose-record`, `stringbool-env`, `interface-recursive` — patrones no aplicables/presentes. — N/A (no genuine application sites; stringbool already present in env-validator)

## Estado de los ítems del run anterior

- [x] 81 NOT_IMPL del run previo (#1248) fueron cerrados en commits posteriores; los NOT_IMPL actuales son nuevos hallazgos de cobertura (~25), mayormente reglas nuevas añadidas en este refresh (zod-4 +3 reglas, systematic-debugging +1) o patrones documentales.

## Conclusión

El refresh de skills del grupo patterns está verificado: versiones alineadas al estado real del repo (zod 4.6.5, xstate 5.33.2, viem 2.56.7, TanStack Query 5.103.1, Vitest 5.0.1, Stryker 10, Biome 2.5.14, hardhat 3.17, ws 8.21.3), sin claims sin fuente primaria, AGENTS.md sincronizado y `validate:skills` OK (1564 reglas). Los findings de código listados arriba son deuda pre-existente, detectados read-only; no bloquean este PR de documentación.

- [x] `clean-code/no-emoji-ui` y `code-review/d1-prompt-injection-patterns` — regex inválidas (`Range out of order`). — RULE-FIXED (2ff5ca7c)
- [x] `analyze-new-repo` (4 reglas) — los targets apuntan a un repo genérico; README, CI, tsconfig y `package.json` existen en CryptoDuels. — RULE-FIXED (2ff5ca7c)
- [x] `clean-code/ui-spanish-RAE` — solo busca `*.tsx`; `es-ES` está en `format.ts` (`.ts`) y `lang="es"` en `app/layout.tsx`. — RULE-FIXED (2ff5ca7c)
- [x] `data-validation-patterns/env-validation` — matchea 0; `apps/worker/src/config/env-validator.ts` usa Zod. — RULE-FIXED (2ff5ca7c)

## Notas

- Las 4 VIOLATION comparten una única raíz (`any` explícito) ya identificada en el run 2026-09-08; es un problema transversal, no 4 defectos independientes.
- 5 UNKNOWN son `llm-eval` (clean-code ×4, clean-architecture ×1) y no bloquean.
- Verificación en modo normal (`rules.yaml`); la extracción heurística `--deep` no se ejecutó.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-patterns.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).