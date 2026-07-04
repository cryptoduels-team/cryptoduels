# Pendiente Web3 — NOT_IMPL verificados (code-level only)

> Generado por `/verify-skills --deep --group web3` el 2026-07-04.
> Solo patrones de código faltantes. Sin tooling, CI, ni config.
> Cada item verificado contra el codebase real (grep + read).

## Resumen

| Skill | NOT_IMPL |
|-------|----------|
| frontend-web3 | 2 |
| usdc-erc20-approval-flows | 3 |
| siwe-authentication | 6 |
| rns-integration | 3 |
| ronin-waypoint-integration | 5 |
| game-result-verification | 8 |
| websocket-client-react | 4 |
| **Total** | **31** |

---

## frontend-web3 (fw3)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| fw3-01 | `TantoConnectButton` component (drop-in button) | `apps/web/src/**` | Searched `TantoConnectButton` in apps/web/src/** — 0 matches. El proyecto usa `Web3WalletBridge` con `useTantoModal()` en su lugar. |
| fw3-02 | `useSimulateContract` para pre-validar writes | `apps/web/src/**` | Searched `useSimulateContract` in apps/web/src/** — 0 matches en código productivo (solo en test). La skill §5c lo documenta como patrón canónico Wagmi v2. |

## usdc-erc20-approval-flows (ueaf)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| ueaf-01 | `DepositButton` component standalone | `apps/web/src/wallet/` | Searched `DepositButton` in apps/web/src/wallet/ — 0 matches. `DepositPage.tsx` maneja el botón inline, no como componente separado. |
| ueaf-02 | `verifyApprovalEvent` helper (`parseEventLogs` for Approval event) | `apps/web/src/wallet/` | Searched `verifyApprovalEvent` in apps/web/src/wallet/ — 0 matches. La skill §3.2 documenta este helper para verificación on-chain del evento Approval. |
| ueaf-03 | `verifyDepositEvent` helper (Deposited event verification) | `apps/web/src/wallet/` | Searched `verifyDepositEvent` in apps/web/src/wallet/ — 0 matches. `useDepositFlow` usa `decodeEventLog` inline para Deposited, pero no como helper nombrado reutilizable. |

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
| rns-01 | `useRnsAddress` hook para forward resolution (.ron → address) | `apps/web/src/` | Searched `useRnsAddress` in apps/web/src/ — 0 matches. El hook existe en tanto-widget pero nunca se usa. |
| rns-02 | `RnsAddressInput` component con debounce/defer | `apps/web/src/wallet/components/` | Searched `RnsAddressInput` in apps/web/src/ — 0 matches. No existe componente de input con resolución RNS. |
| rns-03 | `DuelHeader` component (vs-display pattern) | `apps/web/src/duels/components/` | Searched `DuelHeader` in apps/web/src/ — 0 matches. `DuelPlayerCard` existe pero no un header dedicado. |

## ronin-waypoint-integration (rw)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| rw-01 | Fiat on-ramp (`@sky-mavis/waypoint/deposit` Deposit SDK) | `apps/web/src/` | Searched `@sky-mavis/waypoint/deposit`, `fiat.*on.*ramp`, `waypoint.*deposit` in apps/web/src/ — 0 matches. |
| rw-02 | Headless SDK (`delegationAuthorize`, `HeadlessClient`) | `apps/web/src/` | Searched `delegationAuthorize`, `HeadlessClient` in apps/web/src/ — 0 matches. No hay uso del Headless SDK. |
| rw-03 | `@sky-mavis/waypoint` direct import (non-widget) | `apps/web/src/` | Searched `@sky-mavis/waypoint` (sin -widget) in apps/web/src/ — 0 matches. Solo se importa tanto-widget. |
| rw-04 | `@sky-mavis/tanto-wagmi` connector alternative | `apps/web/src/` | Searched `@sky-mavis/tanto-wagmi`, `tanto-wagmi` in apps/web/src/ — 0 matches. |
| rw-05 | `ronin:` prefix pattern para fiat on-ramp | `apps/web/src/wallet/` | Searched `ronin:` prefix pattern in apps/web/src/ — 0 matches. |

## game-result-verification (grv)

> La skill documenta features planificadas (FINALIZED, TIMEOUT, /verify page, Sentry) como extensiones. El hook core `useDuelResultVerification` existe con states `pending | optimistic | verified | mismatch`.

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| grv-01 | `interpretSeed` unified dispatcher function | `apps/web/src/games/seed-interpreter.ts` | Searched `interpretSeed` in apps/web/src/ — 0 matches. Existen `interpretResult` por juego (coin-flip, dice, higher-lower) pero no un dispatcher unificado. |
| grv-02 | `DuelResultVerifier` UI component | `apps/web/src/duels/` | Searched `DuelResultVerifier`, `VerificationBanner` in apps/web/src/ — 0 matches. |
| grv-03 | `sessionStorage` persistence para mid-session recovery | `apps/web/src/duels/` | Searched `sessionStorage` in apps/web/src/duels/ — 0 matches. No hay persistencia de verificación en sessionStorage. |
| grv-04 | `blockTag: 'safe'` finality transition (`useBlockNumber`) | `apps/web/src/` | Searched `useBlockNumber`, `blockTag.*safe`, `finalized` in apps/web/src/ — 0 matches. |
| grv-05 | Sentry mismatch alert (`result-mismatch` tag) | `apps/web/src/` | Searched `Sentry.captureMessage`, `result-mismatch` in apps/web/src/ — 0 matches. `onSkip` callback es no-op `() => {}`. |
| grv-06 | `RandomnessFulfilled` event watching (VRF coordinator) | `apps/web/src/` | Searched `RandomnessFulfilled`, `VRF.*fulfill` in apps/web/src/ — 0 matches. Solo se watchea `DuelResolved`. |
| grv-07 | `/verify` public verification page | `apps/web/src/` | Searched `**/verify/**`, `*verify*page*` in apps/web/src/ — 0 matches. |
| grv-08 | `FINALIZED` state en verification state machine | `apps/web/src/duels/hooks/useDuelResultVerification.ts` | State machine actual: `pending | optimistic | verified | mismatch`. No `finalized` ni `timeout`. La skill los marca como "planned". |

## websocket-client-react (ws)

| ID | Patrón | Ubicación esperada | Verificación |
|----|--------|-------------------|--------------|
| ws-01 | `lastSeqRef` tracking para server replay on reconnect | `apps/web/src/ws/hooks/useWebSocket.ts` | Searched `lastSeq`, `seq` (replay context) in apps/web/src/ws/ — 0 matches. La skill §3 callout 5 documenta tracking de seq y replay. No implementado. |
| ws-02 | `STATUS_CONFIG` record para connection state UI | `apps/web/src/` | Searched `STATUS_CONFIG`, `ConnectionIndicator` in apps/web/src/ — 0 matches. Solo `MatchmakingHeader.tsx` con texto hardcodeado "Conectando al servidor…". |
| ws-03 | `bigIntReplacer` / `bigIntReviver` para JSON serialization | `packages/shared/src/` | Searched `bigIntReplacer`, `bigIntReviver`, `JSON.*BigInt` in packages/shared/src/ — 0 matches. |
| ws-04 | `ws:broadcast_skipped` logging para Pong backpressure | `apps/web/src/ws/` | Searched `ws:broadcast_skipped`, `broadcast` in apps/web/src/ws/ — 0 matches. Referenciado en comment de game-reducer pero no implementado. |

---

## Excluidos (no falsos positivos)

Los siguientes items fueron verificados pero excluidos por ser DRIFT (no NOT_IMPL):

- `useWaitForTransactionReceipt` reactive hook — el código usa `publicClient.waitForTransactionReceipt` imperativo (misma funcionalidad, diferente API)
- `deposit-layout.tsx` — `DepositPage.tsx` cumple la misma función
- Message type naming (`auth` vs `auth:siwe`, `queued` vs `queue:joined`) — DRIFT de naming, funcionalidad existe
- `rns-04` resolver address mismatch — DRIFT de address, no NOT_IMPL
- `ws-09` ping/pong handler — server handles protocol-level ping/pong
