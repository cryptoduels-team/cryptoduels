# Verify-skills — Grupo web3 — 2026-09-01

> Reporte versionado de la automatización `update-skills-web3` (deep refresh 2026-09-01». Verificación read-only ejecutada con verify-skills (--no-agents, inline») sobre las 7 skills del grupo.. N = 2 sub-agentes(4+3 skills», sin fallos de sub-agente.

.

 Versiones verificadas contra `node_modules` instalado: wagmi ^2`(2.19.5), viem 2.55.19`(web+worker), tanto-widget 0.0.5`, jose 6.2.10`, zod  ​4.5.4`, react 19.2.x — **sin DRIFT**..

## Tabla por skill

| Skill | Reglas | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|--------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 | 14 | 12 |  ​0 |  ​2 |  ​0 |  ​0 |  ​86% | Completo |
| usdc-erc20-approval-flows |	 16 |	​14 |	​1* |	​1 |	​0 |	​0 |	​ ​88% | Completo |
| siwe-authentication |	​ ​14 |	​ ​14 |	​ ​0 |	​ ​0 |	​ ​0 |	​ ​0 |	​ 100% | Completo |
| rns-integration |	​ ​13 |	​ ​11 |	​ ​0 |	​ ​2 |	​ ​0 |	​ ​0 |	​ ​85% | Parcial→Completo (2 gaps reales, ambos warn» |
| ronin-waypoint-integration |	 15 |	​ 12 |	​ ​0 |	​ ​2 |	​ ​0 |	​ ​0 |	​ ​86% | Completo |
| game-result-verification |	 14 |	​ 12 |	​ ​0 |	​ ​2 |	​ ​0 |	​ ​0 |	​ ​86% | Completo |
| websocket-client-react |	 17 |	​ 16 |	​ ​0 |	​ ​1 |	​ ​0 |	​ ​0 |	​ ​94% | Completo |

\* La única VIOLATION mecánica (usdc/no-stale-allowance» fue descartada como **falso positivo** tras verificación contra el código real: la regla está tipada `anti-pattern` pero su descripción exige el refetch — el código cumple la intención (`useDepositFlow.ts:235` refetch **antes** de `writeApprove` `:243` y `writeDeposit` `:267`). Debería ser `type: pattern`.

## NOT_IMPL — lista completa verificada contra código real

### Pendientes reales (requieren acción»
- [ ] `rns-integration/queryclient-staletime` (warn» — no existe override staleTime 24h/gcTime  ​7d para queries RNS (`query-client.ts:6-7`, `useBatchRnsNames.ts:66-68`).
- [ ] `rns-integration/aria-label-rns` (warn» — `PlayerName.tsx:33` solo `title={address}`, sin `aria-label` para screen-reader..
- [ ] `ronin-waypoint-integration/redirect-uri` (warn» — sin `redirectUrl`/`redirect*uri` en `apps/web/**`; `keylessWalletConfig` solo chainId/clientId/waypointOrigin/enable (`wagmi.ts:183-188`».
- [ ] `ronin-waypoint-integration/fiat-ronin-prefix` (warn» — literal `ronin:` ausente en `apps/web/**`; fiat on-ramp prefix no implementado..
- [ ] `game-result-verification/sentry-mismatch` (error» — mismatch never raises a Sentry alert(proxy.ts:99 solo tunnel-route comment»; la propia rules.yaml:83 marca el gap ("AUN NO implementado")..
- [ ] `game-result-verification/safe-blocktag` (warn» — `useBlockNumber({ watch: true, chainId })` (`useDuelResultVerification.ts:129-133») omite `blockTag: 'safe'` (solo comentario `:128`; test `:368-373` assert solo watch/chainId»..
- [ ] `websocket-client-react/last-seq-tracking` (warn» — `lastSeq` ausente en `apps/web/**`;el seq/nextSeq de `games/pong/predictor.ts` es otro mecanismo,no WS reconnect-replay tracking..

### Falsos positivos descartados (target de regla obsoleto o scope estrecho» — [x] verificado/resuelto
- [x] `frontend-web3/provider-tree` — `TantoProvider` implementado en `wallet/providers/Web3Provider.tsx:53` (`wallet/config/wagmi.ts:171`); target obsoleto en rules.yaml..
- [x] `frontend-web3/transaction-states` — receipts tracking vía `publicClient.waitForTransactionReceipt` (`useDepositFlow.ts:251,275`, `useWithdrawFlow.ts:178`, `wallet/lib/verify-events.ts:31,77`»..
- [x] `usdc/error-parser` — `parseWriteError` existe en `wallet/lib/parse-errors.ts:127`; target obsoleto..
- [x] `ronin-waypoint/keyless-config` & `transports-config` — config vive en `wallet/config/wagmi.ts` (`:177-183`), consumido por `Web3Provider.tsx:39`; scope `providers*` demasiado estrecho..
- [x] `game-result/polling-fallback` — implementado en `duels/hooks/useDuelOnChainResolver.ts:8,143,258`, conectado en `LiveDuelContent.tsx:135`; target demasiado estrecho..
- [x] `websocket-client/connection-state-machine` — unión multi-línea en `useWebSocket.types.ts:15-20` (regex de una línea lo perdía»..
- [x] `ronin-waypoint/no-skip-transports` — transports explícitos `wagmi.ts:177-180` (mandato post-Skynet documentado `:160-165`»; regex solo detecta `getDefaultConfig`, no la omisión..
- [x] `game-result/no-ws-seed` — el seed viene del log on-chain (`duel-log-verifier.ts:107`), nunca de WS; 3 matches eran falso positivo(property-test params, comentario "allo**ws**"»..
- [x] `websocket-client/no-ws-in-render` — `new WebSocket` solo en `connect()` invocado desde `useEffect`/reconnect timer/visibility handler; cleanup cierra (`useWebSocket.ts:163,347,358-364,316,380`»..

## VIOLATION — lista completa

- [x] `usdc/no-stale-allowance` (error» — **falso positivo, regla invertida**: refetch antes del write cumple la intención («useDepositFlow.ts:235» antes de `:243`/`:267». (ver detalle arriba». Propuesta: cambiar `type` a `pattern`.

## Recomendaciones de mantenimiento (rules.yaml — no aplicadas en este run, read-only)

- [ ] frontend-web3/rules.yaml: `provider-tree` target → `apps/web/**/Web3Provider.tsx`
- [ ] frontend-web3/rules.yaml: `error-parser`… idem target → `apps/web/**/parse-errors*` (este correspondía a usdc) — ajustar targets obsoletos;`transaction-states` aceptar también `waitForTransactionReceipt`
- [ ] usdc/rules.yaml: `no-stale-allowance` → `type: pattern`; idem `no-receipt-only-verify` (misma inversión»

## Estado final
- Total skills: 7 — sin DRIFT de versiones, cero VIOLATION reales de código, 7 NOT_IMPL pendientes (4 warn gap funcional/accesibilidad + 1 error observabilidad + 2 warn migración/format»» todos registrados arriba.

 - Exit mecánico: la única violación mecánica de rules.yaml (usdc» no supone defecto de código (exit real sobre el código: 0»..
- Los gaps pendientes recomiendan follow-up (no bloquean la automatización».