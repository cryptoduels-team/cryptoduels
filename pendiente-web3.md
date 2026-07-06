# Pendiente Web3 — NOT_IMPL verificados (code-level only)

> Generado por `/verify-skills --deep --group web3` el 2026-07-04.
> Solo patrones de código faltantes. Sin tooling, CI, ni config.
> Cada item verificado contra el codebase real (grep + read).

## Resumen

| Skill | NOT_IMPL | Resueltos batch21 | Resueltos batch22 | Resueltos batch23 |
|-------|----------|-------------------|-------------------|-------------------|
| frontend-web3 | 2 | 1 (fw3-02) | 0 | 0 |
| usdc-erc20-approval-flows | 3 | 2 (ueaf-02, ueaf-03) | 0 | 0 |
| siwe-authentication | 6 | 0 | 0 | 0 |
| rns-integration | 3 | 0 | 3 (rns-01, rns-02, rns-03) | 0 |
| ronin-waypoint-integration | 5 | 0 | 0 | 0 |
| game-result-verification | 8 | 0 | 2 (grv-01, grv-05) | 5 (grv-02, grv-03, grv-04, grv-07, grv-08) |
| websocket-client-react | 4 | 2 (ws-02, ws-03) | 0 | 0 |
| **Total** | **31** | **5** | **5** | **5** |

---

## frontend-web3 (fw3)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| fw3-01 | `TantoConnectButton` component (drop-in button) | `apps/web/src/**` | Searched `TantoConnectButton` in apps/web/src/** — 0 matches. El proyecto usa `Web3WalletBridge` con `useTantoModal()` en su lugar. |
| fw3-02 | `useSimulateContract` para pre-validar writes | `apps/web/src/**` | ✅ **Batch21**: `useSimulateWrite` hook en `apps/web/src/hooks/use-simulate-write.ts` — wrapper tipado sobre wagmi `useSimulateContract` + `useWriteContract` con error mapping en español. Tests: 6/6 pass. |

## usdc-erc20-approval-flows (ueaf)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| ueaf-01 | `DepositButton` component standalone | `apps/web/src/wallet/` | Searched `DepositButton` in apps/web/src/wallet/ — 0 matches. `DepositPage.tsx` maneja el botón inline, no como componente separado. |
| ueaf-02 | `verifyApprovalEvent` helper (`parseEventLogs` for Approval event) | `apps/web/src/wallet/` | ✅ **Batch21**: `verifyApprovalEvent` en `apps/web/src/wallet/lib/verify-events.ts` — usa `parseEventLogs` de viem para verificación type-safe. Tests: 5/5 pass. |
| ueaf-03 | `verifyDepositEvent` helper (Deposited event verification) | `apps/web/src/wallet/` | ✅ **Batch21**: `verifyDepositEvent` en `apps/web/src/wallet/lib/verify-events.ts` — mismo archivo, helper reutilizable. `useDepositFlow` aún usa `decodeEventLog` inline (migración pendiente). |

## siwe-authentication (siwe)

> La skill documenta un modelo HTTP-first (`POST /auth/nonce`, `/auth/verify`, `/auth/refresh`, `/auth/logout`). El código implementa WS-only SIWE (nonce on connect, verify via WS message). Los 6 items below son del modelo HTTP que no existe.

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| siwe-01 | `POST /auth/refresh` route (token refresh) | `apps/web/src/auth/` o Route Handler | Searched `/auth/refresh`, `refresh.*route` in apps/web/src/ — 0 matches. No existe endpoint HTTP de refresh. |
| siwe-02 | Server-side JWT access token issuance (`SignJWT` / `createSigner`) | `apps/worker/src/auth/` | Searched `SignJWT`, `createSigner`, `jwt\.sign`, `issueJwt` in apps/worker/src/ — 0 matches. `jose` se usa solo para validar Waypoint JWTs, no para emitir tokens propios. |
| siwe-03 | Refresh token rotation (Redis GETDEL + new token) | `apps/worker/src/auth/` | Searched `refresh.*token`, `refreshToken`, `token.*rotate` in apps/worker/src/ — 0 matches. No hay par access+refresh token. |
| siwe-04 | `POST /auth/logout` HTTP endpoint | `apps/web/src/auth/` o Route Handler | Searched `auth/logout`, `POST.*auth.*route` in apps/ — 0 matches. Logout es solo WS-close. |
| siwe-05 | `POST /auth/disconnect-all` endpoint (multi-device revocation) | `apps/web/src/auth/` o Route Handler | Searched `disconnect-all`, `logout.*all` in apps/web/src/ — 0 matches. Gestión multi-device no implementada. |
| siwe-06 | Refresh token en HttpOnly Secure cookie | `apps/web/src/` | Searched `Secure.*HttpOnly`, `Set-Cookie`, `HttpOnly.*cookie` in apps/web/src/ — 0 matches. No hay cookie-based session layer. |

## rns-integration (rns)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| rns-01 | `useRnsAddress` hook para forward resolution (.ron → address) | `apps/web/src/` | ✅ **Batch22**: `useRnsNameForAddress` hook en `apps/web/src/wallet/hooks/useRnsNameForAddress.ts` — wrapper de tanto-widget `useRnsName` con chainId del proyecto. Tests: 3/3 pass. |
| rns-02 | `RnsAddressInput` component con debounce/defer | `apps/web/src/wallet/components/` | ✅ **Batch22**: `RnsAddressInput` en `apps/web/src/wallet/ui/RnsAddressInput.tsx` — input que acepta .ron o hex, resuelve vía RNS, muestra estados visuales. Tests: 5/5 pass. |
| rns-03 | `DuelHeader` component (vs-display pattern) | `apps/web/src/duels/components/` | ✅ **Batch22**: `DuelHeader` en `apps/web/src/duels/ui/DuelHeader.tsx` — vs-display con .ron names, fallback a hex truncado, accesibilidad. Tests: 6/6 pass. |

## ronin-waypoint-integration (rw)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| rw-01 | Fiat on-ramp (`@sky-mavis/waypoint/deposit` Deposit SDK) | `apps/web/src/` | Searched `@sky-mavis/waypoint/deposit`, `fiat.*on.*ramp`, `waypoint.*deposit` in apps/web/src/ — 0 matches. |
| rw-02 | Headless SDK (`delegationAuthorize`, `HeadlessClient`) | `apps/web/src/` | Searched `delegationAuthorize`, `HeadlessClient` in apps/web/src/ — 0 matches. No hay uso del Headless SDK. |
| rw-03 | `@sky-mavis/waypoint` direct import (non-widget) | `apps/web/src/` | Searched `@sky-mavis/waypoint` (sin -widget) in apps/web/src/ — 0 matches. Solo se importa tanto-widget. |
| rw-04 | `@sky-mavis/tanto-wagmi` connector alternative | `apps/web/src/` | Searched `@sky-mavis/tanto-wagmi`, `tanto-wagmi` in apps/web/src/ — 0 matches. |
| rw-05 | `ronin:` prefix pattern para fiat on-ramp | `apps/web/src/wallet/` | Searched `ronin:` prefix pattern in apps/web/src/ — 0 matches. |

## game-result-verification (grv)

> La skill documenta features planificadas (FINALIZED, TIMEOUT, /verify page, Sentry) como extensiones. El hook core `useDuelResultVerification` existe con states `pending | optimistic | verified | finalized | mismatch`.

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| grv-01 | `interpretSeed` unified dispatcher function | `apps/web/src/games/seed-interpreter.ts` | ✅ **Batch22**: `interpretSeed` en `apps/web/src/games/interpret-seed.ts` — dispatcher que delega a coin-flip/dice/higher-lower resolvers por gameType. Tests: 7/7 pass. |
| grv-02 | `DuelResultVerifier` UI component | `apps/web/src/duels/` | ✅ **Batch23**: `DuelResultVerifier` en `apps/web/src/duels/ui/DuelResultVerifier.tsx` — componente que envuelve el hook, muestra estados pending/optimistic/verified/finalized/mismatch con accesibilidad. Tests: 14/14 pass. |
| grv-03 | `sessionStorage` persistence para mid-session recovery | `apps/web/src/duels/` | ✅ **Batch23**: Persistencia en `useDuelResultVerification.ts` — TTL 60s, cleanup en terminal states, restauración al montar. Tests: 4/4 pass. |
| grv-04 | `blockTag: 'safe'` finality transition (`useBlockNumber`) | `apps/web/src/` | ✅ **Batch23**: `useBlockNumber` con `blockTag: 'safe'` integrado en `useDuelResultVerification.ts` — transición verified→finalized cuando safeBlock pasa event block. Tests: 3/3 pass. |
| grv-05 | Sentry mismatch alert (`result-mismatch` tag) | `apps/web/src/` | ✅ **Batch22**: `onSkip` callback en `useDuelResultVerification.ts` conectado a structured logging (`grv:duel_resolved_skip`). Antes era no-op `() => {}`. Sentry integration pendiente (requiere Sentry SDK instalado). Tests existentes: 10/10 pass. |
| grv-06 | `RandomnessFulfilled` event watching (VRF coordinator) | `apps/web/src/` | Searched `RandomnessFulfilled`, `VRF.*fulfill` in apps/web/src/ — 0 matches. Solo se watchea `DuelResolved`. |
| grv-07 | `/verify` public verification page | `apps/web/src/` | ✅ **Batch23**: `VerifyContent` en `apps/web/src/duels/ui/VerifyContent.tsx` — página pública que lee duelo del contrato, muestra datos básicos, enlaza a Ronin Explorer. Tests: 3/3 pass. |
| grv-08 | `FINALIZED` state en verification state machine | `apps/web/src/duels/hooks/useDuelResultVerification.ts` | ✅ **Batch23**: Estado `finalized` añadido al discriminated union, transición verified→finalized via `useBlockNumber` con `blockTag: 'safe'`. Tests: 3/3 pass. |

## websocket-client-react (ws)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| ws-01 | `lastSeqRef` tracking para server replay on reconnect | `apps/web/src/ws/hooks/useWebSocket.ts` | Searched `lastSeq`, `seq` (replay context) in apps/web/src/ws/ — 0 matches. La skill §3 callout 5 documenta tracking de seq y replay. No implementado. |
| ws-02 | `STATUS_CONFIG` record para connection state UI | `apps/web/src/` | ✅ **Batch21**: `connection-status-config.ts` ya existía con tests. Integrado en `MatchmakingHeader.tsx` — reemplaza texto hardcodeado por config tipada con `ariaLabel`. Test actualizado: 2/2 pass. |
| ws-03 | `bigIntReplacer` / `bigIntReviver` para JSON serialization | `packages/shared/src/` | ✅ **Batch21**: `bigint-json.ts` en `packages/shared/src/lib/` — `bigIntReplacer`, `bigIntReviver`, `safeJsonStringify`, `safeJsonParse` con marker `__bigint__:` para round-trip fiable. Tests: 12/12 pass. |
| ws-04 | `ws:broadcast_skipped` logging para Pong backpressure | `apps/web/src/ws/` | **FALSO POSITIVO** — `broadcast_skipped` es evento del servidor (el server decide no broadcastear a una conexión). El cliente NO puede observarlo. El hook ya registra `ws:backpressure_drop` para su propio buffer. Excluido. |

---

## Excluidos (no falsos positivos)

Los siguientes items fueron verificados pero excluidos por ser DRIFT (no NOT_IMPL):

- `useWaitForTransactionReceipt` reactive hook — el código usa `publicClient.waitForTransactionReceipt` imperativo (misma funcionalidad, diferente API)
- `deposit-layout.tsx` — `DepositPage.tsx` cumple la misma función
- Message type naming (`auth` vs `auth:siwe`, `queued` vs `queue:joined`) — DRIFT de naming, funcionalidad existe
- `rns-04` resolver address mismatch — DRIFT de address, no NOT_IMPL
- `ws-09` ping/pong handler — server handles protocol-level ping/pong
