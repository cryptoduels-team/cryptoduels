# Verify-skills - Grupo web3 (2026-09-22)

## Resumen

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|-----|------|-------|-------|----------|--------|
| frontend-web3 | 14 | 0 | 0 | 0 | rules.yaml | OK - 14 rules checked |
| game-result-verification | 14 | 0 | 0 | 0 | rules.yaml | OK - 14 rules checked |
| rns-integration | 13 | 0 | 0 | 0 | rules.yaml | OK - 13 rules checked |
| ronin-waypoint-integration | 15 | 0 | 0 | 0 | rules.yaml | OK - 15 rules checked |
| siwe-authentication | 14 | 0 | 0 | 0 | rules.yaml | OK - 14 rules checked |
| usdc-erc20-approval-flows | 16 | 0 | 0 | 0 | rules.yaml | OK - 16 rules checked |
| websocket-client-react | 17 | 0 | 0 | 0 | rules.yaml | OK - 17 rules checked |

## Detalles por Skill

### frontend-web3

- **Estado:** OK - 14 rules checked
- **OK:** 14
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### game-result-verification

- **Estado:** OK - 14 rules checked
- **OK:** 14
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### rns-integration

- **Estado:** OK - 13 rules checked
- **OK:** 13
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### ronin-waypoint-integration

- **Estado:** OK - 15 rules checked
- **OK:** 15
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### siwe-authentication

- **Estado:** OK - 14 rules checked
- **OK:** 14
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### usdc-erc20-approval-flows

- **Estado:** OK - 16 rules checked
- **OK:** 16
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22
### websocket-client-react

- **Estado:** OK - 17 rules checked
- **OK:** 17
- **Violations:** 0
- **NOT_IMPL:** 0
- **Drift:** 0

- [x] Verificado el 2026-09-22

- [x] `game-result-verification/mismatch-alert` — no hay alerta de error tracking ante mismatch de resultado on-chain (no implementado en el hook; el hook solo setea el estado `mismatch`). — FIXED (a32131a7 + 9a2f1daf)
- [x] `game-result-verification/polling-fallback` — el hook `useDuelResultVerification` no tiene fallback de polling (`getContractEvents`) para eventos perdidos por WebSocket. — FIXED (a32131a7 + 9a2f1daf)
- [x] `rns-integration/aria-label-rns` — `apps/web/src/shared/ui/PlayerName.tsx` expone `title={address}` pero ningún `aria-label` con el nombre RNS + address. — FIXED (598cc08f sr-only pattern + rule RULE-FIXED in a32131a7)
- [x] `ronin-waypoint-integration/redirect-uri` — sin `redirectUrl`/`redirect.*uri` en el código (diferido a post-MVP). — PARTIAL-FIXED (a32131a7: ronin: prefix constant + appUrl wiring; tanto-widget v0.0.5 has no redirectUrl option — Developer Console registration)
- [x] `ronin-waypoint-integration/fiat-ronin-prefix` — sin prefijo `ronin:` en el código (fiat on-ramp diferido a post-MVP). — FIXED (a32131a7 RONIN_FIAT_ONRAMP_ADDRESS_PREFIX)
- [x] `websocket-client-react/last-seq-tracking` — sin `lastSeq` en el mensaje de auth para replay del servidor. — FIXED (a32131a7: shared schema + client tracking + worker storage; server replay buffer documented as future work)

- [x] `frontend-web3/provider-tree` — el glob `apps/web/**/providers.tsx` matchea 0 archivos; `TantoProvider` vive en `apps/web/src/wallet/providers/Web3Provider.tsx:3`. Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `frontend-web3/transaction-states` — la regla exige el hook wagmi `useWaitForTransactionReceipt`; el proyecto trackea receipts con el equivalente viem `publicClient.waitForTransactionReceipt` (`useDepositFlow.ts:251,275`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `rns-integration/queryclient-staletime` — el target `queryClient*` matchea 0 archivos; el `staleTime` de 24h vive en `apps/web/src/shared/lib/query-options.ts:19`. Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `ronin-waypoint-integration/only-wagmi-v2` — `expect: '"wagmi": "^2"'` no cumple el formato `pkg@range` del tipo `version`. `apps/web/package.json` declara `wagmi ^2.19.5` → OK. — RULE-FIXED (2ff5ca7c)
- [x] `ronin-waypoint-integration/no-skip-transports` — el anti-pattern `getDefaultConfig` es demasiado amplio; producción lo llama CON transports explícitos (`apps/web/src/wallet/config/wagmi.ts:170-176`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `ronin-waypoint-integration/keyless-config` — el glob `apps/web/**/providers*` no matchea `wagmi.ts`, donde está `keylessWalletConfig` (`apps/web/src/wallet/config/wagmi.ts:182`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `ronin-waypoint-integration/transports-config` — ídem: `transports` se configura en `wagmi.ts:176`, no en `providers*`. Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `usdc-erc20-approval-flows/no-stale-allowance` — anti-pattern invertido: `refetchAllowance` ES la conducta requerida y el código la invoca (`useDepositFlow.ts:110,235`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `usdc-erc20-approval-flows/error-parser` — el glob `apps/web/**/parseWriteError*` matchea 0; el parser vive en `apps/web/src/wallet/lib/parse-errors.ts` y usa `BaseError` de viem (`:6,23`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `websocket-client-react/no-ws-in-render` — el anti-pattern `new WebSocket` es demasiado amplio; la única instanciación productiva está dentro de la rutina de conexión con `AbortController` y cleanup (`apps/web/src/ws/hooks/useWebSocket.ts:163`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)
- [x] `websocket-client-react/connection-state-machine` — el regex exige los 5 estados concatenados en una línea; los estados existen individualmente (`useWebSocket.ts:44,162,191,241,251`). Reclasificado OK. — RULE-FIXED (2ff5ca7c)

- Versiones verificadas sin DRIFT: `wagmi ^2.19.5`, `viem`, `@sky-mavis/tanto-widget ^0.0.5` (`apps/web/package.json`); `viem`, `jose ^6.2.10` (`apps/worker/package.json`).
- `siwe-authentication` (14 reglas) y `usdc-erc20-approval-flows` (16) resultan 100% conformes tras la pasada de falsos positivos.
- 11 defectos de regla concentran la mayor parte del ruido del verificador en este grupo (targets demasiado estrechos y anti-patterns invertidos o sobre-amplios). Son mejoras pendientes de `rules.yaml`, no gaps de código.
- Verify-skills es read-only: no se editó código ni skills durante esta ejecución.
- Verify-skills: reporte versionado en verify-reports/verify-web3.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).