# Verify-skills — Grupo web3 (2026-12-01)

Run de verify-skills (--no-agents, inline, read-only) tras el deep refresh del grupo web3 (PR #1784,
commit de skills c32e600dd). División: porción 1 (frontend-web3, game-result-verification,
rns-integration, ronin-waypoint-integration) y porción 2 (siwe-authentication,
usdc-erc20-approval-flows, websocket-client-react). El verificador independiente del runtime
(gentle-ai-verify) no fue admitido (solo aplica a cambios con item de riesgo alto declarado); la
verificación se ejecutó inline en 2 sub-agentes explorers read-only + `pnpm check:rules` mecánico.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 (17) | 17 | 0 | 0 | 0 | 0 | 100% (17/17) | Completo |
| game-result-verification (16) | 16 | 0 | 0 | 0 | 0 | 100% (16/16) | Completo |
| rns-integration (19) | 19 | 0 | 0 | 0 | 0 | 100% (19/19) | Completo |
| ronin-waypoint-integration (17) | 16 | 0 | 1 | 0 | 0 | 94% (16/17) | Completo |
| siwe-authentication (22) | 19 | 0 | 0 | 1 | 0 | 95% (19/20) | Completo |
| usdc-erc20-approval-flows (16) | 15 | 0 | 0 | 0 | 1 | 100% (15/15) | Completo |
| websocket-client-react (21) | 18 | 0 | 0 | 0 | 0 | 100% (18/18) | Completo |

Coverage = OK/(OK+Viol+NImpl+Drift); UNKNOWN y notas informativas fuera del denominador.

## Hallazgos abiertos

- [ ] `ronin-waypoint-integration/privy-sdk-v3` (warn) — `apps/web/package.json` — NOT_IMPL esperada por diseño: regla condicional, `@privy-io/react-auth` no instalado hasta el flujo keyless post-MVP (ADR-0027). Se cierra cuando entre en apps/web.
- [ ] `game-result-verification/safe-blocktag` (warn) — `references/rules.yaml` — nota de drift desactualizada: el código ya usa `getBlock({ blockTag: 'safe' })` (`apps/web/src/duels/hooks/useDuelResultVerification.ts:173`); actualizar la nota en el próximo ciclo (verify es read-only).
- [ ] `usdc-erc20-approval-flows/simulate-before-write` (warn) — `apps/web/src/wallet/hooks/useDepositFlow.ts:233` — llm-eval UNKNOWN: la intención está implementada (`publicClient.simulateContract`) pero sin el hook `useSimulateContract` que cita la regla y con 1 instancia (G7 exige ≥3 para certeza); alinear la regla o documentar la equivalencia.

## Traspasado desde el run anterior (2026-11-24)

- [x] `siwe-authentication/no-generate-siwe-nonce` (error) — RESUELTO: commit b03a0528d (2026-11-30, fix `randomBytes` + tests NC.1-4). Confirmado este run: el regex solo matchea un comentario del test (`apps/web/app/api/auth/nonce/route.test.ts:55`); el nonce real usa `randomBytes(16)` (`apps/worker/src/auth/nonce.ts:30`; línea corregida 2026-12-01).
- [ ] `siwe-authentication/viem-hardening-floor` (warn) — SIGUE ABIERTO desde 2026-11-24: `apps/worker/package.json` sigue fijando `viem 2.57.16` (< 2.58.3). Gaps documentados (#5440/#5468/#5580/#5609) cubiertos localmente por el gate `wellFormed` (`apps/worker/src/auth/siwe.ts:141-152`) + INV-NoBypass. Requiere PR de bump propio (delta B 2026-12-01: bump 2.57.16→2.58.8 sin breaking).
- [x] `siwe-authentication/siwe-version-field` (nota) — RESUELTO: implementado en main (PR #1773); este run confirma la nota vigente como informativa (porción 2).

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (959 evaluadas, 0 stale, 0 unresolved). Solo cuenta lo que estaba verde en el run anterior.
