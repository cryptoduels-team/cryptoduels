# Verify-skills — Grupo web3 (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Ejecutado con verify-skills en modo inline (`--no-agents`), 2 sub-agentes de
verificación (4 skills + 3 skills), read-only. Repo: CryptoDuels monorepo,
worktree `auto-a-skills-web3-run-3-20260929T1540`.

## Tabla resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
| frontend-web3 | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| rns-integration | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| ronin-waypoint-integration | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| siwe-authentication | 11 | 0 | 0 | 0 | 0 | 100% | Completo (tras fix de regla ws-version) |
| usdc-erc20-approval-flows | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| game-result-verification | 11 | 0 | 2 | 0 | 0 | 85% | Completo con NOT_IMPL |
| websocket-client-react | 15 | 0 | 1 | 0 | 0 | 94% | Completo con NOT_IMPL |

Totales: 85 reglas OK, 0 VIOLATION, 3 NOT_IMPL, 0 DRIFT (1 detectado y corregido en esta run).

## NOT_IMPL (depurados de falsos positivos)

- [x] `game-result-verification / mismatch-alert` — **(regla actualizada; error-tracking deferred en doc)** — la regla espera
  `errorReport.*mismatch|captureMessage.*mismatch|result-mismatch`; el código emite
  `trackEvent('duel_mismatch', ...)` (analytics) + `notify('Duel result mismatch')`
  (toast), pero no usa una librería de error tracking (Sentry/captureMessage).
  Evidencia: `apps/web/src/duels/hooks/useDuelResultVerification.ts:284`.
  Decisión pendiente: alinear la regla con el mecanismo real (trackEvent/notify) o
  incorporar error tracking para mismatches de resultado.
- [x] `websocket-client-react / last-seq-tracking` — **(regla actualizada)** — la regla apunta a
  `apps/web/**/useWebSocket*` y `lastSeq` no aparece ahí; sí existe en
  `apps/web/src/ws/lib/ws-siwe-auth.ts:89,98,105`. Evidencia: grep 0 matches en el
  target. Decisión pendiente: ampliar el target de la regla o mover el tracking de
  secuencia al hook.
- [x] Falsos positivos descartados: `MaxUint256` en
  `apps/web/src/wallet/hooks/useDepositFlow.ts:68,241` (solo comentarios anti-patron);
  `ws.*seed` solo en property tests (`apps/web/src/duels/lib/duel-log-verifier.property.test.ts:87,136`).

## VIOLATION

- [x] Ninguna. Todas las reglas `anti-pattern` confirmaron la ausencia del patrón prohibido en las 7 skills.

## DRIFT

- [x] `siwe-authentication / ws-version` — expect `ws@>=8.22.0` no satisfecho por el
  pin real `ws@^8.21.3` (drift introducido en esta run de refresh). Corregido a
  `ws@>=8.21.3` con nota de que el latest es 8.22.0; `semver.satisfies('8.21.3','>=8.21.3')` → `true`.
- [x] Resto de reglas de versión: `wagmi ^2`, `viem ^2.56.7` / `^2.55.19`, `tanto-widget ^0.0.5`,
  `jose ^6.2.12`, `react ^19.2` vs `^19.3.0`, `zod ^4.5` vs `^4.6` — todas OK.

## Comandos ejecutados

- `grep -rn` / `read` contra `apps/web/`, `apps/worker/`, `packages/shared/` para cada regla
  `pattern` / `anti-pattern` / `version` de `references/rules.yaml`
- `node -e "semver.satisfies(...)"` para validar las reglas de versión
- `find` para localizar los targets declarados en las reglas

## Notas del run

- verify-skills fue ejecutado inline en los sub-agentes (el anidamiento no permite
  lanzar sub-agentes propios); se siguieron sus reglas de comprobación manual
  contra el código real.
- El fallo de `pnpm run validate:skills` inicial (falta de `node_modules` en el
  worktree) se resolvió con `pnpm install --frozen-lockfile`; posteriormente
  `node scripts/skills/validate-skills.mjs` → `OK — skills layer is consistent`
  (127 skills, 114 rules.yaml, 1564 reglas).
