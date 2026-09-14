# Verify-skills — Grupo patterns (2026-09-14)

Ejecución: Fase 6 de `update-skills-patterns.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Alcance: 17 skills, 176 reglas (cross-cutting).

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| api-patterns | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| caching-strategies | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| clean-architecture | 9 | 0 | 0 | 0 | 1 | 100% | Completo |
| clean-code | 5 | 1 | 0 | 0 | 4 | 83% | Violation! |
| code-review | 14 | 1 | 0 | 0 | 0 | 93% | Violation! |
| data-validation-patterns | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| error-handling-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| idempotency-patterns | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| logging-best-practices | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| money-decimal-handling | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| state-machine-patterns | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| systematic-debugging | 7 | 0 | 2 | 0 | 0 | 78% | Completo |
| typescript-advanced-types | 5 | 1 | 3 | 0 | 0 | 56% | Violation! |
| typescript-expert | 6 | 1 | 3 | 0 | 0 | 60% | Violation! |
| verification-before-completion | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| zod-4 | 11 | 0 | 3 | 0 | 0 | 79% | Completo |

Totales: 147 OK | 4 VIOLATION | 20 NOT_IMPL | 0 DRIFT | 5 UNKNOWN. Coverage del grupo: 86% (147/171).

## VIOLATION (4 — misma raíz)

- [ ] `clean-code/no-implicit-any`, `code-review/d4-any-type`, `typescript-advanced-types/unknown-not-any`, `typescript-expert/no-implicit-any` (error) — `any` explícito en código/tipos. Raíces verificadas:
  - `.pi/skills/typescript-expert/references/utility-types.ts:69` — `export type DeepReadonly<T> = T extends (...args: any[]) => any` (12 code-hits de 44).
  - `packages/shared/src/types/cross-machine-invariants.ts:9` — `export type InvariantCheck = (...args: any[]) => boolean | string;` (reportado por el run previo).
  Acción: migrar a `unknown[]` donde sea posible; el resto (fixtures Hardhat) es patrón tolerado.

## NOT_IMPL — Gaps reales (verificados contra código)

- [ ] `api-patterns/siwe-nonce-route-handler` — no existe `apps/web/src/app/api/auth/nonce/` como Route Handler.
- [ ] `api-patterns/ulid-correlation` — los correlation IDs usan UUID v4, no ULID.
- [ ] `logging-best-practices/wide-event` — patrón wide-event no consolidado como helper único.
- [ ] `logging-best-practices/pino-v10` — el worker usa un logger JSON custom (`apps/worker/src/logger.ts`), no pino (mismo objetivo).
- [ ] `money-decimal-handling/remainder-last`, `bigint-replacer` — patrones no presentes.
- [ ] `state-machine-patterns/vrf-guard`, `wallet-ui-useReducer` — la wallet usa hooks + React Compiler, no `useReducer`; guard VRF no aislado.
- [ ] `systematic-debugging/vitest-inspect`, `git-bisect` — sin scripts de debug/bisect.
- [ ] `typescript-advanced-types/branded-domain-types`, `abi-const`, `type-testing` — sin branded types, ABIs vía `parseAbi`, sin `.test-d.ts`.
- [ ] `typescript-expert/const-derived-types`, `decorators-standard`, `turborepo-buildinfo` — sin `satisfies`/derivación, sin decoradores estándar, sin `tsbuildinfo` en turbo.
- [ ] `verification-before-completion/aderyn-static-analysis` — sin Aderyn en el flujo committed de contracts.
- [ ] `zod-4/loose-record`, `stringbool-env`, `interface-recursive` — patrones no aplicables/presentes.

## Falsos positivos descartados (Fase C)

- [x] `clean-architecture/domain-no-framework` y `never-serialize-bigint` — sin violación real; el segundo es UNKNOWN técnico (regex no detecta tipos BigInt).
- [x] `code-review/d3-empty-catch` — match en comentario de test (`create-duel-saga.property.test.ts:274`).
- [x] `code-review/d1-casino-terminology`, `d1-base64-obfuscation`, `d1-curl-shell-exec`, `d2-dead-code` — matches sin violación real (utilidades de decodificación, comentarios).
- [x] `data-validation-patterns/zod-v4-top-level-formats`, `zod-v4-treeify-error`, `zod-prototype-pollution` — zod 4.5 implementa el comportamiento esperado.
- [x] `error-handling-patterns/custom-errors-solidity` — 0 `require("...")` en contratos; `catch-empty` matchea comentario.
- [x] `idempotency-patterns/vrf-idempotency` — el check existe en `CryptoDuelsVault.sol:290-296`; regex no cruza líneas.
- [x] `logging-best-practices/no-unstructured-strings`, `heartbeat-no-log` — el worker usa logger estructurado; matches en tests/scripts.
- [x] `logging-best-practices/redact-signatures` — las firmas SIWE nunca entran al logger (`apps/worker/src/auth/siwe.ts:178-195`).
- [x] `money-decimal-handling/multiply-before-divide`, `no-bigint-number-mix`, `usdc-formatter-es-ES` — `Intl.NumberFormat('es-ES')` existe en `packages/shared/src/format.ts:25` (fuera del target); el resto sin instancia real.
- [x] `systematic-debugging/genie-behavior-guard` — regex matchea todo `.test.ts` válido.
- [x] `zod-4/treeify-error`, `strict-object`, `error-param`, `top-level-formats` — matches en comentarios o comportamiento correcto.

## Defectos de regla detectados (Fase C)

- [ ] `clean-code/no-emoji-ui` y `code-review/d1-prompt-injection-patterns` — regex inválidas (`Range out of order`).
- [ ] `analyze-new-repo` (4 reglas) — los targets apuntan a un repo genérico; README, CI, tsconfig y `package.json` existen en CryptoDuels.
- [ ] `clean-code/ui-spanish-RAE` — solo busca `*.tsx`; `es-ES` está en `format.ts` (`.ts`) y `lang="es"` en `app/layout.tsx`.
- [ ] `data-validation-patterns/env-validation` — matchea 0; `apps/worker/src/config/env-validator.ts` usa Zod.

## Notas

- Las 4 VIOLATION comparten una única raíz (`any` explícito) ya identificada en el run 2026-09-08; es un problema transversal, no 4 defectos independientes.
- 5 UNKNOWN son `llm-eval` (clean-code ×4, clean-architecture ×1) y no bloquean.
- Verificación en modo normal (`rules.yaml`); la extracción heurística `--deep` no se ejecutó.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-patterns.md (incluido en el PR).
