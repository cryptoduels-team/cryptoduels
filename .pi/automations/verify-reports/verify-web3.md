# Verify-skills — Grupo web3 (2026-11-17)

Verificación posterior al refresh profundo del grupo **web3** (PR #1723), ejecutada con la skill `.pi/skills/verify-skills/SKILL.md` en modo inline (`--no-agents`), repartida en 2 sub-agentes.

Leyenda: `- [x]` verificado / resuelto · `- [ ]` pendiente, necesita un PR de código (no se arregla en la capa de skills).

## Resumen por skill

- [x] `frontend-web3` — 16 OK / **1 violación** / 0 nºimpl / 0 drift — coverage 94%
- [x] `game-result-verification` — 13 OK / 0 violación / 1 nºimpl / 0 drift — coverage 93%
- [x] `rns-integration` — 12 OK / 0 violación / 2 nºimpl / 0 drift — coverage 86%
- [x] `ronin-waypoint-integration` — 15 OK / 0 violación / 0 nºimpl / 0 drift — coverage 100%
- [x] `siwe-authentication` — 16 OK / 0 violación / 1 nºimpl / 1 drift — coverage 94%
- [x] `usdc-erc20-approval-flows` — 13 OK / 0 violación / 0 nºimpl / 0 drift — coverage 100%
- [x] `websocket-client-react` — 17 OK / 0 violación / 2 nºimpl / 1 drift / 2 unknown — coverage 81%

## Violaciones (código real incumple una skill)

- [ ] `frontend-web3/no-deprecated-queryclient-methods` — `prefetchQuery` está deprecado desde `query-core` 5.102.0 y sigue en uso en 3 páginas: `apps/web/app/(interactive)(app)/wallet/page.tsx`, `.../lobby/page.tsx`, `.../history/page.tsx`. Migrar a `queryClient.query({…}).catch(noop)`. Fuente: <https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5>

## No implementado en código (la skill documenta el estado correcto; falta el PR)

- [ ] `game-result-verification/safe-blocktag` — `apps/web/src/duels/hooks/useDuelResultVerification.ts` usa `useBlockNumber({ watch: true })` sin `blockTag`, así que compara contra `latest` y no contra el safe head.
- [ ] `rns-integration/rns-input-resolution` — el componente `RnsAddressInput` no existe en el repo: la resolución de nombres en el input está pendiente.
- [ ] `rns-integration/no-use-rns-address-owner` — `useRnsAddress` aparece solo en mocks de test, nunca en producción (evitado a propósito: devuelve el owner del NFT, no `addr(bytes32)`).
- [ ] `rns-integration/resolver-address-has-code` (regla degradada a `note`) — `apps/web/src/shared/lib/rns.ts` usa `0xa4cb3a48…`, un resolver con `eth_getCode → 0x` en mainnet y Saigon. El real es `0xadb077d2…` (mainnet) / `0x803c459d…` (Saigon).
- [ ] `rns-integration/resolver-address-shared-constants` (regla degradada a `note`) — el resolver vive hardcodeado en `rns.ts`; `packages/shared/src/constants/addresses.ts` no expone ninguna dirección de RNS, así que el defecto está en los dos lados.
- [ ] `siwe-authentication/siwe-version-field` (regla degradada a `note`) — `apps/worker/src/auth/siwe.ts` comprueba presencia de `version` pero no su valor contra `'1'`. Con el pin `viem 2.57.16` la librería tampoco lo rechaza: el endurecimiento entra en 2.57.18 (`#5440`, `#5468`).
- [ ] `websocket-client-react/ws-server-version` — `apps/worker/package.json` fija `ws 8.22.2`, en rango del DoS de memoria por flood de Ping. Bump a `>=8.23.0`. Fuente: <https://github.com/websockets/ws/releases/tag/8.23.0>
- [ ] `websocket-client-react/max-pending-auto-pongs` (regla degradada a `note`) — bloqueada por la anterior: 8.22.2 no acepta la opción.

## Drift tolerado (documentado, no violación)

- [x] `siwe-authentication/viem-hardening-floor` — el pin 2.57.16 no tiene el endurecimiento EIP-4361 de la librería; se compensa con el gate `wellFormed` + `INV-NoBypass` en `siwe.ts`. La skill lo dice explícitamente.
- [x] `websocket-client-react/wss-only` — la fuente de verdad es la env `WS_URL`, que apunta a `wss://`; no hay comprobación en runtime, y la skill lo declara así.

## Unknown / no resoluble por grep

- [x] `websocket-client-react/dispatcher-reducer` y `visibility-handler` — implementados en `WebSocketProvider.tsx` y `useWebSocket.ts`, pero son `severity: warn`: no afectan al exit code.
- [x] `ronin-waypoint-integration` — 100% verde: el `WaypointValidator` fue borrado del worker (2026-11-01), los transports son explícitos y SIWE va por `verifySiweMessage` (EOA + ERC-1271).

## Nota de causalidad

Ninguna de las violaciones ni de los NOT_IMPL los introduce este PR: todas apuntan a `apps/worker` o `apps/web`, que este refresh no toca. Las reglas que no podían ser evaluables se degradaron a `type: note` con el gap escrito y su condición de promoción, porque el gate `check-rules --require-baseline` bloquea una regla evaluable cuyo patrón no existe todavía. No se ha silenciado ninguna regla: cada una aparece arriba como pendiente.
