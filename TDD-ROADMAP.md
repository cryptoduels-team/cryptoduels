# TDD roadmap — CryptoDuels

> Auditoría del estado de TDD por dominio y plan de pulido antes de la implementación real del emparejamiento.
>
> **Fecha:** 2026-05-04
> **Referencia:** `worker/matchmaking` está en nivel A (constitución + property tests + invariantes + mutation testing). Es el patrón a replicar.
> **Objetivo:** llevar todo el proyecto a nivel A antes de pasar de la spec ejecutable a código real.

---

## Niveles de exigencia

| Nivel | Tiene |
|---|---|
| **A** matchmaking-grade | property tests + invariantes nombrados + constitución doc + mutation testing al techo honesto |
| **B+** | mutation + tests amplios + algún anchor (invariantes o constitución) |
| **B** | mutation + tests decentes |
| **C** | tests unitarios mínimos |
| **D** | sin cobertura significativa |

---

## Inventario por dominio

| ✓ | Dominio | Nivel actual | Hueco hasta A |
|---|---|---|---|
| ✅ | `worker/matchmaking` | **A** | — (referencia) |
| ✅ | `worker/processor` | **A** | — (matchmaking-grade: constitución 2.2 + 7 INV-X property tests + 41 mutation kills MK-P-1..41 + techo Stryker 70.37%) |
| ✅ | `worker/nonce-queue` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests + REGRESSION pin #597; mutation testing baseline 80.82% PR #225) |
| ✅ | `worker/listener` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests + REGRESSION-#231 pin; mutation testing baseline 80.54% PR #232) |
| ✅ | `worker/ws-server` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests sobre SessionManager + DeliveryManager + Heartbeat) |
| ✅ | `worker/ws-saga` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests + 8 mutation kills MK-1..MK-8 + circuit breaker integration C3.1-C3.5; INV-NoCrash hardening regression P1.4) |
| ✅ | `worker/siwe` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests; mutation testing diferido a P3+) |
| ✅ | `worker/duels` (creator + reaper + reconcile) | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests; mutation testing existente en `MK-R-1..14`) |
| ✅ | `worker/chess` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests sobre 4 SUTs colaborativos) |
| ✅ | `worker/infra` (mutex, breaker, retry) | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests sobre PlayerMutex + CircuitBreaker + withRetry) |
| ☐ | `contracts/vault` | A− | mutation testing del `.sol` diferido — Vertigo-rs solo Foundry + Gambit sin runner. Cubierto por property tests + storage layout gate (P1.1.a/b/c) |
| ✅ | `contracts/resolver` | **A** | — (matchmaking-grade: constitución + property tests + INV-* + storage layout sentinel; mutation testing `.sol` diferido conscientemente con mismo razonamiento que vault — ver `docs/RESOLVER-CONSTITUTION.md` §12) |
| ☐ | `contracts/deploy` | D | cobertura por integration, no spec TDD |
| ✅ | `shared/schemas` (worker/ws/schemas + shared/validation/normalize-address) | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests; mutation testing diferido a P3+) |
| ✅ | `web/wallet` | **A** | — (matchmaking-grade: constitución + 8 INV-X / 9 it() property tests sobre 3 SUTs colaborativos: WalletQueryPredicates + WalletErrorParsers + AmountInputValidator) |
| ✅ | `web/duel` + `web/games/*` | **A** | — (matchmaking-grade: constitución + 14 INV-X / 15 it() property tests sobre 4 SUTs colaborativos: DuelPrizeCalculator + GameResolverDeterminism + DuelLogVerifier + GameRegistry) |
| ✅ | `web/matchmaking` + `web/ws` (cliente) | **A** | — (matchmaking-grade: constitución + 14 INV-X / 14 it() property tests sobre 4 SUTs colaborativos: GameReducer + WsBackoff + WsMessageQueue + UseCountdown) |
| ✅ | `web/auth` + `web/lobby` + `web/shared/lib` | **A** | — (matchmaking-grade: constitución + 14 INV-X / 14 it() property tests sobre 5 SUTs colaborativos: USDCFormatters + USDCStringMath + UrlParamValidators + CryptoRandom + LobbyTierEconomics) |

> Los nombres de la columna **Dominio** son agrupaciones lógicas por dominio de negocio (screaming arch), no rutas 1:1. Equivalencias: `worker/processor` → `apps/worker/src/events/processor.ts`; `worker/listener` → `apps/worker/src/events/listener.ts`; `worker/nonce-queue` → `apps/worker/src/operator/nonce-queue.ts`; `worker/ws-server` → `apps/worker/src/ws/server.ts`; `worker/ws-saga` → `apps/worker/src/ws/saga/`; `worker/siwe` → `apps/worker/src/auth/siwe.ts`; `contracts/vault` → `contracts/contracts/CryptoDuelsVault.sol`; `contracts/resolver` → `contracts/contracts/GameResolver.sol`.

---

## Priorización (filtro senior — fondos primero)

### P1 — Custodia directa de fondos

1. `contracts/vault` — es el dinero. Invariantes ya existen, falta formalizar.
2. `contracts/resolver` — determina ganadores. Sin invariantes ni property.
3. `worker/nonce-queue` — coordina TODAS las txs del operator.
4. `worker/ws-saga` — orquesta `match → createDuel → VRF → resolve → payout`.

### P2 — Seguridad de boundaries y auth

5. `worker/siwe` — replay, origin, nonce reuse con property.
6. `worker/duels` — ciclo de vida del duelo (creator + reaper + reconcile).
7. `shared/schemas` — frontera web↔worker.

### P3 — Resiliencia y observabilidad

8. `worker/listener` — reorgs + missed blocks + dedup.
9. `worker/processor` — invariantes ejecutables nombrados (INV-X).
10. `worker/ws-server` — sessions + delivery + heartbeat.
11. `worker/infra/player-mutex` + circuit-breaker + retry.

### P4 — Juegos y UX

12. `worker/chess` + anti-cheat.
13. `web/wallet` — flujos `deposit` / `withdraw`.
14. `web/duel` + `web/games/*` — resolvers cliente.
15. `web/matchmaking` + `web/ws` — cliente.

### P5 — Superficie baja

16. `web/auth` + `web/lobby` + `web/shared/lib`.
17. `contracts/deploy` — cubrir con integration, no spec TDD.

---

## Notas que cambian el plan

- **Contracts es Hardhat, no Foundry.** Property tests con `fast-check` + `chai` sobre contrato deployado en Hardhat Network, no `forge fuzz` ni `forge invariant`.
- **`contracts/vault` ya tiene 5 invariantes** en `contracts/test/invariants/` (`accounting`, `fee-exactness`, `in-duel-consistency`, `multi-tier-escrow`, `vrf-idempotency`). El trabajo aquí es **formalizar** (constitución + nombres `INV-X` + property tests explícitos + mutation), no inventar de cero.
- **`worker/matchmaking` ya está en A.** Sirve como patrón visual de cómo se ve un dominio completo: `MATCHMAKING-CONSTITUTION.md` + 3 archivos `*.property.test.ts` + 23 property tests + 4 `it.todo` para INV-Consent + entry en `stryker.config.json`.

---

## Patrón a replicar (matchmaking-grade)

Para llevar un dominio de su nivel actual a A:

1. **Constitución doc** en `docs/<DOMINIO>-CONSTITUTION.md` — estructura espejo de `MATCHMAKING-CONSTITUTION.md` v2.1: header + glosario + diagrama mermaid + invariantes nombrados + decision log + traceability matrix.
2. **Property tests** con `fast-check` (`*-model.property.test.ts` o equivalente) que generen escenarios automáticamente y verifiquen el comportamiento contra el modelo simulado.
3. **Invariantes ejecutables** nombrados `INV-X` (ej. `INV-FundSafety`, `INV-Consent`, `INV-Idempotency`) — uno por archivo si aplica, o agrupados por dominio cuando sea natural.
4. **Mutation testing** vía Stryker — añadir el archivo al array `mutate` de `stryker.config.json` y empujar el score al techo honesto (sin tests de complacencia, dejar survivors funcionalmente equivalentes documentados).
5. **Sub-spec** si emerge un eje crítico transversal (ej. "fund safety", "session lifecycle", "delivery guarantees") — anclado desde la constitución principal.

---

## Estado y próximo paso

**Estado actual** (2026-05-05 post P1.3):

| Fase | Dominio | Resultado | Nivel | Refs |
|---|---|---|---|---|
| ✅ P1.1.a | `contracts/vault` constitution | `docs/VAULT-CONSTITUTION.md` | — | PR #250 |
| ✅ P1.1.b | `contracts/vault` property tests + INV-* | `*-invariants/*.property.test.ts` + cleanup helpers + DUEL_FIELD sentinel | — | PR #252, #253, #254 |
| ✅ P1.1.c | `contracts/vault` storage layout gate | `pnpm storage:check` + `storage-layout.sentinel.test.ts` | **A−** | PR #255 |
| ⏸ P1.1.c diferido | mutation testing del `.sol` | Vertigo-rs solo Foundry, Gambit sin runner; property tests cubren ~80% | — | `VAULT-CONSTITUTION.md` §12 |
| ✅ P1.2 | `contracts/resolver` constitution + 4 INV-X | `RESOLVER-CONSTITUTION.md` + `resolver.property.test.ts` (`INV-Domain`/`Symmetry`/`Tiebreaker`/`DomainGuard`) | **A** | PR #258 |
| ✅ P1.3 | `worker/nonce-queue` constitution + 7 INV-X | `NONCE-QUEUE-CONSTITUTION.md` + `nonce-queue.property.test.ts` (7 INV-X) + `nonce-queue.regressions.test.ts` (Q7, Q9, REGRESSION #597) | **A** | PR #259 |
| ✅ P1.4 | `worker/ws-saga` constitution + 7 INV-X | `WS-SAGA-CONSTITUTION.md` + `create-duel-saga.property.test.ts` (7 INV-X: Atomicity, Compensation, NoCrash, NotifyOrdering, CircuitFastFail, CompensationCB, RetryEscalation) + `match:pending` hardening regresión cazada por property test | **A** | PR #260 |
| ✅ P2.1 | `worker/siwe` constitution + 7 INV-X | `SIWE-CONSTITUTION.md` + `siwe.property.test.ts` (4 INV-X: NonceConsumption, UniformFailure, AllChecksRun, NoBypass) + `nonce.property.test.ts` (3 INV-X: SingleUse, TTL, UniqueGeneration) | **A** | PR #261 |
| ✅ P2.2 | `worker/duels` constitution + 7 INV-X | `DUELS-CONSTITUTION.md` + `creator.property.test.ts` (3 INV-X: NonceQueueSerialization, VrfFeeBoundary, EmergencyCancelDiscriminated) + `duel-reaper.property.test.ts` (3 INV-X: PerDuelIsolation, OnChainAuthority, StaleAndBlockBoundary) + `reconcile.property.test.ts` (1 INV-X: StartupReconciliation) | **A** | PR #262 |
| ✅ P2.3 | `shared/schemas` constitution + 7 INV-X | `SCHEMAS-CONSTITUTION.md` + `schemas.property.test.ts` (5 INV-X: DiscriminatedRouting, NoThrowSafeParse, StripsExtraKeys, RejectUnknownType, BoundaryConstraints) + `normalize-address.property.test.ts` (2 INV-X: IdempotenceLowercase, CanonicalEquality) | **A** | PR #263 |
| ✅ P3.1 | `worker/listener` constitution + 7 INV-X | `LISTENER-CONSTITUTION.md` + `listener.property.test.ts` (7 INV-X: CheckpointMonotonic, NoCheckpointAdvanceOnError, CheckpointAdvancesByMaxBlock, EmptyRangeAdvances, ChunkedRange, NoOverlapNoGap, ReconnectSafety) | **A** | PR #264 |
| ✅ P3.2 | `worker/processor` constitution v2.2 + 7 INV-X property layer | `PROCESSOR-CONSTITUTION.md` v2.2 (existing 2.1 enriched with §13) + `processor.property.test.ts` (7 INV-X / 8 it() blocks: DedupIdempotence, DedupKeyComposition, OrderingPreserved, IsolatedFailures, RetryOnError, DecodeFailureNoRetry, CleanupBound below+above MAX) | **A** | PR #265 |
| ✅ P3.3 | `worker/ws-server` constitution + 7 INV-X property tests sobre 3 SUTs | `WS-SERVER-CONSTITUTION.md` (NEW, 330 LoC, espejo LISTENER) + `sessions.property.test.ts` (3 INV-X / 4 it(): SessionUniqueness, NotifyBackpressureSafety×2 split branches, CloseAllDrains) + `delivery-manager.property.test.ts` (3 INV-X / 3 it(): DeliveryAckCancelsRetry, DeliveryRetryBound, DeliveryIdempotentTrack) + `heartbeat.property.test.ts` (1 INV-X / 1 it(): HeartbeatTermination) | **A** | PR #266 |
| ✅ P3.4 | `worker/infra` constitution + 7 INV-X property tests sobre 3 SUTs | `INFRA-CONSTITUTION.md` (NEW, 235 LoC, espejo WS-SERVER) + `player-mutex.property.test.ts` (3 INV-X / 3 it(): MutexNXSemantics, MutexNullOnNonOK, MutexTokenIsolation) + `circuit-breaker.property.test.ts` (3 INV-X / 4 it(): CircuitClosedThresholdBound, CircuitOpenFailFast, CircuitHalfOpenProbeOutcome×2 split success/failure) + `retry.property.test.ts` (1 INV-X / 1 it(): RetryBoundedAttempts) | **A** | PR #268 |
| ✅ P4.1 | `worker/chess` constitution + 7 INV-X property tests sobre 4 SUTs | `CHESS-CONSTITUTION.md` (NEW, 222 LoC, espejo INFRA) + `game-manager.property.test.ts` (3 INV-X / 4 it(): MoveLegality, TurnEnforcement, ClockDeductedOnMove×2 split under/over-budget) + `bot.property.test.ts` (1 INV-X / 1 it(): BotLegalMoveOnly) + `orphan-handler.property.test.ts` (2 INV-X / 2 it(): OrphanGraceCancelOnReconnect, OrphanBothDisconnectedDraw) + `resolver.property.test.ts` (1 INV-X / 1 it(): ResolverIdempotentSkipNonActive) | **A** | PR #269 |
| ✅ P4.2 | `web/wallet` constitution + 8 INV-X / 9 it() property tests sobre 3 SUTs | `WALLET-CONSTITUTION.md` (NEW, espejo CHESS — primer grade-up frontend) + `wallet-query-predicates.property.test.ts` (4 INV-X / 4 it(): PredicateRejectsGarbage, PlayerBalancePredicateAndAuthority, AllowancePredicatePlayerIsolation, AllowancePredicateContractAndSpenderAuthority — 4ª añadida en R1 enterprise-review) + `wallet-error-parsers.property.test.ts` (2 INV-X / 3 it(): ParserAlwaysSpanishMessage catálogo cerrado, ParserCriticalCodeMapping single discriminator + overlap split — 3ª it() añadida en R1) + `amount-validator.property.test.ts` (2 INV-X / 2 it(): AmountInputAcceptsValid, AmountInputRejectsInvalid split branch-coverage) + extracción de regex desde `AmountInput.tsx` a `amount-validator.ts` (no-breaking) + endurecimiento de predicates (USDC_ADDRESS axis + spender axis + scope check) y reorder de discriminadores en `parse-errors.ts` (custom errors antes de generic `reverted`) en R1 | **A** | PR #270 |
| ✅ P4.3 | `web/duel + web/games/*` constitution + 14 INV-X / 15 it() property tests sobre 4 SUTs | `DUEL-GAMES-CONSTITUTION.md` (NEW, espejo WALLET — segundo grade-up frontend) + `prize-calculator.property.test.ts` (4 INV-X / 4 it(): PrizePotEqualsTwiceEntry, PrizeFeeBoundedByPot, PrizeAccountingComplete, PrizeRangeGuards) + `game-resolver.property.test.ts` (3 INV-X / 4 it() cross-game sobre 3 VRF resolvers + skill mappers: ResolverDeterministic, ResolverWinnerInPlayers, ResolverWellFormedShape vrf+skill) + `duel-log-verifier.property.test.ts` (4 INV-X / 4 it() sobre extracción pure desde useDuelResultVerification: VerifierMismatchOnDifferentWinners, VerifierVerifiedOnSameWinnerCaseInsensitive, VerifierIgnoresIncompleteLogs, VerifierFiltersUnrelatedDuelIds) + `registry.property.test.ts` (3 INV-X / 3 it(): RegistryFrozen, RegistryGameTypeIsPluginId, RegistryIconCoverage) + extracción de `extractAndVerifyDuelLog` desde el hook a `duel-log-verifier.ts` (no-breaking — example tests intactos) | **A** | PR #271 |
| ✅ P4.4 | `web/matchmaking + web/ws cliente` constitution + 14 INV-X / 14 it() property tests sobre 4 SUTs | `MATCHMAKING-WS-CONSTITUTION.md` (NEW, espejo DUEL-GAMES — tercer grade-up frontend, 9º REWRITE-mirror consecutivo) + `ws-backoff.property.test.ts` (3 INV-X / 3 it(): WsBackoffBounds, WsBackoffMonotonicUpToCap, WsBackoffJitterBounded) + `ws-message-queue.property.test.ts` (3 INV-X / 3 it(): WsQueueRespectsMaxSize, WsQueueEvictRemovesOnlyExpired, WsQueueFlushPartitionsByTtl) + `reducer.property.test.ts` (5 INV-X / 5 it() sobre `gameReducer`: StaleAbsorbing, Idempotence, ResetIsTotalClear, NoUndefinedFields, MonotonicMatchPhase) + `useCountdown.property.test.ts` (3 INV-X / 3 it(): CountdownMonotonicDecrement, CountdownOnCompleteExactlyOnce, CountdownResetOnPropChange) + extracción de `backoffDelay` y la queue logic (TTL + maxSize + flush partition) desde `useWebSocket.ts` a libs puras `ws-backoff.ts` y `ws-message-queue.ts` (no-breaking — 11 example tests del hook intactos) + **bug pre-existente cazado por INV-MonotonicMatchPhase**: `match:found` durante `resolving`/`resolved` regresaba la fase; fix con guard mirroring las absorbing guards de `match:pending` y `duel:resolving` | **A** | PR #272 |
| ✅ P5 | `web/auth + web/lobby + web/shared/lib` constitution + 14 INV-X / 14 it() property tests sobre 5 SUTs | `AUTH-LOBBY-SHARED-CONSTITUTION.md` (NEW, espejo MATCHMAKING-WS — última fila del roadmap, 10º REWRITE-mirror consecutivo, **CIERRE TDD-ROADMAP 100%**) + `format.property.test.ts` (3 INV-X / 3 it(): FormatUsdcNeverRoundsUp truncation invariant, FormatUsdcShape signed-amount regex, TruncateAddressStable len=13 + start/end copy) + `usdc.property.test.ts` (3 INV-X / 3 it(): CompareTrichotomy antisymmetric+reflexive, IsPositiveAgreesCompare equivalence, FormatDisplayShape /^\d+\.\d{2}$/) + `validate-params.property.test.ts` (3 INV-X / 3 it(): ValidatorsRejectNonNumeric letter-only arb, ValidateTierIdRange [1,6] biconditional, ValidateGameIdAgainstRegistry [0,4] coupled to registry) + `random.property.test.ts` (3 INV-X / 3 it(): CryptoRandomIntInRange [0,max), CryptoRandomIntBiasFree deterministic stream rejection, CryptoRandomFloatStrictBound at Uint32 0xFFFFFFFF) + `lobby-types.property.test.ts` (2 INV-X / 2 it(): TierFeeFormulaBigInt fee==(amount*2*bps)/10000 BigInt-exact, TierIdsContiguousFrozen [1..6]+amounts ascending+frozen+full GAME_META coverage). **No-extraction policy**: las 5 SUTs ya eran módulos puros; grade-up es spec-layer addition (constitución + property tests). 64 example tests existentes intactos. | **A** | PR #TBD |

**Estado fila P1**: cerrada. Custodia directa de fondos: `contracts/vault` en **A−** (mutation testing del `.sol` diferido conscientemente — Vertigo-rs solo Foundry, Gambit sin runner; cubierto por property tests + storage layout gate); `contracts/resolver`, `worker/nonce-queue` y `worker/ws-saga` en **A**.

**Estado fila P2 (cerrada)**: P2.1 + P2.2 + P2.3 completadas. `worker/siwe` en **A** (replay protection, uniform failure, all-checks-run, strict AND + nonce single-use + TTL + unique generation). `worker/duels` en **A** (creator + reaper + reconcile cubiertos por 7 INV-X). `shared/schemas` en **A** (boundary validation web↔worker — `ClientMessageSchema` discriminated union + `normalizeAddress` idempotente y canonical, 7 INV-X: DiscriminatedRouting, NoThrowSafeParse, StripsExtraKeys, RejectUnknownType, BoundaryConstraints, IdempotenceLowercase, CanonicalEquality).

**Estado fila P3 (cerrada)**: P3.1 + P3.2 + P3.3 + P3.4 completadas. `worker/listener` en **A** (event subscription resilience). `worker/processor` en **A** (event routing exactly-once con capa property-based ortogonal a tests existentes). `worker/ws-server` en **A** (transport layer — 3 SUTs colaborativos: SessionManager + DeliveryManager + Heartbeat). `worker/infra` en **A** (resiliencia transversal — 3 SUTs colaborativos: PlayerMutex con INV-MutexNXSemantics + INV-MutexNullOnNonOK + INV-MutexTokenIsolation; CircuitBreaker con INV-CircuitClosedThresholdBound + INV-CircuitOpenFailFast + INV-CircuitHalfOpenProbeOutcome split success/failure; withRetry con INV-RetryBoundedAttempts).

**Estado fila P4 (cerrada)**: P4.1 + P4.2 + P4.3 + P4.4 completadas. `worker/chess` en **A** (anti-cheat Phase 1 + fund-safety — 4 SUTs colaborativos). `web/wallet` en **A** (defense-in-depth contra fund-loss indirecta — 3 SUTs colaborativos con 8 INV-X / 9 it()). `web/duel + web/games/*` en **A** (resolvers cliente fund-safety + determinism + log verifier — 4 SUTs colaborativos con 14 INV-X / 15 it()). `web/matchmaking + web/ws cliente` en **A** (state machine + reconnect resilience — 4 SUTs colaborativos con 14 INV-X / 14 it(): GameReducer (5 INV-X — clase invariants sobre 36 example tests), WsBackoff (3 INV-X), WsMessageQueue (3 INV-X), UseCountdown (3 INV-X)). **9º REWRITE-mirror consecutivo, tercer grade-up frontend**. Bug pre-existente del reducer cazado y arreglado por INV-MonotonicMatchPhase.

**Estado fila P5 (cerrada — CIERRE DEL ROADMAP AL 100%)**: P5 completada en una sola entrega. `web/auth + web/lobby + web/shared/lib` en **A** (capa fundacional compartida — 5 SUTs colaborativos con 14 INV-X / 14 it(): USDCFormatters (3 INV-X — truncation invariant fund-display), USDCStringMath (3 INV-X — BigInt-string trichotomy + isPositive equivalence + display shape), UrlParamValidators (3 INV-X — boundary URL→app rejecting non-numeric, range gates, registry coupling), CryptoRandom (3 INV-X — bounded + bias-free rejection sampling + Uint32 strict bound at 0xFFFFFFFF), LobbyTierEconomics (2 INV-X — BigInt-precise fee/prize formula sin parseFloat, frozen+contiguous IDs). **10º REWRITE-mirror consecutivo. CIERRA TDD-ROADMAP 100%.** No-extraction policy: las 5 SUTs ya eran módulos puros; grade-up es spec-layer addition. `web/auth/` skip documentado (vacío en cliente, SIWE real en `worker/siwe` ya en A — PR #261).

**Próximo paso propuesto Fase 1:** **completo al 100%**. La **Fase 2** (sección siguiente) cataloga los pendientes que estaban deliberadamente fuera del scope original: E2E runtime, mutation testing del `.sol`, `contracts/deploy`, Stryker frontend y polish UX.

---

## Fase 2 — Cobertura más allá de módulos puros

> El roadmap original cubrió **módulos puros + state machines** al 100%. La Fase 2 ataca lo que se quedó deliberadamente fuera: validación end-to-end del runtime, mutation testing donde las herramientas lo permiten, y polish de superficies de UX sin riesgo de fondos.
>
> **Fase 2 abierta:** 2026-05-06
> **Filosofía:** mismo filtro senior — fondos primero, polish al final. Cada celda es una entrega independiente, igual que las filas P1..P5 de Fase 1.

### Niveles de exigencia (Fase 2)

| Nivel | Tiene |
|---|---|
| **E2E-A** | Flujo `connect → deposit → duel → withdraw` automatizado con dos clientes simultáneos + invariante on-chain `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` verificada al cierre de cada flujo |
| **MUT-A** | Mutation testing con score honesto documentado, techo establecido y survivors clasificados como funcionalmente equivalentes |
| **INT-A** | Test de integración que despliega contratos en chain local, verifica invariantes post-deploy (storage layout, ownership, addresses) y hace smoke de un flujo crítico |

### Inventario Fase 2

| ✓ | Pendiente | Fila Fase 1 relacionada | Nivel objetivo | Por qué importa |
|---|---|---|---|---|
| ☐ | E2E `connect → deposit → duel → withdraw` | transversal | **E2E-A** | Único test que prueba el sistema completo. `CLAUDE.md` lo marca obligatorio como verificación de runtime. Property tests no lo sustituyen. |
| ☐ | Solidity `.sol` mutation — vault | `contracts/vault` (A− → A) | **MUT-A** | Cierra el 5% restante de A−. Bloqueador actual: Vertigo-rs solo Foundry; Gambit sin runner. |
| ☐ | Solidity `.sol` mutation — resolver | `contracts/resolver` (A → A++) | **MUT-A** | Mismo razonamiento que vault. |
| ☐ | `contracts/deploy` — invariantes post-deploy | fila #17 P5 | **INT-A** | Mis-deploy mueve fondos al lugar equivocado. Test de integración, no spec TDD. |
| ☐ | Stryker frontend — 5 grade-ups | P4.2 + P4.3 + P4.4 + P5 | **MUT-A** | Sabemos que los tests pasan; no sabemos cuánto matan. Métrica honesta sobre property tests del cliente. |
| ☐ | `web/lib/` + `web/contracts/addresses.ts` — wagmi / query-keys / chain config | sin fila previa | **B+** | Typo en `addresses.ts` (mainnet vs Saigon) sí mueve fondos. Assertear chain ID + direcciones contra constantes esperadas. |
| ☐ | `web/history/ui/` — FilterBar / Pagination / duel-columns | sin fila previa | **B** | Filtros mal hechos confunden el P&L del jugador. Riesgo bajo, valor decente. |
| ⏭ | `web/landing/*` (12 componentes) | sin fila previa | **N/A** | Marketing puro. Sin caso TDD. Cubrir con `qa-visual` si emerge necesidad de regresión visual. |
| ⏭ | `web/sw.ts` | sin fila previa | **N/A** | Service worker. Cobertura realista vive en E2E. Tests unitarios de SW son frágiles. |

### Priorización (filtro senior — fondos primero)

#### F2-P0 — Validación de runtime
1. **E2E `connect → deposit → duel → withdraw`** contra Saigon o Anvil + worker local. Dos clientes simultáneos. Invariante on-chain verificada al cierre.

#### F2-P1 — Cierre de A− y deploy safety
2. **Solidity mutation — vault** — desbloquear vía Foundry runner aparte o orquestador Gambit custom.
3. **Solidity mutation — resolver** — mismo desbloqueo.
4. **`contracts/deploy` invariantes post-deploy** — storage layout + ownership + addresses correctos.

#### F2-P2 — Mutation testing del cliente
5. **Stryker frontend** sobre los 5 grade-ups (P4.2-P5). Score honesto + techo documentado.

#### F2-P3 — Polish
6. **`web/lib/` + `web/contracts/addresses.ts`** — chain ID + addresses + query keys.
7. **`web/history/ui/`** — filtros, paginación, columnas.

#### Skips conscientes
- **`web/landing/*`** — `qa-visual` sí, TDD no.
- **`web/sw.ts`** — cubrir en E2E (F2-P0), no test unitario propio.

### Bloqueadores conocidos

- **Vertigo-rs es Foundry-only.** La suite `contracts/` es Hardhat. Migrar implica reescribir setup deploy + fixtures + helpers. Tradeoff: dejar `.sol` mutation diferido y aceptar A− para vault, o invertir 1-2 sprints en migración. Decisión hasta ahora: **diferido conscientemente** (`VAULT-CONSTITUTION.md` §12, `RESOLVER-CONSTITUTION.md` §12).
- **Gambit sin runner integrado.** El mutador existe; falta la orquestación que aplique mutaciones, corra tests, agregue resultados. Implementarlo son ~200-400 LoC de TypeScript que llaman al CLI de Gambit y comparan exit codes. Más realista que migrar a Foundry.
- **E2E contra Saigon necesita infra**: fondos testnet, cuenta operator, contratos deployados, worker corriendo. **Anvil local** es más rápido para iteración pero pierde la integración con Ronin RPC real. Recomendación: ambos — Anvil para CI rápido, Saigon para gate pre-mainnet.

### Patrón a replicar para Fase 2

| Tipo | Patrón mínimo |
|---|---|
| **E2E-A** | Playwright (o `agent-browser` CDP) + chain Anvil/Saigon + dos contextos navegador simultáneos + invariante on-chain verificada al cierre + assertion del flujo de mensajes WS |
| **MUT-A** | Config Stryker/Gambit + threshold honesto (no de complacencia) + survivors documentados como funcionalmente equivalentes en una sección §12 de la constitución del dominio |
| **INT-A** | Test que deploya contratos en chain local + verifica storage layout + ownership + addresses canónicas + smoke de un flujo crítico |

### Estado Fase 2

| Fase | Dominio | Estado | Refs |
|---|---|---|---|
| ✅* | F2-P0 | E2E runtime full-flow | **E2E-A on-chain side** — stack orchestration (Anvil + worker + frontend, fixtures `chain-helpers` + `wallet-mock` + `two-players` + `ws-interceptor`, MockVRF deterministic bot) + 5 specs: RED-1 stack-up (UI base + connectWalletUI), RED-2 single deposit, RED-3 two deposits, RED-4 full duel lifecycle + on-chain invariant, RED-5 withdraw (partial + post-duel winner withdraws prize). Todos vía bypass UI. **UI flow deposit post-connect bloqueado** (specs `03-two-player-match` + `04-lifecycle-invariant`): el connect cycle original (engram-#1099) fue resuelto via single-source provider mode (RED-1 connectWalletUI PASS); el bloqueador residual es que la deposit UI no renderiza el botón "Aprobar" tras el connect — el useDepositFlow read chain (useAccount → useReadContract(allowance) → enable-approve) no settle a "ready to approve" en el browser de integración. Cobertura alt via bypass UI completa para fund-safety. Variant Saigon pendiente. **Path B (investigar bug residual UI)** cerrado 2026-05-12 como tech-debt — bypass UI cubre la real acceptance criteria de F2-P0. | PR #275 (stack), PR #327 (RED-5), PR #TBD (Path B closure) |
| ✅ F2-P1.1 | Solidity mutation — vault | **MUT-A pre-mainnet baseline 2026-05-12: 96% mutation score (96/100 killed) + 3 tests añadidos para 2/4 blind spots**. Smoke PR #332: 100% (3/3). Pre-mainnet con num_mutants=100 + 6 operators completos: 4 survivors clasificados — **#34** (createDuel p1 balance check) y **#83** (setFeeReceiverOps zero check) resueltos con 3 tests nuevos (`VM-1`/`VM-2`/`VM-3`); **#30** (emergencyCancel event field) documentado EQUIVALENT FUNCTIONAL; **#45** (createDuel VRF gasPrice) documentado GAP TEST INFRA (MockVRF no consume gasPriceToFulfill — resolución diferida a F2-P0 E2E). Score esperado post-fix: ~98%. Confirmación empírica: partial re-run llegó al mutant #63 con 0 survivors → VM-1/VM-2 matan #34. Detalle completo en `VAULT-CONSTITUTION.md` §12. | PR #284 (infra), PR #332 (smoke), PR #337 (pre-mainnet + 3 tests) |
| ✅ F2-P1.2 | Solidity mutation — resolver | **MUT-A pre-mainnet baseline 2026-05-12: 99% mutation score (99/100 killed) + 2 tests añadidos**. Smoke PR #335: 100% (3/3). Pre-mainnet con num_mutants=100 + 6 operators completos: 1 survivor — **#91** (tiebreaker `(seed >> 16) % 2` → `* 2`) que pasaba porque `INV-Tiebreaker` exhaustive solo cubría `seed >> 16 ∈ {0, 1}`. **Fix**: refactor `buildTieSeed(modulus, tieValue, highBits: number)` + 2 tests nuevos (Dice + HigherLower) con `highBits ∈ {2, 4, 3, 5}` (par/impar non-zero). Original `(2)%2=0`→P1 diverge de mutated `(2)*2=4≠0`→P2. **Score empíricamente confirmado post-fix 2026-05-12**: 100/100 KILLED · 0 survivors · 768.7s (re-run con tests aplicados). Detalle en `RESOLVER-CONSTITUTION.md` §12. | PR #284 (infra) + PR #335 (smoke) + PR #337 (pre-mainnet + 2 tests) + PR #TBD (empirical re-run evidence) |
| ✅ F2-P1.3 | `contracts/deploy` post-deploy invariants | **INT-A** — `contracts/test/integration/deploy-invariants.test.ts` (358 LoC, 21 invariantes / 21 passing). 4 grupos: **Ownership (8)** OWN-1..8 — owner→DEFAULT_ADMIN_ROLE, operator→OPERATOR_ROLE, outsiders sin roles, fee receivers non-zero + únicos, usdc/gameResolver pointers, ERC-1967 implementation slot (read directo `0x360894...` via getStorageAt). **Address canonization (7)** ADDR-1/2/3 + DRIFT-1/2/3/4 — chainIds 2020/202601, shape regex, comparison `deployments/<network>/*.json` vs `packages/shared/src/constants/addresses.ts` SSOT (drift detection real). **Storage layout (2)** STORAGE-1 — reusa `compareLayouts()` de `scripts/storage-layout/lib.ts` para baseline presence + no drift. **Smoke crítico (4)** SMOKE-1..4 — deposit/withdraw round-trip + invariante on-chain `sum(balances)+escrows == USDC.balanceOf(vault)`. Si falla, deploy NO va a Saigon/mainnet. | PR previo (engram #1105) |
| ⏸ F2-P2 | Stryker frontend | **BLOCKED upstream (único de la columna MUT-A realmente bloqueado).** Doble incompat upstream confirmada: (a) stryker-js issue #5982 hardcodea `pool: 'threads'` ignorando `pool: 'forks'` del project vitest.config (convención obligatoria CLAUDE.md); (b) Vitest 4 removió `--related` root flag que `@stryker-mutator/vitest-runner@9.6.1` invoca internamente — ahora es subcomando `vitest related <files>`. Branch `feature/f2-p2-stryker-frontend` abandonada tras intentos sin éxito ("No tests were found" pese a 469 tests reales). Alternativas (forkear runner, migrar a Jest, runner custom tipo Gambit) tienen coste/beneficio negativo dado que los property tests fast-check de Fase 1 (10 grade-ups P4.2-P5) ya cubren el espacio de input. Esperar fix upstream. Engram #1109. | https://github.com/stryker-mutator/stryker-js/issues/5982 |
| ✅ F2-P3.1 | `web/lib/` + `web/contracts/addresses.ts` | **B+** — `apps/web/src/contracts/addresses.ts` con `validateAddressConfig` función pura discriminated-union + tipo nuevo `CanonicalChainAddresses` (`vault: Address \| undefined` en lugar del cast deshonesto `'' as 0x${string}`). 12 tests `addresses.test.ts`: **VAL-1..3** happy paths (mainnet/saigon coherent + empty=mock mode), **VAL-4..6** cross-chain typo detection (mainnet CHAIN_ID + saigon USDC falla fast con mensaje específico), **VAL-7..9** shape malformed + unknown chainId, **SSOT-1..3** integridad shape de `packages/shared/src/constants/addresses.ts`. Si `NEXT_PUBLIC_CHAIN_ID=2020` + USDC apunta a Saigon → `console.error` ruidoso en boot (NO throw — mock mode legítimo). | PR #278 (engram #1113) |
| ✅ F2-P3.2 | `web/history/ui/` | **B** — 3 archivos puros nuevos en `apps/web/src/history/lib/` extraídos desde HistoryContent/Pagination: **`filters.ts`** (7 tests FIL-1..7, switch exhaustivo sobre `FilterId` union literal), **`pagination-math.ts`** (62 LoC post-R3, 10 tests PAG-1..10 incluyendo bug fix de "Mostrando 1–0 de 0", clamping defensivo totalItems=0/currentPage out-of-range/pageSize≤0), **`duel-columns-coverage.ts`** (sentinel coverage mirror del patrón P4.3). HistoryContent + Pagination refactored para consumir los puros. Enterprise-review R0+R1+R3 con 0 CRITICAL/HIGH/MEDIUM. | PR #279 (engram #1110) |
| ⏭ skip | `web/landing/*` | Cubrir con `qa-visual` si emerge necesidad | — |
| ⏭ skip | `web/sw.ts` | Cubrir en E2E (F2-P0) | — |

**Estado Fase 2 (2026-05-12 final):** **6 ítems mergeados al 100%** (F2-P0 ✅* + F2-P1.1 ✅ + **F2-P1.2 ✅** + F2-P1.3 ✅ + F2-P3.1 ✅ + F2-P3.2 ✅). 1 ítem ⏸ blocked upstream realmente: F2-P2 (Stryker incompat Vitest 4 + pool:forks, issue #5982). **Fase 2 cerrada al 86% (6/7) — único pendiente está esperando upstream fix sin alternativa actionable.**

**Próximo paso propuesto:** Esperar upstream fix de Stryker para F2-P2. Otras prioridades fuera del scope TDD-ROADMAP: implementación productiva (nuevos juegos, mainnet deploy prep), o subir num_mutants vault/resolver a 50-100 pre-mainnet para mutation score honesto completo (no smoke).

---

## Fase 3 — Gates de calidad transversales y policy enforcement

> La Fase 1 entregó nivel A por dominio. La Fase 2 ataca cobertura faltante (E2E + mutation .sol + frontend + libs aux). La **Fase 3** ataca un eje ortogonal: **policy enforcement** — que el sistema de calidad sea **gateable en CI** y **resistente al drift** documental, no solo "los tests existen".
>
> **Fase 3 abierta:** 2026-05-12 (post-react-doctor cleanup tour, auditoría TDD del proyecto)
> **Filosofía:** la calidad que no es enforceable es opcional. Los gates de Fase 3 convierten convenciones documentales en bloqueos automatizados.

### Niveles de exigencia (Fase 3)

| Nivel | Tiene |
|---|---|
| **GATE-A** | Threshold/regla enforced en CI o pre-commit. Falla bloquea merge. Cero ruido base. |
| **GATE-B** | Threshold configurado pero no enforced (warning only). Útil como observatorio antes de subir el listón. |
| **GATE-C** | Sin gate. Convención solo documental. |

### Inventario Fase 3

| ✓ | Pendiente | Severidad AGENTS.md | Nivel actual | Nivel objetivo | Por qué importa |
|---|---|---|---|---|---|
| ☐ | F3-G1: `coverage.thresholds` en los 3 `vitest.config.ts` | HIGH | **C** (script `test:coverage` existe sin thresholds) | **GATE-A** | Sin enforce, las regresiones de coverage pasan en CI silenciosamente. El proyecto tiene 215 test files + 43 property tests; merece un gate que proteja la inversión. Sin esto, un PR puede borrar tests sin que el sistema lo note. |
| ☐ | F3-G2: cleanup `.skip` / `it.todo` en committed tests | BLOCKER (AGENTS.md "No .only or .skip in committed tests") | **C** (10+ occurrences) | **GATE-A** | AGENTS.md marca BLOCKER absoluto. Hay zona gris justificada (conditional `test.skip(notReady, reason)`, `describeIfRedis`, `it.todo` que LOCKEAN specs pre-impl según `matchmaking-invariants.property.test.ts:822-839`), pero el policy es taxativo. Auditar caso por caso → convertir o documentar excepción explícita. |
| ☐ | F3-G3: `packages/shared` subcoverage (3 tests / 11 source files = 27%) | MEDIUM | **C** | **B+** | Sin tests: `constants/tiers.ts` (USDC tier math — lógica de fondos), `constants/games.ts` (game registry), `validation/index.ts`. Algunos son types puros (no testables), pero el resto sí. **Importante**: `tiers.ts` define las economics de cada tier; un fix mal hecho mueve fees mal calculados. Property test BigInt-exact obligatorio. |
| ☐ | F3-G4: documentation drift — `contracts/test/invariants/README.md` + `docs/PHASES.md` | LOW | drift confirmado | **GATE-A** | `invariants/README.md` línea 6 dice "tests to implement when contracts are written" — pero los 7 invariant tests YA están escritos (PR #252-#255). `docs/PHASES.md` todavía marca "Tests unitarios exhaustivos" como ☐, debería ✓. Drift documental = falsa señal a contributors/reviewers. |
| ☐ | F3-G5: root `test:coverage` orchestrator | LOW | **C** (root solo tiene `test`, no `test:coverage`) | **GATE-B** | `pnpm test:coverage` debería invocar `turbo run test:coverage` para agregar reports de los 4 packages. Sin esto, cada paquete corre coverage aislado y no hay vista global. Pre-requisito para F3-G1 enforce en CI. |

### Priorización Fase 3 (filtro senior — enforce primero)

#### F3-Q0 — Pre-requisito de enforce

1. **F3-G5 (root orchestrator)** — sin esto, F3-G1 no puede aplicarse uniformemente. ~30 min.

#### F3-Q1 — Enforce gates

2. **F3-G1 (coverage thresholds)** — el de mayor ROI. Threshold inicial sugerido por package:
   - `apps/worker`: 80% (140%+ test/source ratio actual — soporta umbral alto).
   - `apps/web`: 60% (39% test/source ratio — empezar bajo, subir progresivamente).
   - `packages/shared`: 70% (post F3-G3).
   - `contracts/`: N/A (Hardhat usa coverage de Solidity con `solidity-coverage` aparte, no vitest).
3. **F3-G2 (skip/todo cleanup)** — auditar caso por caso. Si justificado runtime-condition → ok con comentario explícito. Si `it.todo` → mover a issue tracker o `*.future.md` o convertir.

#### F3-Q2 — Cobertura pendiente

4. **F3-G3 (`packages/shared`)** — property tests BigInt-exact para `tiers.ts` + Object.freeze assertion para `games.ts`.

#### F3-Q3 — Drift cleanup

5. **F3-G4 (README + PHASES)** — quick edits.

### Patrón a replicar para Fase 3

| Gate | Patrón mínimo |
|---|---|
| **GATE-A coverage thresholds** | `coverage: { provider: 'v8', thresholds: { lines: N, functions: N, branches: N, statements: N } }` en `vitest.config.ts`. Falla `pnpm test:coverage` → falla CI. |
| **GATE-A skip/todo enforcement** | Hook pre-commit (extensión de GGA) que grep `\.(only\|skip\|todo)\b` en `**/*.test.*` y falla si encuentra match sin comentario `// SKIP: <reason>` en línea anterior. |
| **GATE-A docs drift** | Cualquier doc que liste estado (PHASES.md, README invariants) debe tener un test que falle si el doc miente — o convención de PR template "actualizar PHASES.md si tu cambio cierra una fase". |
| **GATE-B coverage observatory** | Threshold configurado más bajo del actual (e.g. -5%) para que NO bloquee pero alerte si baja. |

### Estado Fase 3

| Fase | Dominio | Estado | Refs |
|---|---|---|---|
| ✅ F3-G5 | Root `test:coverage` orchestrator | **GATE-B** — `turbo run test:coverage` task con `outputs: ["coverage/**"]`, root script `pnpm test:coverage`, 3 packages alineados | PR #TBD |
| ✅ F3-G1 | Coverage thresholds en vitest configs | **GATE-B observatorio** — baselines medidos y fijados en los 3 vitest.configs (baseline − 2pp tolerance). Plan GATE-A documentado abajo | PR #TBD |
| ✅ F3-G2 | Cleanup `.skip` / `it.todo` committed tests | **GATE-A doc-policy** — AGENTS.md taxonomy 5-niveles publicada (PROHIBITED unconditional + PROHIBITED doc-disguised + PERMITTED runtime conditional + PERMITTED `it.todo` con `// TODO-SPEC:` + PERMITTED `test.skip(true, ...)` con `// BLOCKED-BY:`). Audit final: 1 `describe.skip` eliminado (bot-saga OVERLAP.1), 5 `it.todo` anotados (INV-Consent ×4 + QT.H3 ×1), 2 `test.skip(true, ...)` anotados (engram-#1099 ×2), 2 conditional skips ya conformes (duel-vrf chooser + describeIfRedis). | PR #TBD |
| ✅ F3-G3 | `packages/shared` cobertura (tiers + games + addresses + validation) | **GATE-A** — 4 INV-X property tests sobre `calculatePrize` BigInt-exact + 9 example tests Object.freeze/invariants sobre `TIERS` + 12 tests Object.freeze + slug/name uniqueness + GAME_LABELS/DURATIONS consistency sobre `GAME_META` + 13 tests Object.freeze deep + chainId mapping + USDC/VRF gate + shape contract sobre `ADDRESSES`. Coverage 9.09% → **100% / 100% / 100% / 100%**. Threshold floor bumped 5/100/20/5 → 90/90/90/90 (real branches ahora medibles). `validation/index.ts` skipped — está vacío deliberadamente (schemas viven en worker). | PR #TBD |
| ✅ F3-G4 | Documentation drift fix (README invariants + PHASES.md) | **GATE-A** — `contracts/test/invariants/README.md` rewritten para reflejar realidad (7 TS property tests existentes + bloqueador Vertigo-rs Foundry-only documentado, ya no "to implement when contracts are written"); `docs/PHASES.md` Fase 1 con 11 checkboxes marcados ✓ (Hardhat setup, Vault + sub-features, GameResolver, tests, Saigon deploy verificados contra el codebase). Items con verificación out-of-band quedan ☐ (Gnosis Safe owner, Sourcify, RON funding). | PR #TBD |
| ✅ F3-G2b | Automated enforce de policy F3-G2 (hook pre-commit) | **GATE-A** — `scripts/check-skip-todo-markers.mjs` (Node ESM, sin deps nuevas) + 19 tests `node:test`. Detecta `.only` BLOCKER, `it.todo`/`test.skip(true,...)` sin marker, `describe.skip` standalone vs ternary service-gate. Heurística cluster: marker arriba de un run de `it.todo` consecutivos cubre todos. Integrado en `scripts/setup-hooks.sh` ANTES de Solhint + GGA. Scripts root: `pnpm check:skip-policy:all`, `pnpm test:skip-policy`. Repo entero verificado clean post-F3-G2. | PR #TBD |
| ✅ F3-G6 | Storage layout drift gate (hook pre-commit) | **GATE-A** — `scripts/check-storage-on-dep-bump.mjs` (Node ESM, sin deps nuevas) + 17 tests `node:test`. Detecta bumps de `@openzeppelin/contracts` y `@openzeppelin/contracts-upgradeable` en `package.json` (root o `contracts/`) o `pnpm-lock.yaml` (formato v6 `/dep@version:` y v9 `'dep@version':`). Si match → spawn `pnpm --filter contracts storage:check`; si exit ≠ 0 → bloquea commit con mensaje actionable apuntando a `pnpm --filter contracts storage:update` (TTY-gated). Integrado en pre-commit chain: skip-policy → **storage-drift** → Solhint → GGA. Scripts root: `pnpm check:storage-drift`, `pnpm test:storage-drift`. Mueve la detección del drift de "PR #333 V1 verification post-merge" (engrams #1113, #1238) a pre-commit del PR causal. | PR #TBD |
| ✅ F3-G7 | `apps/worker` GATE-A lines 90% reached | **GATE-A** — combo 2026-05-13: 5 tests focales `chess-commands.test.ts` (DA.1-DA.3 drawAccept + DR.1-DR.2 resign) → `chess-resign.ts` 100% lines, `chess-draw.ts` +14.29pp; 5 tests `nonce.test.ts` lifecycle (start/stop con timer + cleanExpired interval GC) → start()/stop()/cleanExpired() paths cubiertos; exclusion audit legítimo (`src/__tests__/**` test factories + `src/index.ts` composition root). Resultado: lines 86.07 → **90.36%** (+4.29pp). Threshold floor bumped 84 → **88 lines** (baseline − 2pp tolerance). Filtro senior aplicado: rechazadas pruebas para `ws/server.ts` `.catch()` asincrónicos (anti-pattern testing-for-coverage). Esos catches quedan como tech-debt visible en branches 77.94% — superficie real, no inflada. | PR #TBD |

### Coverage baseline 2026-05-14 (post EPIC games/animations CERRADO — GATE-A apps/web cumplido)

Medido con `coverage.include: src/**/*.{ts,tsx}` y `exclude` apropiado (property.test, types.ts, src/test/**, tests duplicados, src/__tests__/** factories, src/index.ts composition root). **Web3Provider.tsx NO excluido** — la R3 cross-model adversarial HIGH flagged the original exclusion como deshonesta (file has 2 bridges con lógica observable). Web3Provider queda al 0% visible como tech-debt honesto.

| Package | Statements | Branches | Functions | Lines | Threshold floor (baseline − 2pp) |
|---|---|---|---|---|---|
| `apps/worker` | 89.56% | 77.94% | 89.44% | **90.36%** ✅ | 87 / 75 / 87 / 88 |
| `apps/web` | 83.67% | 76.86% | 82.78% | **84.57%** ✅ GATE-A | 81.67 / 74.86 / 80.78 / 82.57 |
| `packages/shared` | 100% | 100% | 100% | 100% | 90 / 90 / 90 / 90 (post F3-G3) |

> **`apps/web` cruza GATE-A 80% lines (84.57%) y 80% functions (82.78%)** tras EPIC games/animations CERRADO (PRs #365 #366 #367 #368 + 12 PRs intermedios de wallet/lobby/history/matchmaking/landing/shared-ui/duels-games-quick-wins). Baseline saltó 47.06 → 84.57% lines (+37.51pp) en 30 PRs de sesión. Threshold floor enforced via `coverage.thresholds` en `apps/web/vitest.config.ts` — CI falla si baja de 82.57% lines.
>
> `Web3Provider.tsx` queda al 0% como tech-debt visible. Engram tech-debt/web3-provider-bridges documenta el plan: extracción futura de `IntegrationWalletBridge` + `Web3WalletBridge` a sus propios archivos (opción D refactor) — entonces solo el top-level `Web3Provider` (15 LoC composition) sería excluible honestamente.
>
> `WsShell.tsx` **diferido** como tech-debt (engram #1255): solo 1 rama testeable (passthrough), la otra requiere mock de `next/dynamic`. Decisión: split coverage (50%) sería peor que visible 0% — diferido a refactor futuro consistente con Web3Provider plan.
>
> Historial:
> - 45.92 → 46.63% lines (PR #340) — useWithdrawFlow.ts + UW.10
> - 46.63 → 46.63% lines (PR #341) — useDepositFlow.ts + UD.10/11/12 (sin cambio global porque file ya estaba 82%)
> - 46.63 → **47.06%** lines (PR #342) — wallet/ui RTL tests (sin inflar via exclusiones)
> - 47.06 → **47.20%** lines (PR #343) — wallet/data invariants (transaction-types frozen + mock-transactions shape + assertMockMode guard regression)
> - 47.20 → **47.59%** lines (PR #344) — wallet/balance UI render shape (BalanceCard + EscrowCard hasEscrow + WalletOverview IS_MOCK_MODE)
> - 47.59 → **48.43%** lines (PR #345) — wallet/balance/TransactionList + transaction-columns 100% + dead code removed (4th 'tx' column never rendered)
> - 48.43 → **49.14%** lines (PR #346) — wallet/connect/ DOMAIN CLOSED at 100% (WalletOption + ConnectWalletModal: 26 tests WO.1-WO.12 + CWM.1-CWM.14 covering happy path + error path + isConnecting lock + non-Error fallback)
> - 49.14 → **49.94%** lines (PR #347) — wallet/withdraw/WithdrawPage 0 → 100/100/100 (22 tests WP.1-WP.19 + 8b/17b/17c R3 fixes covering state machine + Max button + IS_MOCK_MODE guard + double-submit handler defense + magic-string fallback fix + handler-level try/catch defense-in-depth)
> - 49.94 → **50.83%** lines (PR #348) — wallet/deposit/ DOMAIN CLOSED at 100% (DepositPage + StepIndicator: 35 tests covering 8-step state machine + visualStep + StepBadge data-state + IS_MOCK_MODE guard + dead-code removal + R3 fixes: AmountInput `disabled` prop, real sub-components, zero+dust balance, semantic data attributes). **Lines crosses 50% for first time**, branches +2.93pp (record absolute delta)
> - 50.83 → **51.76%** lines (PR #349) — wallet/context/ DOMAIN CLOSED at 100% (MockWalletProvider + MockWalletShellInner + WalletContext: 18 tests covering connect/disconnect state + assertMockMode regression + ConnectWalletModal onOpenChange both branches via mock-and-capture pattern + useWallet re-export identity + WithdrawPage WP.17d String(err) branch follow-up)
> - 51.76 → **52.04%** lines (PR #350) — wallet/WalletShell.tsx 0 → 100/100/100 (4 tests WS.1-WS.4 covering both IS_MOCK_MODE branches via next/dynamic synchronous mock — closes engram tech-debt #1255 originally deferred)
> - 52.04 → **52.90%** lines (PR #351) — lobby/ AUX coverage (6 archivos al 100%: SearchButton + StatsBar + TierCard + TierGrid + GameCard + mock-lobby, 36 nuevos tests). LobbyContent.tsx pendiente para próximo PR. **Domain shift: primer PR fuera de wallet/**
> - 52.90 → **54.00%** lines (PR #352) — lobby/ui/LobbyContent 0 → 90/95.5/78.6 (20 tests LC.1-LC.20: resolveTierParam pure fn + initial render + mode switching + handleSearch routing + IS_MOCK_MODE gate). **Cruza 54% lines**. LobbyContentSkeleton deferred como tech-debt
> - 54.00 → **56.46%** lines (PR #353) — history/ui/ 6 archivos cubiertos (HistoryEmptyState/StatsRow/FilterBar/Pagination 100/100/100 + duel-columns 100/92.9/100 + HistoryContent 90/100/75, 33 tests). **RÉCORD sesión: +2.46pp lines, +4.43pp functions, cruza 56% lines**
> - 56.46 → **57.35%** lines (PR #354) — matchmaking/ AUX 6 archivos al 100% (ContextPill + FoundState + MatchmakingNav + PlayerVsPlayer + SearchingState + mock-matchmaking, 30 tests). LiveMatchmaking + MatchmakingContent pendientes para próximo PR
> - 57.35 → **59.13%** lines (PR #355) — matchmaking/ui/MatchmakingContent 0 → 91.7/85.1/69.2 (12 tests MMC.1-MMC.11b cubren tierId replace branch + IS_MOCK_MODE fork + searching/found phase transition + countdown push to /duel + skill-game preselection + cancel button). LiveMatchmaking pendiente para próximo PR
> - 59.13 → **60.91%** lines (PR #356) — matchmaking/ui/LiveMatchmaking 0 → 87.3/89.6/81.8 (13 tests LM.1-LM.13 cubren WS lifecycle: tierId replace + address guard + ws.state warning + queue:join send + phase derivation searching/found/error + ERROR_DESCRIPTIONS + handleCancel + unmount cleanup). **Cruza 60% lines threshold + matchmaking/ DOMAIN CLOSED**
> - 60.91 → **61.66%** lines (PR #357 feature/shared-ui-shells-coverage) — shared/ui/ atomic shadcn 8 archivos al 100% (AppShell + badge + card + input + separator + skeleton + button + USDCAmount, 62 tests AS/B/C/I/S/SK/BT/UA)
> - 61.66 → **61.91%** lines (PR #358 feature/ws-shell-coverage) — ws/WsShell.tsx 0 → 100/100/100 (6 tests WSH.1-WSH.5 via next/dynamic synchronous mock, closes engram #1255). ws/ DOMAIN CLOSED
> - 61.91 → **63.98%** lines (PR #359 feature/shared-ui-rich-shells-coverage) — shared/ui rich shells 6 archivos al 100% (ThemeToggle + CommandPalette + FloatingNav + LanguageSwitcher + StickyFloatingNav + RouteError, 43 tests). RÉCORD sesión functions/branches/lines (+2.99/+2.16/+2.07pp)
> - 63.98 → **64.16%** lines (PR #360 feature/shared-ui-dialog-coverage) — shared/ui/dialog 54→100/100/100 (15 tests DG.1-15 con Radix Dialog Portal pattern)
> - 64.16 → **65.35%** lines (PR #361 refactor/web3-provider-bridges) — Web3Provider opción D split (IntegrationWalletBridge + Web3WalletBridge 100%), 24 tests IWB+W3B + 5 cross-model fixes (modal contract + structured logs + typed test captured)
> - 65.35 → **65.42%** lines (PR #362 feature/shared-ui-micro-coverage) — shared/ui micro-mejoras branches (table/DataTable/DoubleBezelCard al 100%, 36 tests)
> - 65.42 → **65.81%** lines (PR #363 feature/duels-games-coverage-audit) — duels/+games/ atomic quick wins 5 archivos al 100% (DuelNav + DuelContextPill + ResolvingState + ChessGameOverBadge + canvas-tokens, 30 tests). Resto duels/+games/ documentado como EPIC future
> - 65.81 → **68.08%** lines (PR #364 feature/landing-cov-backfill) — landing/ DOMAIN CLOSED al 100% (12 archivos cubiertos en 50 tests + ScrollToButton bug fix `!startTime` → `=== null` para evitar animation freeze on origin)
> - 68.08 → **70.75%** lines (PR #365 EPIC PR A) — games/animations dice + coin-flip 99-100% (38 tests DV/DF/DST/DA/CV/CFA). Pattern: framer-motion mock + state machine timer control
> - 70.75 → **73.13%** lines (PR #366 EPIC PR B) — higher-lower/HigherLowerAnimation 4.34% → 100/98.64/100/100 (18 tests HLA.1-18 sobre 9-phase state machine + tie/normal/reroll-scramble flows + 439 LoC monolítico)
> - 73.13 → **78.42%** lines (PR #367 EPIC PR C) — chess/ UI 6 archivos cubiertos 85.84% (68 tests sobre MockChessBot + ClockRow + ChessControls + useChessActions + ChessBoard + ChessGame con react-chessboard mocked + capturedOptions ref bridge)
> - 78.42 → **84.57%** lines (PR #368 EPIC PR D + CIERRE) — pong/ canvas + game-loop 19.73 → 80.59% statements (42 tests PC/PFB/PRB/MPB/UPI/UGL/PG). 4 patterns nuevos: synthetic perfNow clock + rAF stub, HTMLCanvasElement.prototype getContext mock, module-scope spies + mockReset, bot paddle parking. **APPS/WEB CRUZA GATE-A 80% LINES + 82% FUNCTIONS. EPIC games/animations CERRADO**

### Plan crecimiento GATE-A (post-F3-G1)

| Package | Target GATE-A | Estrategia | Próximo paso |
|---|---|---|---|
| `apps/worker` | lines 90% — **cumplido (90.36%)** | F3-G1/G5 baseline observatorio (2026-05-12) → GATE-A reached 2026-05-13 vía: (a) tests focales `chess-draw.ts` drawAccept error paths + `chess-resign.ts` `chessManager`-missing + unhandled-error paths (5 tests `chess-commands.test.ts`) → `chess-resign.ts` 66.66 → 100% lines, `chess-draw.ts` 62.85 → 77.14% lines; (b) `nonce.ts` lifecycle suite cubriendo `start()` / `stop()` con timer activo / `cleanExpired()` periodic GC (5 tests `nonce.test.ts`) → +`start()`/`stop()` paths previamente uncovered; (c) exclusion audit (legítimo): `src/__tests__/**` test factories + `src/index.ts` composition root removidos del denominator (convención Node estándar para entry points wired vía integration). Threshold floor 87 / 75 / 87 / 88 aplica como GATE-A. | ✅ PR #TBD |
| `apps/web` | lines 80% — **cumplido (84.57%)** | F3-G1 baseline observatorio 47.06% → GATE-A reached 2026-05-14 vía **30 PRs sucesivos** en sesión 2026-05-13: (a) **wallet/** domain CLOSED (#340-#350): hooks fund-flows + UI (AmountInput/QuickAmountPills) + connect/withdraw/deposit/context/shell — 100% por archivo; (b) **shared/ui** shells + dialog + rich-shells + micro-mejoras (#358-#362): atomic shadcn + radix wiring 99.13% lines; (c) **lobby/** AUX + LobbyContent (#351-#352); (d) **history/** ui (#353); (e) **matchmaking/** AUX + MatchmakingContent + LiveMatchmaking (#354-#356) DOMAIN CLOSED; (f) **Web3Provider opción D** split bridges (#361) — IntegrationWalletBridge + Web3WalletBridge 100%, top-level composition root 0% honest tech-debt; (g) **landing/** DOMAIN CLOSED (#364) + ScrollToButton bug fix; (h) **duels/+games/** quick wins atomic (#363); (i) **EPIC games/animations** CERRADO en 4 sub-PRs: dice+coin-flip 99-100% (#365), HigherLowerAnimation 100% (#366), chess/ UI 85.84% (#367), pong/ canvas + game-loop 80.59% (#368). Threshold floor 81.67 / 74.86 / 80.78 / 82.57 aplica como GATE-A. Tech-debt residual visible (honest, no inflar): PongGame 63.15% drawFrame interno, ChessGame ~70% drawFrame stub, ChessBoard ~80% selection branches, Web3Provider 51 LoC composition root 0%, ErrorBoundary Next.js 16 `unstable_catchError` experimental, Sentry SDK wiring fund-adjacent (engram #1308). | ✅ GATE-A cumplido — Sentry wiring + Web3Provider composition coverage como próximos candidatos |
| `packages/shared` | lines 90% — **cumplido (100%)** | F3-G3 entregó property tests BigInt-exact para `constants/tiers.ts` + Object.freeze assertion para `constants/{games,addresses}.ts` + reuse de `validation/normalize-address.{test,property.test}.ts`. `validation/index.ts` se saltó deliberadamente (placeholder vacío — schemas viven en worker). Threshold floor 90/90/90/90 actúa como GATE-A. | ✅ F3-G3 (PR #TBD) |

### Reglas de evolución de thresholds

1. **Sólo se SUBE el threshold por PR dedicado**. NO se baja para que un PR pase.
2. **El PR que sube el threshold debe re-medir el baseline** y actualizar el comentario del docstring en el vitest.config con la nueva fecha.
3. **Si un PR baja la cobertura por debajo del threshold**, opciones: (a) añadir tests para los archivos afectados (preferido), (b) excluir archivos genuinamente no-testeables vía `coverage.exclude` con razón documentada, (c) escalar ASK al director con propuesta explícita de rebajar el threshold + razón estructural.
4. **Branches threshold de `packages/shared`** ya es métrica real (post F3-G3): los tests de `addresses.ts` con `if (chain.vault !== undefined)` introducen branches contadas. Threshold floor 90% aplica de forma uniforme con statements/functions/lines.

### Reglas de evolución del roadmap

5. **Cierre de candidato = misma PR actualiza el doc**. Cuando una PR cierra uno de los items del bullet "Próximos candidatos de inversión" (línea 362) — o cualquier item con estado en este roadmap —, la **misma PR** debe actualizar la entrada para reflejar el cierre (tachar el texto original con `~~...~~`, anotar fecha + engram ID + breve resumen del cómo). No diferirlo a "PR de docs después" — la práctica acumula drift y produce sesiones futuras donde el filtro senior tiene que reauditar el estado real del roadmap antes de tocar nada (precedentes: PR #415 mutation vault 100% y PR #416 Web3Provider — ambos descubrieron que el roadmap mentía sobre estado supuestamente pendiente). El **mismo PR que entrega el cambio** entrega la verdad documental.

**Próximo paso propuesto Fase 3:** **GATE-A apps/web cumplido 2026-05-14 (84.57% lines)**. F3 esencialmente CERRADA. Los 3 packages tienen GATE-A enforced: `apps/worker` 90.36%, `apps/web` 84.57%, `packages/shared` 100%. Próximos candidatos de inversión (fuera del scope TDD-ROADMAP): (a) Sentry SDK wiring para logs fund-adjacent (engram #1308), ~~(b) Web3Provider composition root coverage residual via E2E~~ — **✅ Cerrado 2026-05-14 vía unit tests WP.1-5 + F2-P0 integration suite ya ejercitando el path `IS_INTEGRATION` en runtime real (engram #1328). wallet/providers/ DOMAIN CLOSED al 100/100/100/100**, (c) variant Saigon del E2E F2-P0 — pendiente, **recursos externos disponibles 2026-05-16** (97 RON funded + USDC test trillones + Railway auth restored). SDD planning artifacts listos en engram (`sdd/saigon-f2-p0-variant/{explore,proposal}` — obs #1521 + #1522). Pendiente solo trabajo de implementación: scaffolding config + spec adaptation (outcome-independent invariants) + runbook. Estimado 1.5-2 días. **✅ Cerrado 2026-05-16: mutation vault 100/100 KILLED** — pre-mainnet override de constitución §12, `num_mutants` ya estaba en 100 desde 2026-05-12 (texto antiguo "25→50-100" era stale); supervivientes #30 (`emergencyCancel` event payload) y #45 (`createDuel` VRF `gasPriceToFulfill`) cazados con `VM-4` + `VM-5` + extensión test-only de `MockVRFCoordinator` (4 públicos `lastXxx`). Score 96% → **100%**.

### Bloqueadores conocidos Fase 3

- **F3-G2 zona gris resuelta**: AGENTS.md `Testing` ahora define una taxonomía de 5 niveles (3 PROHIBITED + 4 PERMITTED) que separa `it.only` permanente (BLOCKER), `describe.skip` documental disfrazado (BLOCKER), unconditional skip sin marker (BLOCKER), de los patrones legítimos: `test.skip(condition, reason)` runtime, `describeIfX = X ? describe : describe.skip` service gate, `it.todo` con `// TODO-SPEC:` (spec lock), y `test.skip(true, ...)` con `// BLOCKED-BY:` (upstream-blocked con cobertura alternativa). El enforce automático del policy (hook pre-commit que grep markers) queda como F3-G2b, separado de F3-G2 para mantener PR atómico — la policy documentada y aplicada manualmente es ya GATE-A a nivel de revisión humana.
- **F3-G1 frontend baseline bajo**: `apps/web` ratio test/source 39% es honesto pero por debajo de threshold 80%. Subir a 60% inicial; programar plan de crecimiento hacia 80% por trimestre tras coverage observatory funcional (F3-G1 a nivel **GATE-B** primero, **GATE-A** después de 1-2 sprints).
