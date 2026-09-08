# Verify-skills — Grupo web3 (2026-09-08)

Automatizacion: update-skills --deep --group web3. 7 skills verificadas por 2 sub-agentes (porciones 4+3), modo inline (--no-agents), read-only.

## Resumen global

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 | 13 | 0 | 1 | 0 | 0 | ~93% | Completo |
| usdc-erc20-approval-flows | 14 | 0 | 0 | 2 | 0 | 88% | Completo |
| siwe-authentication | 12 | 0 | 0 | 0 | 1 | 93% | Completo |
| ronin-waypoint-integration | 10 | 0 | 2 | 0 | 2 | 71% | Completo |
| rns-integration | 11 | 0 | 1 | 0 | 0 | 92% | Completo |
| game-result-verification | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| websocket-client-react | 17 | 0 | 1 | 0 | 1 | 89% | Completo |
| **Total** | **90** | **0** | **6** | **2** | **4** | **~87%** | **Completo** |

## Violations

- [x] Violations: **0** en 7 skills — ninguna regla del grupo web3 es contradicha por el codigo real.

## NOT_IMPL con evidencia (gaps reales, todos warn salvo indicado)

- [ ] frontend-web3/transaction-states — `useWaitForTransactionReceipt` (hook wagmi) no usado; el codigo llama `publicClient.waitForTransactionReceipt()` (viem directo) en `useDepositFlow.ts:251,275` y `useWithdrawFlow.ts`. Funcionalidad equivalente, hook distinto. (warn)
- [ ] ronin-waypoint-integration/redirect-uri — sin matches de `redirectUrl|redirect.*uri` en `apps/web/src/`. Puede vivir dentro del SDK tanto-widget. (warn)
- [ ] ronin-waypoint-integration/fiat-ronin-prefix — sin matches de prefix `ronin:` (fiat on-ramp no implementado, feature posiblemente no priorizada). (warn)
- [ ] rns-integration/aria-label-rns — `apps/web/src/shared/ui/PlayerName.tsx:33` usa `title={address}` sin `aria-label`; el title no es equivalente para screen readers. (warn)
- [x] game-result-verification/sentry-mismatch — gap **conocido y documentado** en la propia skill ("AUN NO implementado", verificado 2026-09-01). Sin `Sentry.*mismatch` en `apps/web/`. Riesgo: mismatch WS vs chain sin alerta Sentry. (documented/accepted)
- [ ] websocket-client-react/last-seq-tracking — sin matches de `lastSeq` en `apps/web/src/ws/`; sin tracking de secuencia para server replay post-reconnect. (warn, menor)

## DRIFT (reglas con target/regex desactualizados — la funcionalidad SÍ existe)

- [ ] usdc-erc20-approval-flows/error-parser — target glob `apps/web/**/parseWriteError*` stale; el archivo real es `apps/web/src/wallet/lib/parse-errors.ts` con `BaseError.walk()` implementado (`parse-errors.ts:6,22,23`).
- [ ] usdc-erc20-approval-flows/revocation-ux — regex `approve.*0n` no matchea: `functionName: 'approve'` (`useDepositFlow.ts:316`) y `args: [..., 0n]` (`useDepositFlow.ts:320`) en lineas separadas. La revocation UX SÍ existe.

## Falsos positivos descartados (reglas a revisar en las rules.yaml)

- [x] siwe-authentication/nonce-ttl — falso negativo: TTL 300s SÍ existe (`nonce.ts:17` `NONCE_TTL_SECONDS = 300`, `nonce.ts:31` `set(..., 'EX', NONCE_TTL_SECONDS)`; test `nonce.test.ts:47`). La regex `EX.*300` no detecta la constante.
- [x] websocket-client-react/ussync-external-store — falso positivo reclassificado OK: `apps/web/src/ws/state/ws-external-store.ts` implementa `createWsStore` (subscribe/getSnapshot/set) para `useSyncExternalStore`.
- [ ] ronin-waypoint-integration/no-skip-transports — regla mal disenada: regex `getDefaultConfig` detecta la funcion legitima (`wagmi.ts:13,171`), pero el codigo SÍ pasa transports explicitos (`wagmi.ts:177-179`). La regla detecta presencia, no omision.
- [ ] ronin-waypoint-integration/no-audience-skip — regla mal disenada: regex `jwtVerify.*audience` detecta la implementacion correcta (`waypoint.ts:34-36` con `audience: this.clientId`), no su omision.

## Detalle por skill

### Porcion 1 (frontend-web3, usdc-erc20-approval-flows, siwe-authentication, ronin-waypoint-integration)

- frontend-web3 (15 reglas): versiones OK (wagmi ^2, viem ^2.55.19, tanto-widget ^0.0.5 en `apps/web/package.json`); anti-patterns limpios (sin MaxUint256 ejecutable, sin Skynet RPC, sin gas hardcodeado, sin suscripcion de eventos en frontend, sin wagmi v3); patterns OK (exact approval `useDepositFlow.ts:216`, on-chain verification `useBalanceInvalidation.ts`/`useDuelResultVerification.ts`, batch reads `useActiveTiers.ts`/`useBatchRnsNames.ts`, provider tree `Web3Provider.tsx`, BigInt->string en 23 archivos). 1 NOT_IMPL (transaction-states, arriba).
- usdc-erc20-approval-flows (17 reglas): versiones OK; anti-patterns OK (no permit en Ronin, no floats, allowance refetch antes de write `useDepositFlow.ts:235`, evento verificado con `decodeEventLog` `useDepositFlow.ts:286-306`); exact approval OK (parseUnits 6 decimales + test `useDepositFlow.test.ts:165`); simulate-before-write OK (`use-simulate-write.ts:46`); balance check antes de approve OK (`useDepositFlow.ts:127`). 2 DRIFT (arriba). 0 Violation.
- siwe-authentication (13 reglas): versiones OK (viem ^2.55.19, jose ^6.2.10 en `apps/worker/package.json`); anti-patterns OK (sin ethers-siwe, sin client nonce, sin JWT en query param, sin localStorage session, sin hs256/none); patterns OK (`verifySiweMessage` en `siwe.ts`, `redis.getdel` en `nonce.ts:41`, expirationTime `siwe.ts:128-139`, wss-only en `config/env.ts:21`/`csp.ts`). 1 UNKNOWN resuelto (nonce-ttl, arriba). 0 Violation.
- ronin-waypoint-integration (16 reglas): versiones OK; keyless config OK (`wagmi.ts:183`), transports explicitos OK (`wagmi.ts:177-179`), JWKS cache OK (`waypoint.ts:12,27-28` con `cooldownDuration: 30_000`), gas sponsoring scope OK (withdraw flow). 2 NOT_IMPL (redirect-uri, fiat-ronin-prefix) + 2 reglas mal disenadas (arriba). 0 Violation.

### Porcion 2 (rns-integration, game-result-verification, websocket-client-react)

- rns-integration (12 reglas): versiones OK; anti-patterns OK (sin RNS como identidad, sin staleTime Infinity, sin cache localStorage, sin rnsjs); patterns OK (`PlayerName.tsx:3` useRnsName, `useBatchRnsNames.ts:66` useReadContracts, `RnsAddressInput.tsx:33` useRnsAddress, truncation fallback `PlayerName.tsx:5,30`, staleTime 24h `query-options.ts:25`, chainId 2020 en 3 archivos). 1 NOT_IMPL (aria-label-rns, arriba). 0 Violation.
- game-result-verification (14 reglas): versiones OK; anti-patterns OK (seed solo en tests, sin prize antes de verify, sin block-count finality, sin StrictMode suspense WS, sin useCallback onLogs); patterns OK (state machine union `useDuelResultVerification.ts:27-32`, `interpret-seed.ts:16`, cross-validate winner `duel-log-verifier.ts:124`, safe blockTag con finality check `useDuelResultVerification.ts:128-129`, aria-live `DuelResultVerifier.tsx:42`, polling fallback `useDuelOnChainResolver.ts:143,282`). 1 NOT_IMPL documentado (sentry-mismatch). 0 Violation.
- websocket-client-react (19 reglas): versiones OK (react ^19.2.8, zod ^4.5); anti-patterns OK (WS en useEffect `useWebSocket.ts:163,342`, sin useCallback/memo WS, sin react-use-websocket, auth:error no reintenta — close 4001 a disconnected `useWebSocket.ts:250-252`, invalidateQueries solo en duel:resolved/match:found `WebSocketProvider.tsx:184-203`); patterns OK (useEffectEvent `useWebSocket.ts:130`, AbortSignal bridge `:51,158-167,389`, state machine `:162,191,241,251`, WebSocketProvider `:107`, dispatcher-reducer `:17,109`, visibility `:376-384`, circuit breaker `:52-58,148-156,283-293`). 1 NOT_IMPL real (last-seq-tracking) + 1 falso positivo reclassificado. 0 Violation.

## Estado

- [x] Verificacion completada: 7/7 skills del grupo web3, 0 violaciones, coverage ~87%.
- Gaps NOT_IMPL y DRIFT listados arriba quedan como items abiertos para seguimiento (no bloquean el PR).
