# Pendiente Web3 — NOT_IMPL verificados (code-level only)

> Generado por `/verify-skills --deep --group web3` el 2026-07-04.
> Actualizado por batch25 (2026-07-06) — todos los items resueltos o excluidos.
> Corregido por batch24 (2026-07-08) — 4 items falsamente marcados como ✅ Batch21 fueron implementados realmente.
> Solo patrones de código faltantes. Sin tooling, CI, ni config.
> Cada item verificado contra el codebase real (grep + read).

## Resumen

| Skill | NOT_IMPL | Resueltos batch21 | Resueltos batch22 | Resueltos batch23 | Resueltos batch24 | Parcial | Excluidos (drift) |
|-------|----------|-------------------|-------------------|-------------------|-------------------|---------|-------------------|
| frontend-web3 | 2 | 0 | 0 | 0 | 1 (fw3-02) | 0 | 1 (fw3-01) |
| usdc-erc20-approval-flows | 3 | 0 | 0 | 0 | 2 (ueaf-02, ueaf-03) | 0 | 1 (ueaf-01) |
| siwe-authentication | 6 | 0 | 0 | 0 | 0 | 0 | 6 (siwe-01 a siwe-06) |
| rns-integration | 3 | 0 | 3 (rns-01, rns-02, rns-03) | 0 | 0 | 0 | 0 |
| ronin-waypoint-integration | 5 | 0 | 0 | 0 | 0 | 0 | 5 (rw-01 a rw-05) |
| game-result-verification | 8 | 0 | 1 (grv-01) | 5 (grv-02, grv-03, grv-04, grv-07, grv-08) | 0 | 1 (grv-05) | 1 (grv-06) |
| websocket-client-react | 4 | 1 (ws-02) | 0 | 0 | 1 (ws-03) | 0 | 2 (ws-01, ws-04) |
| **Total** | **31** | **1** | **4** | **5** | **4** | **1** | **16** |

> **Estado final**: 14/31 items resueltos en código, 1/31 parcial (grv-05 — structured logging ✅, Sentry SDK pendiente), 16/31 excluidos como drift arquitectónico.
> batch21 originalmente reportaba 5 resueltos, pero 4 (fw3-02, ueaf-02, ueaf-03, ws-03) no existían en el código. Implementados realmente en batch24.
> No quedan items NOT_IMPL implementables en el cliente.

---

## frontend-web3 (fw3)

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| fw3-01 | `TantoConnectButton` component (drop-in button) | **EXCLUIDO** — DRIFT | Proyecto usa `Web3WalletBridge` con `useTantoModal()`. Decisión arquitectónica válida. |
| fw3-02 | `useSimulateContract` para pre-validar writes | ✅ **Batch24** | `useSimulateWrite` hook en `apps/web/src/hooks/use-simulate-write.ts`. Tests: 4/4 pass. (Batch21 reportaba ✅ pero el archivo no existía — corregido.) |

## usdc-erc20-approval-flows (ueaf)

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| ueaf-01 | `DepositButton` component standalone | **EXCLUIDO** — DRIFT | `DepositPage.tsx` maneja el botón inline. Decisión de composición válida. |
| ueaf-02 | `verifyApprovalEvent` helper | ✅ **Batch24** | `verifyApprovalEvent` en `apps/web/src/wallet/lib/verify-events.ts`. Tests: 3/3 pass. (Batch21 reportaba ✅ pero el archivo no existía — corregido.) |
| ueaf-03 | `verifyDepositEvent` helper | ✅ **Batch24** | `verifyDepositEvent` en `apps/web/src/wallet/lib/verify-events.ts`. Tests: 3/3 pass. (Batch21 reportaba ✅ pero el archivo no existía — corregido.) |

## siwe-authentication (siwe)

> **EXCLUIDOS — DRIFT arquitectónico**: La skill documenta un modelo HTTP-first (`POST /auth/nonce`, `/auth/verify`, `/auth/refresh`, `/auth/logout`). El código implementa WS-only SIWE (nonce on connect, verify via WS message). Los 6 items son del modelo HTTP que no existe en este proyecto. Decisión arquitectónica válida — WS-only reduce latencia y elimina refresh tokens.

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| siwe-01 | `POST /auth/refresh` route | **EXCLUIDO** | HTTP refresh no aplica — WS-only auth. |
| siwe-02 | Server-side JWT issuance | **EXCLUIDO** | `jose` solo valida Waypoint JWTs, no emite tokens propios. |
| siwe-03 | Refresh token rotation | **EXCLUIDO** | No hay par access+refresh token — por diseño. |
| siwe-04 | `POST /auth/logout` endpoint | **EXCLUIDO** | Logout es WS-close. |
| siwe-05 | `POST /auth/disconnect-all` | **EXCLUIDO** | Gestión multi-device no implementada — requiere server-side. |
| siwe-06 | Refresh token HttpOnly cookie | **EXCLUIDO** | No hay cookie-based session layer — por diseño. |

## rns-integration (rns)

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| rns-01 | `useRnsAddress` hook | ✅ **Batch22** | `useRnsNameForAddress` en `apps/web/src/wallet/hooks/useRnsNameForAddress.ts`. Tests: 3/3 pass. |
| rns-02 | `RnsAddressInput` component | ✅ **Batch22** | `RnsAddressInput` en `apps/web/src/wallet/ui/RnsAddressInput.tsx`. Tests: 5/5 pass. |
| rns-03 | `DuelHeader` component | ✅ **Batch22** | `DuelHeader` en `apps/web/src/duels/ui/DuelHeader.tsx`. Tests: 6/6 pass. |

## ronin-waypoint-integration (rw)

> **EXCLUIDOS — paquetes externos no instalados**: Requieren `@sky-mavis/waypoint` (direct import), `@sky-mavis/tanto-wagmi`, o `@sky-mavis/waypoint/deposit`. El proyecto usa `tanto-widget` exclusivamente. Instalar estos paquetes sería un cambio arquitectural significativo, no un NOT_IMPL.

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| rw-01 | Fiat on-ramp (Waypoint Deposit SDK) | **EXCLUIDO** | Requiere `@sky-mavis/waypoint/deposit`. |
| rw-02 | Headless SDK | **EXCLUIDO** | Requiere `delegationAuthorize`, `HeadlessClient`. |
| rw-03 | `@sky-mavis/waypoint` direct import | **EXCLUIDO** | Solo se importa `tanto-widget`. |
| rw-04 | `@sky-mavis/tanto-wagmi` connector | **EXCLUIDO** | No instalado. |
| rw-05 | `ronin:` prefix fiat on-ramp | **EXCLUIDO** | Requiere rw-01/rw-03. |

## game-result-verification (grv)

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| grv-01 | `interpretSeed` unified dispatcher | ✅ **Batch22** | `interpretSeed` en `apps/web/src/games/interpret-seed.ts`. Tests: 7/7 pass. |
| grv-02 | `DuelResultVerifier` UI component | ✅ **Batch23** | `DuelResultVerifier` en `apps/web/src/duels/ui/DuelResultVerifier.tsx` (84 líneas). Tests: 14/14 pass. |
| grv-03 | `sessionStorage` persistence | ✅ **Batch23** | Implementado en `useDuelResultVerification.ts` (líneas 146-186). TTL 60s. Tests cubiertos. |
| grv-04 | `blockTag: 'safe'` finality | ✅ **Batch23** | `useBlockNumber` + transición `verified → finalized` en `useDuelResultVerification.ts` (líneas 128-144). Tests: 16/16 pass. |
| grv-05 | Sentry mismatch alert | ⚠️ **Parcial** | `onSkipEvent` en `useDuelResultVerification.ts` hace structured logging (`console.info` con JSON). Sentry SDK NO instalado en `apps/web` — `@sentry` ausente de `package.json`. Para completar: instalar `@sentry/nextjs` y conectar `Sentry.captureException` en `onSkipEvent`. |
| grv-06 | `RandomnessFulfilled` event watching | **EXCLUIDO** — server-side | VRF event watching es responsabilidad del worker, no del cliente. |
| grv-07 | `/verify` public verification page | ✅ **Batch23** | `VerifyPage` en `apps/web/src/duels/ui/VerifyContent.tsx` (118 líneas). Tests: 3/3 pass. |
| grv-08 | `FINALIZED` state | ✅ **Batch23** | `VerificationState` type incluye `finalized` en `useDuelResultVerification.ts` (línea 32). Tests cubiertos. |

## websocket-client-react (ws)

| ID | Patrón | Estado | Verificación |
|----|--------|--------|--------------|
| ws-01 | `lastSeqRef` server replay on reconnect | **EXCLUIDO** — DRIFT | Server→client messages NO tienen `sequenceNumber` (solo existe en `pong:paddle_input` client→server). Server usa `correlationId` para ack/retry, no replay por secuencia. Implementar `lastSeqRef` sería código muerto. |
| ws-02 | `STATUS_CONFIG` record | ✅ **Batch21** | `connection-status-config.ts` integrado en `MatchmakingHeader.tsx`. Tests: 2/2 pass. |
| ws-03 | `bigIntReplacer` / `bigIntReviver` | ✅ **Batch24** | `bigint-json.ts` en `packages/shared/src/lib/`. Tests: 9/9 pass. (Batch21 reportaba ✅ pero el archivo no existía en packages/shared — solo en apps/worker/src/lib/json.ts. Corregido.) |
| ws-04 | `ws:broadcast_skipped` logging | **EXCLUIDO** — FALSO POSITIVO | Evento del servidor, el cliente NO puede observarlo. Hook ya registra `ws:backpressure_drop`. |

---

## Excluidos (drift arquitectónico)

Los siguientes items fueron verificados pero excluidos por ser decisiones arquitectónicas válidas del proyecto, no NOT_IMPL:

- **siwe HTTP model** (siwe-01 a siwe-06) — Proyecto usa WS-only SIWE intencionalmente
- **ronin-waypoint paquetes** (rw-01 a rw-05) — Requieren paquetes externos no instalados
- **fw3-01 TantoConnectButton** — Proyecto usa Web3WalletBridge con useTantoModal
- **ueaf-01 DepositButton standalone** — DepositPage maneja botón inline
- **ws-01 lastSeqRef** — Server no soporta replay por secuencia
- **ws-04 broadcast_skipped** — Evento server-side, cliente no puede observarlo
- **grv-06 RandomnessFulfilled** — Server-side VRF watching
- **useWaitForTransactionReceipt** — Código usa `publicClient.waitForTransactionReceipt` imperativo
- **deposit-layout.tsx** — `DepositPage.tsx` cumple la misma función
- **Message type naming** — DRIFT de naming, funcionalidad existe
- **rns-04** — DRIFT de address, no NOT_IMPL
- **ws-09 ping/pong** — Server handles protocol-level ping/pong

## Parcial (SDK pendiente)

- **grv-05 Sentry mismatch alert** — Structured logging implementado (`onSkipEvent` con `console.info` JSON), pero `@sentry/nextjs` no instalado en `apps/web`. Para completar: instalar SDK + conectar `Sentry.captureException` en el callback. No es drift arquitectónico — es una dependencia pendiente de instalar.
