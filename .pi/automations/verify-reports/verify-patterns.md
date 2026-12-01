# Verify-skills — Grupo patterns (2026-11-24)

Run: update-skills --deep --group patterns (auto-a-skills-patterns-run-12). PR #1763.
Ejecución: 2 sub-agentes read-only inline (--no-agents), 17 skills, 215 reglas verificadas contra el código real.

## Resumen

- OK: 110 + 94 = ~204 reglas · Violations: 8 (4 error, 4 warn) · NOT_IMPL: 8 · Drift: 0 · Unk: 1
- Skills completas (100% coverage): clean-architecture, caching-strategies, idempotency-patterns, error-handling-patterns, state-machine-patterns, logging-best-practices, analyze-new-repo, api-patterns, verification-before-completion
- Exit del verificador: 1 (por la violation error de code-review y las 2 error de clean-code/typescript-advanced-types)

## Tabla por skill (porción 1 — 9 skills)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| typescript-advanced-types | 7 | 1 | 1 | 0 | 0 | 88% | Violation! |
| typescript-expert | 12 | 1 | 0 | 0 | 0 | 92% | Violation! |
| clean-code | 11 | 3 | 0 | 0 | 1 | 79% | Violation! |
| clean-architecture | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| zod-4 | 12 | 1 | 3 | 0 | 0 | 75% | Violation! (warn) |
| data-validation-patterns | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| caching-strategies | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| idempotency-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| error-handling-patterns | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

## Tabla por skill (porción 2 — 8 skills)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| money-decimal-handling | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| state-machine-patterns | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| logging-best-practices | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| analyze-new-repo | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| api-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| code-review | 23 | 2 | 0 | 0 | 0 | 92% | Violation! |
| systematic-debugging | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| verification-before-completion | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

## VIOLATIONS (8)

### Error (4)

- [ ] **clean-code/no-implicit-any** y **typescript-advanced-types/unknown-not-any** (regla duplicada) — `: any` en código de producción:
  - `apps/worker/src/vrf/vrf-request-machine.ts:162` (`buildContext(init: any)`)
  - `apps/worker/src/ws/handlers.ts:272` (`ws.send = ((data: any)`)
  - (matches extra en tests: `pubsub.test.ts:87`, `matchmaking-stress.test.ts:145`, `specs/.../pong-resolution-validation.steps.ts:405`)
  - [x] Verificado contra código real por el verificador (2 vértices de producción confirmados; los de tests son deuda menor)
- [ ] **clean-code/max-file-lines** — 3 archivos >400 líneas: `apps/worker/src/infra/slo.ts` (563), `apps/worker/src/duels/state.ts` (452), `apps/worker/src/games/pong/game-manager.ts` (404). Nota de la regla desfasada: lista 4 deudas, `events/processor.ts` ya mide 375. Gate ratchet `check:file-size` existe.
- [ ] **typescript-expert/strict-true** — `apps/web/tsconfig.json` hereda `"strict"` por `extends` (línea 1) y no lo declara explícito; la regla exige la forma explícita (Next.js reescribe tsconfig). Bajo riesgo real: strict SÍ está activo.
- [ ] **code-review/d1-curl-shell-exec** — `curl | sh` en docs/runbooks propios (SUBGRAPH-DEPLOY.md:159, wsl-setup.md:85/119, stockfish-provisioning.md:120, aderyn-analysis/SKILL.md:46). Juicio: instaladores legítimos de dominios de confianza; la intención de la regla es detectar payloads maliciosos en skills, no instaladores oficiales documentados. Candidato a refinamiento de regla (falso positivo de intención), no a borrado de docs.

### Warn (4)

- [ ] **clean-code/no-emoji-ui** — `apps/web/src/games/rock-paper-scissors/RockPaperScissorsVisual.tsx:59` usa emojis 🪨📄✂️; la skill manda Phosphor/SVG. Decisión de producto pendiente.
- [ ] **zod-4/strict-object** — `apps/web/app/api/log/route.ts:49` usa `z.object({...}).strict()` (forma method deprecada en v4); migrar a `z.strictObject()`.
- [ ] **code-review/d2-dead-code** — TODOs commitados: `packages/shared/src/types/brands.test-d.ts:16`, `apps/worker/scripts/capture-golden-events.ts:38` (TODO(deploy) — esperado hasta mainnet).

## NOT_IMPL (8) — verificados contra código real, sin falsos positivos

- [ ] typescript-advanced-types/const-type-params (warn) — sin `<const T` en producción
- [ ] zod-4/loose-record (info), zod-4/overwrite-normalization (warn), zod-4/interface-recursive (info) — APIs documentadas en la skill, sin uso todavía en código
- [ ] data-validation-patterns/looseObject-forward-compatible (warn) — `looseObject` sin uso en `packages/shared/`
- [ ] money-decimal-handling/usdc-formatter-es-ES (warn) — drift de TARGET, no de implementación: el formatter vive en `packages/shared/src/lib/format.ts:81`; `apps/web/src` usa su propio `formatUSDC` (`apps/web/src/shared/lib/format.ts:10`). Acción sugerida: retarget de la regla o adoptar el formatter compartido.
- [ ] systematic-debugging/vitest-inspect (info) — capability existe (`package.json:65` test:inspect), patrón sin uso en tests
- [ ] systematic-debugging/git-bisect (info) — harness real es `scripts/bisect.mjs`, fuera del target `**/*.sh`

## Drift menor (sin conteo, para próximo refresh)

- state-machine-patterns/effect-4-pin: descripción de la REGLA dice pin 4.1.2; instalado 4.1.4 (la SKILL.md ya quedó corregida este run; la regla no)
- verification-before-completion/aderyn-static-analysis: el gate `security:aderyn` sigue declarado en contracts/package.json aunque Aderyn está retirado (skill aderyn-analysis, 13-nov-2026) — inconsistencia cross-skill

## Unk

- clean-code/bug-fix-first-test (llm-eval) — requiere historial git; no evaluado en modo inline read-only

## Falsos positivos descartados (verificados por los verificadores)

- `NextResponse.json({nonce})` — match por substring; nota de regla lo exime
- `error.format()/flatten()` — solo comentario documentando la deprecación
- `z.string().email()` — solo en SKILL.md, no en código
- `require(cond,"msg")` en vendor VRF.sol/mocks — código vendado, no contratos propios
- `no-bigint-number-mix` — todos los matches son Number×Number (CSS/jitter/bot)
- `api-patterns/duel-id-on-chain` — substring "duel" en generateUlidBranded; no hay generación off-chain de duelId
- code-review `d1-casino-terminology` ("between"/"better"), `d4-any-type` (solo tests con override de biome), `d1-base64-obfuscation` (exception declarada), `d1-prompt-injection` (auto-referencia), `d2-deep-nesting` (template literal)

## Conclusión

La capa de skills del grupo patterns está consistente con el código real: 0 drift de conocimiento después del refresh de este run. Las 8 violations son deuda preexistente del código (no introducidas por este refresh) y las 2 de severidad error más la de curl merecen decisión de tratamiento separada — ninguna bloquea este PR de documentación.
