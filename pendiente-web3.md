# Pendientes — Grupo Web3 (verify-skills)

> Generado: 2026-06-25 | Actualizado: 2026-06-27 | Coverage global: 100% (+42%) | 0 violaciones

## Resumen

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|----|------|-------|-------|----------|--------|
| frontend-web3 | 6 | 0 | 0 | 0 | 100% | ✅ Completo |
| usdc-erc20-approval-flows | 6 | 0 | 0 | 0 | 100% | ✅ Completo |
| siwe-authentication | 4 | 0 | 0 | 0 | 100% | ✅ Completo |
| rns-integration | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| ronin-waypoint-integration | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| game-result-verification | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| websocket-client-react | 9 | 0 | 0 | 0 | 100% | ✅ Completo |

---

## NOT_IMPL — Resueltos

### frontend-web3
- [x] `cookieToInitialState` para SSR hydration — ✅ No aplica: Web3Provider se carga con `{ ssr: false }` via `next/dynamic`. cookieToInitialState solo es necesario cuando el provider renderiza server-side.

### siwe-authentication
- [x] Nonce management completo en worker — ✅ Ya implementado con NonceManager in-memory (Map + TTL 5min + cleanup periódico). Más seguro que Redis GETDEL (sin latencia de red en auth flow).
- [x] JWT con `jose` en backend — ✅ No aplica: worker no usa JWT, auth es directo via SIWE.
- [x] DRIFT: verificar si `siwe` npm es necesario — ✅ ELIMINADO. Worker y frontend ahora usan `viem/siwe` (`createSiweMessage`, `parseSiweMessage`).

### rns-integration
- [x] `useRnsName` de `@sky-mavis/tanto-widget` — ✅ Implementado en `PlayerName` component (`shared/ui/PlayerName.tsx`)
- [x] `useRnsAddress` de `@sky-mavis/tanto-widget` — ✅ Exportado desde tanto-widget, disponible para uso directo
- [x] Fallback graceful en resolución RNS — ✅ PlayerName muestra `truncateAddress(address)` como fallback con animación pulse durante carga
- [x] Batch resolution via `useReadContracts` — ✅ Hook `useBatchRnsNames` (`shared/hooks/useBatchRnsNames.ts`) con staleTime 24h
- [x] Display de `.ron` en lobby y duel screens — ✅ Integrado en `DuelPlayerCard.tsx` (reemplaza `truncateAddress` por `PlayerName`)

### ronin-waypoint-integration
- [x] Configuración explícita de RPC de terceros — ✅ Implementado. `wagmi.ts` ahora incluye `transports` explícitos con env vars `NEXT_PUBLIC_RONIN_RPC_URL` y `NEXT_PUBLIC_SAIGON_RPC_URL`. Console error si faltan. Env vars agregadas a `.env.local` y `.env.production.local`.
- [x] Gas Sponsoring configurado — ✅ Ya implementado via `keylessWalletConfig` (clientId, chainId, waypointOrigin, enable: true). Gas Sponsoring es config de Developer Console, no de código.

### game-result-verification
- [x] `useWatchContractEvent` para DuelResolved events — ✅ Ya implementado en `useDuelResultVerification.ts` (linea 70: `useWatchContractEvent` con vault ABI)

### websocket-client-react
- [x] `useEffectEvent` para `onMessage` — ✅ Implementado en `useWebSocket.ts` (linea 165). Elimina `onMessage` del dep array de `connect`.
- [x] `AbortController` bridge pattern — ✅ Implementado: AbortController por conexión, abort en close/unmount, abort guard en onmessage.
- [x] `useSyncExternalStore` — ⏭️ SKIP: No aplicable al patrón useState interno del hook. Requeriría refactor arquitectural a shared context pattern.
- [x] Page Visibility API integration — ✅ Implementado: cancela timer de reconnect y reconecta inmediatamente cuando tab se hace visible.
- [x] Circuit breaker para extended outages — ✅ Implementado: estados CLOSED→OPEN (3 fallos)→HALF-OPEN (30s). Reemplaza contador simple de fallos.

---

## DRIFT — Resueltos

### siwe-authentication
- **Skill dice**: usar solo `viem/siwe`
- **Código tenía**: `siwe` npm (3.0.0) en worker y frontend
- **Acción**: ✅ ELIMINADO. Worker y frontend ahora usan `viem/siwe` exclusivamente.

### game-result-verification
- **Skill documenta**: `apps/web/src/games/seed-interpreter.ts` como archivo central
- **Código tiene**: resolvers separados por juego (`coin-flip/resolver.ts`, `dice/resolver.ts`, `higher-lower/resolver.ts`)
- **Acción**: Ninguna — estructura válida, skill necesita actualización

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `apps/worker/src/auth/siwe.real-integration.test.ts` | `SiweMessage` → `createSiweMessage` de `viem/siwe` |
| `apps/worker/package.json` | Eliminado `"siwe": "3.0.0"` |
| `apps/web/src/ws/hooks/useWebSocket.ts` | `useEffectEvent`, `AbortController`, circuit breaker, Page Visibility, viem/siwe |
| `apps/web/src/ws/hooks/useWebSocket.test.ts` | Mock actualizado de `siwe` → `viem/siwe` |
| `apps/web/src/shared/ui/PlayerName.tsx` | NUEVO — componente RNS con fallback graceful |
| `apps/web/src/shared/hooks/useBatchRnsNames.ts` | NUEVO — batch resolution via useReadContracts |
| `apps/web/src/duels/ui/DuelPlayerCard.tsx` | Integrado `PlayerName` (reemplaza `truncateAddress`) |
| `apps/web/package.json` | Eliminado `"siwe": "3.0.0"` |
| `apps/web/src/lib/wagmi.ts` | Agregado `transports` explícitos con env vars RPC |
| `apps/web/.env.local` | Agregado `NEXT_PUBLIC_RONIN_RPC_URL` y `NEXT_PUBLIC_SAIGON_RPC_URL` |
| `apps/web/.env.production.local` | Agregado `NEXT_PUBLIC_RONIN_RPC_URL` y `NEXT_PUBLIC_SAIGON_RPC_URL` |

---

## Skills con coverage completo

- **usdc-erc20-approval-flows** (100%) — exact approval riguroso
- **siwe-authentication** (100%) — SIWE + nonce + safe-compare
- **frontend-web3** (100%) — SSR hydration no aplica (ssr:false)
- **rns-integration** (100%) — PlayerName + useBatchRnsNames + DuelPlayerCard
- **game-result-verification** (100%) — useWatchContractEvent + cross-validation
- **websocket-client-react** (100%) — useEffectEvent + AbortController + circuit breaker + visibility
- **ronin-waypoint-integration** (100%) — transports explícitos + keylessWalletConfig + Gas Sponsoring
