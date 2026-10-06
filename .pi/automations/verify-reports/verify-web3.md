# Verify-skills — Grupo web3 (2026-10-06)

Run de verificación posterior al deep refresh del grupo web3 (7 skills). Método: verificación inline read-only (grep/read sobre código real contra `references/rules.yaml`), dividida en 2 sub-agentes (4+3 skills). El validador global `scripts/skills/validate-skills.mjs` degrada en este entorno Windows (WARN `target-check-skipped` masivos por "Maximum call stack size exceeded"), por lo que se usaron comprobaciones puntuales por regla.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 | 14 | 0 | 0 | 0 | 0 | 100% | ✅ Completo |
| game-result-verification | 10 | 0 | 1 | 0 | 0 | 91% | ✅ Completo |
| rns-integration | 14 | 0 | 2 | 0 | 0 | 88% | ✅ Completo |
| ronin-waypoint-integration | 13 | 0 | 2 | 0 | 0 | 87% | ✅ Completo |
| siwe-authentication | 14 | 0 | 1 | 0 | 0 | 93% | ✅ Completo |
| usdc-erc20-approval-flows | 12 | 0 | 1 | 0 | 0 | 92% | ✅ Completo |
| websocket-client-react | 14 | 0 | 3 | 0 | 0 | 82% | ✅ Completo |

**Total: 91 OK · 0 VIOLATION · 10 NOT_IMPL (6 tras descartar falsos positivos) · 0 Drift · 0 Unk**

## Violations

- [x] Cero violaciones de código real detectadas (verificado contra las reglas anti-pattern de cada skill: sin `MaxUint256` ejecutable, sin `permit()`/Permit2 en Ronin, sin `usePrepareContractWrite`, sin `Hooks.zone.*`, sin `siwe` (ethers), sin JWT en query params, sin `alg:none`, sin sesión en localStorage, sin `react-use-websocket`, sin `localStorage` como caché RNS, etc.)

## NOT_IMPL verificados (con evidencia)

- [ ] `game-result-verification/seed-interpreter` — no existe `apps/web/src/duels/lib/interpret-seed.ts` como dispatcher centralizado; la interpretación vive por juego (`coin-flip/resolver.ts:18`, `dice/resolver.ts:15`, `higher-lower/resolver.ts:15`, `rock-paper-scissors/resolver.ts:21`, `build-duel-result.ts:44`)
- [ ] `rns-integration/rns-input-resolution` — no existe `apps/web/src/wallet/ui/RnsAddressInput.tsx` (resolución de input RNS no implementada)
- [ ] `rns-integration/queryclient-staletime` — semánticamente implementado (`apps/web/src/shared/lib/query-options.ts:17` → `rns: 24 * 60_000` = 24 h) pero el patrón grep de la regla no matchea el formato literal; regla a retargetar
- [ ] `ronin-waypoint-integration/redirect-uri` — falso positivo semántico: tanto-widget maneja el redirect vía `appUrl` en `getDefaultConfig` (constante `REDIRECT_URL` en wagmi.ts:48); la regla busca `redirectUrl|redirect.*uri` en minúsculas; regla a retargetar
- [ ] `ronin-waypoint-integration/no-audience-skip` — falso positivo de definición: `audience: this.clientId` SÍ existe en `jwtVerify` (apps/worker, waypoint.ts:36); el regex de la regla anti-pattern activa incorrectamente
- [ ] `siwe-authentication/nonce-ttl` — semánticamente implementado (`apps/worker/src/auth/nonce.ts:31` usa variable `NONCE_TTL_SECONDS` = 300 con `EX`), el patrón busca el literal `EX 300`; regla a retargetar
- [ ] `usdc-erc20-approval-flows/simulate-before-write` — real: `useDepositFlow.ts:279` llama `writeDeposit()` directamente sin `useSimulateContract` previo (la skill lo documenta como patrón requerido)
- [ ] `websocket-client-react/ussync-external-store` — real: `useSyncExternalStore` no se usa en ningún archivo de `apps/web/` (patrón tearing-safe documentado pero no adoptado)

## Falsos positivos descartados

- [x] `frontend-web3/no-unlimited-approval` — `MaxUint256` solo en comentarios de seguridad (`useDepositFlow.ts:68,241`), no en código ejecutable
- [x] `frontend-web3/no-skynet-rpc` — `skynet` solo en comentarios documentando el sunset (`wagmi.ts:187-192`)

## Hallazgo preexistente fuera del grupo (deuda registrada)

- [ ] `next-upgrade/config-typegen` — FAIL preexistente del validador: la regla apunta a `apps/web/next-env.d.ts`, que no existe en main (skill modificada el 2026-10-05 por commit `9ffe1990`, ajeno a este PR del grupo web3). Requiere retarget de la regla en el grupo frontend.

## Versiones verificadas contra package.json/lockfile

- [x] `viem ^2.56.7` (resuelto 2.56.7) — OK en apps/web y apps/worker
- [x] `wagmi ^2` (resuelto 2.19.5) — OK
- [x] `@sky-mavis/tanto-widget ^0.0.5` (resuelto 0.0.5) — OK
- [x] `jose ^6.2.12` — OK
- [x] `ws ^8.21.3` — OK
- [x] `react ^19.3.0` — OK
- [x] `zod ^4.6` — OK
