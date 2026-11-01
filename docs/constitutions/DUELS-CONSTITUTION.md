# Duels — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-11-01. ✅ All SUTs exist: creator.ts, duel-reaper.ts, reconcile.ts, state.ts; key patterns verified: SKILL_GAME_TYPES, nonceQueue.enqueue, EmergencyCancelResult, readContract. ✅ Intent flow verified in the worker: events/intent-tracking.ts, matchmaking/intent-index.ts, operator/abi/vault-intents.ts. ❌ Not verified: property test file existence and INV-X traceability. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del ciclo de vida del duelo desde `DuelCreated` on-chain hasta `resolve`/`payout`/`emergencyCancel`. Tres sub-componentes: `DuelCreator`, `DuelReaper`, `reconcileDuelState`.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro del dominio `worker/duels` debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

`worker/duels` es el **orquestador del ciclo de vida del duelo** entre el saga (`worker/ws-saga`) que negocia el match y la liquidación on-chain (`contracts/vault` + `contracts/resolver`). Tres responsabilidades, tres archivos:

- `DuelCreator` (en `apps/worker/src/duels/creator.ts`) — única fuente de transacciones operator hacia el vault: `createDuel`, `resolveSkillDuel`, `resolveSkillDuelDraw`, `emergencyCancel`, `cancelDuel`. Toda escritura pasa por `NonceQueue.enqueue`.
- `DuelReaper` (en `apps/worker/src/duels/duel-reaper.ts`) — barrido periódico que detecta duelos zombie (stuck en ACTIVE más allá del timeout) y los resuelve: self-heal si on-chain ya cerró, `emergencyCancel` si pasó el block threshold, no-op si demasiado pronto.
- `reconcileDuelState` (en `apps/worker/src/duels/reconcile.ts`) — barrido one-shot de arranque que sincroniza el `DuelStateManager` in-memory con el estado on-chain. Cierra el gap entre downtime y eventos perdidos.

Apoyan en:
- `DuelStateManager` (en `apps/worker/src/duels/state.ts`) — espejo in-memory; **no** es source of truth, **es** caché coherente con el chain.
- `NonceQueue` (P1.3) — serializa nonces del operator wallet.
- `IMatchmakingQueue` + `ISessionManager` — fronteras hacia matchmaking (clear inDuel) y WS notifications.

**NO crean** balances, **NO firman** mensajes SIWE, **NO calculan** ganadores (eso lo hace el contrato vault con seed VRF). Son orquestadores con efecto side-effect controlado: enviar tx + actualizar state mirror tras confirmación.

> *"Operator-driven lifecycle con on-chain authority" es la imagen mental correcta. El `DuelCreator` propone (envía tx); el blockchain dispone (vault valida y emite evento); el `DuelStateManager` espeja (in-memory mirror). El `DuelReaper` y `reconcileDuelState` son las redes de seguridad cuando el espejo se desincroniza — uno periódico para duelos vivos, otro one-shot al arrancar.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Componente | Significado | Si falla |
|---|---|---|---|---|
| 1 | **INV-NonceQueueSerialization — Toda tx pasa por la cola** | Creator | Cualquier método público de `DuelCreator` que envía tx (`createDuel`, `resolveSkillDuel`, `resolveSkillDuelDraw`, `emergencyCancel` ≥1, `cancelDuel`) invoca `nonceQueue.enqueue` al menos una vez antes de que `walletClient.writeContract` se ejecute | Operator wallet desincroniza el nonce → tx con nonce reusado revierte → cascade failure de duelos hasta que la cola se reinicia |
| 2 | **INV-VrfFeeBoundary — Skill = 0, VRF > 0** | Creator | Para juegos skill (chess, etc. ∈ `SKILL_GAME_TYPES`), `simulateContract.value === 0n` exacto. Para juegos VRF (CoinFlip, Dice, HigherLower), `value > 0n` (fee estimado del coordinator o fallback `parseEther('0.5')`) | Skill duel con `value > 0` → operator quema RON sin propósito (vault skipea VRF) → drift de fondos. VRF duel con `value === 0` → revert `InsufficientFunds` o pending VRF colgado |
| 3 | **INV-EmergencyCancelDiscriminated — Discriminated union, no '0x' sentinel** | Creator | `emergencyCancel(duelId)` resuelve a un valor del tipo `EmergencyCancelResult = { status: 'sent' \| 'already_handled' \| 'too_early', ... }` o lanza. Reverts permanentes (`DuelNotActive`, `EmergencyCancelTooEarly`, `AccessControl`, `InsufficientFunds`, `Ownable`) NO se reintentan; transient errors retry exponencial hasta 3 attempts | Caller no distingue "ya cerrado" de "todavía no" → reaper retry-bombardea o se queda atascado. `'0x'` sentinel se confunde con tx hash válido y rompe el `waitForTransactionReceipt` downstream |
| 4 | **INV-PerDuelIsolation — Un error no aborta el tick** | Reaper | Si `handleStaleDuel(duelᵢ)` lanza, los duelos restantes `duelⱼ (j≠i)` se procesan igual. `tick()` itera secuencialmente con try/catch por duelo, no early return | Un duel zombie con RPC error congelaría el reaper para todos los demás → backlog de zombies → fondos congelados sin cancelación |
| 5 | **INV-OnChainAuthority — Read antes de mutar** | Reaper | Para todo duel candidate, `publicClient.readContract` se llama ANTES de cualquier mutación in-memory (`duelState.resolveDuel`, `duelState.cancelDuel`) o tx side-effect (`creator.emergencyCancel`). Sin readContract success, NO mutación | Reaper basa decisiones en estado in-memory stale (e.g., evento perdido) → cancela un duel que en realidad ya resolvió on-chain → in-memory contradice chain → próximo evento corrompe state |
| 6 | **INV-StaleAndBlockBoundary — Boundaries inclusive `>=`** | Reaper | Un duel se considera stale syss `now - createdAt >= timeout` (timeout = `reaperInstantTimeoutMs` o `reaperSkillTimeoutMs` según tipo). `emergencyCancel` se invoca syss `blocksElapsed >= reaperEmergencyTimeoutBlocks`. Boundaries son inclusive — el momento exacto cuenta | Off-by-one en boundaries: el duel cumple TIMEOUT exacto pero queda fuera (mutation `>` permite escape de la lógica) → duels colgados un tick extra. Mismo en bloques |
| 7 | **INV-StartupReconciliation — On-chain truth gana en arranque** | Reconcile | Para cada duel in-memory ACTIVE, el `onChainStatus` determina determinísticamente: `ACTIVE`→no-op, `RESOLVED`→`resolveDuel` + `clearDuel`×2, `CANCELLED`→`cancelDuel` + `clearDuel`×2, `PENDING`/desconocido→error log + skip. RPC error en `duelᵢ` no afecta `duelⱼ` | In-memory state corrupto al arrancar tras downtime → matchmaking ofrece duelos a players ya emparejados o ya cancelados → cross-contamination de slots |

## 2. Flujo conceptual en 4 fases

```
[1] CREATE              DuelCreator.createDuel(p1, p2, gameType, tier)
                        ├─ skill?     → value=0n, no VRF lock
                        └─ VRF?       → estimateVrfFee(), acquire VRF lock (testnet)
                        nonceQueue.enqueue(key, fn(nonce) → simulate + write)
                        wideLogger.operatorTx({ action: 'createDuel', hash, success })
                        on testnet: waitForReceipt + delay 3s + fulfillPendingVrf

[2] RUN                 vault emite DuelCreated; processor mete duel en DuelStateManager (ACTIVE)
                        VRF callback ó skill-resolve ó timeout/cancel (out-of-scope de §1)

[3] REAP-PERIODIC       DuelReaper.tick() cada reaperIntervalMs
                        for staleDuel in activeDuels.filter(now - createdAt >= timeout):
                          status = readContract(duels(duelId))
                          ├─ RESOLVED         → resolveDuel + clearMatchmaking      (self-heal)
                          ├─ CANCELLED        → cancelDuel + clearMatchmaking       (self-heal)
                          ├─ ACTIVE && blocks >= threshold → emergencyCancel
                          │                                  ├─ sent       → wait receipt + reapDuel
                          │                                  ├─ too_early  → no-op (retry next tick)
                          │                                  └─ already_handled → reapDuel sin wait
                          ├─ ACTIVE && blocks < threshold   → soft-timeout pending (no-op)
                          └─ otro              → log error + skip

[4] RECONCILE-STARTUP   reconcileDuelState (one-shot al arrancar tras event replay)
                        for activeDuel in duelState.getActiveDuels():
                          status = readContract(duels(duelId))
                          ├─ RESOLVED  → resolveDuel + clearDuel×2 (self-heal de evento perdido)
                          ├─ CANCELLED → cancelDuel + clearDuel×2  (self-heal de evento perdido)
                          ├─ ACTIVE    → no-op (estado coherente)
                          ├─ PENDING   → error log + skip (estado anómalo, slot no inicializado)
                          └─ unknown   → error log + skip
```

**La frontera entre fase [3] y [4] es metodológica.** Reaper corre periódicamente bajo presión (operator wallet activo, fondos en juego, players esperando). Reconcile corre una vez al arrancar bajo presión cero (no hay players nuevos hasta que esto termina). Los dos comparten el patrón **"on-chain authority + per-duel isolation"** (INV-OnChainAuthority + INV-PerDuelIsolation), pero reaper añade el `emergencyCancel` flow porque tiene autoridad para mover fondos cuando el chain está stuck.

### Diagrama de capas

```mermaid
flowchart LR
    Saga[ws-saga.createDuelSaga] -->|p1, p2, gameType, tier| Creator[DuelCreator.createDuel]
    Creator -->|enqueue| NQ[NonceQueue]
    NQ -->|simulate + write| Vault[Vault.createDuel]
    Vault -->|DuelCreated event| Processor[events/processor]
    Processor -->|addDuel| State[DuelStateManager ACTIVE]
    Vault -->|VRF or skill resolve| Processor2[events/processor]
    Processor2 -->|resolveDuel/cancelDuel| State

    Reaper[DuelReaper.tick] -.periódico.-> State
    Reaper -->|readContract| Vault2[Vault.duels]
    Reaper -->|emergencyCancel| Creator2[DuelCreator.emergencyCancel]
    Creator2 --> NQ2[NonceQueue]
    NQ2 --> Vault3[Vault.emergencyCancel]
    Reaper --> Notify[notifyPlayer × 2]
    Reaper --> ClearMM[matchmaking.clearDuel × 2]

    Recon[reconcileDuelState] -.al arrancar.-> State
    Recon -->|readContract| Vault4[Vault.duels]
    Recon --> ClearMM2[matchmaking.clearDuel × 2]
```

**Lectura rápida**: izquierda = creación (saga → vault). Centro = state mirror (DuelStateManager). Derecha = redes de seguridad (Reaper periódico + Reconcile arranque). Las dos redes leen on-chain ANTES de mutar in-memory — eso es INV-OnChainAuthority.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| NonceQueue (#1) | Cada método público envuelve `walletClient.writeContract` dentro de `nonceQueue.enqueue(key, fn(nonce) → ...)` | El `simulate` previo dentro del callback usa el mismo `nonce` que se asigna al write — atómicos bajo el lock de la cola | Tests example: 19 tests en `creator.test.ts` cubren cada método; property test pin abusa todos los métodos con un arbitrary |
| VrfFeeBoundary (#2) | `isSkillGame(gameType)` (Set lookup O(1) sobre `SKILL_GAME_TYPES`) controla la rama: skill saltea `estimateVrfFee` y pasa `0n` literal | El contrato vault verifica `msg.value` solo para juegos VRF — `value > 0` en skill es desperdicio pero no failure on-chain | Property test sobre todo `gameType` ∈ {0..N} verifica el boundary exacto |
| EmergencyCancel (#3) | El return type `EmergencyCancelResult` es discriminated union — el compilador fuerza al caller a switchar sobre `status` | Lista `PERMANENT_REVERTS` en una constante; `.some(includes)` es O(k) sobre 5 strings; permanente → `throw err`, no continue al retry | Logger estructurado distingue `_not_active`, `_too_early`, `_permanent_revert`, `_failed` para auditoría |
| PerDuelIsolation (#4) | `for (const duel of staleDuels)` con try/catch interno — el throw nunca cruza la frontera del for | El `tick()` exterior tiene su propio try/catch que loggea pero no propaga — incluso si el for tuviera leak, el setInterval no se rompe | El error counter `errors++` se reporta en `scan_complete` log para alerting |
| OnChainAuthority (#5) | `await this.publicClient.readContract(...)` es la PRIMERA línea de `handleStaleDuel`/loop body de `reconcile` — sin success no se entra al switch | Validación de tuple shape (`length >= DUEL_FIELD.CREATED_BLOCK + 1`) antes de leer índices — un RPC malformado lanza, no devuelve datos basura | Tests con RPC throw verifican que no hay mutación posterior |
| StaleAndBlockBoundary (#6) | `now - duel.createdAt >= timeout` con `>=` literal. Misma forma para `blocksElapsed >= BigInt(threshold)` | Distintos timeouts por gameType (`reaperInstantTimeoutMs` vs `reaperSkillTimeoutMs`) — chess es lento por design, no se confunde con coinflip | Mutation kill test (`MK-R-3`, `MK-R-4`) pin el `>=` exacto frente a `>` |
| StartupReconciliation (#7) | Branching exhaustivo sobre `DuelStatus` (if/else if con casos `ACTIVE`, `RESOLVED`, `CANCELLED`, `PENDING`); el `else` final loggea error y skipea. Defense in depth adicional: tuple-shape guard `Array.isArray + length >= STATUS+1` antes de indexar (espejo de reaper) | Try/catch por duelo dentro del for — RPC error en duel #1 no aborta duel #2 | Log `reconcile:complete` reporta `staleCleared` + `errors` para post-mortem |

> *Si una capa cae por bug, la siguiente atrapa. El dominio toca el wallet operator y los fondos escrowed — cualquier crack aquí puede congelar fondos de players o doble-cobrar fees.*

## 4. Diferencia con un orquestador ad-hoc (alma del módulo)

Lo que un orquestador ad-hoc (un `if zombie then cancel` inline en `events/processor.ts` con returns tempranos) hace y `worker/duels` **NO** hace:

| Orquestador ad-hoc | worker/duels |
|---|---|
| `walletClient.writeContract(...)` directo | Toda escritura pasa por `nonceQueue.enqueue` |
| `if (now - duel.createdAt > 30s) await emergencyCancel(...)` (sin readContract) | `readContract` primero, switch sobre status, luego mutación |
| Retry indefinido en cualquier error | Retry exponencial 3 attempts SOLO para transient; permanente → throw inmediato |
| Mismo timeout para chess y coinflip | `reaperInstantTimeoutMs` vs `reaperSkillTimeoutMs` distintos |
| `if (txHash === '0x') ...` sentinel | Discriminated `{ status: 'sent' \| 'already_handled' \| 'too_early' }` |
| `tick()` con un solo try/catch global → un error rompe todo | Try/catch per duel + try/catch wrapping del tick |
| Reconcile = nada al arrancar (depende de event replay puro) | Reconcile one-shot que cierra el gap de eventos perdidos |
| Skill duel con `value = vrfFee` (overpay innecesario) | Skill literal `0n`, vault skipea VRF |

> *Si algún feature roza la columna izquierda, se rechaza. El dominio es disciplina sobre la frontera operator-vault, no flexibilidad de implementación.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test property-based** que cubre el espacio completo (combinations de gameTypes, ages, blocks, statuses, errors)
- Flujo observable: `wideLogger.operatorTx({ action, txId, hash, success })` por cada tx, `reaper:scan_complete { reaped, errors }` por tick
- `EmergencyCancelResult` discriminated union — el compilador fuerza switch exhaustivo en el caller
- `SKILL_GAME_TYPES` es `Set<number>` const compartido entre `creator.ts` y `duel-reaper.ts` — no diverge la definición
- Autoridad clara: Creator firma, Reaper monitorea, Reconcile arranca. Sin overlap

**Rechazan sin pestañear:**
- `walletClient.writeContract` directo sin pasar por la cola — operator wallet desincroniza
- Reaper que muta in-memory ANTES de leer on-chain — propaga corrupción del mirror
- Retry indefinido en errores — operator se queda atrapado en un duel zombie permanente
- `'0x'` sentinel para "no se envió" — colisiona con tx hash válido downstream
- Tests que solo cubran happy path. **El dominio vive y muere en su path zombie/error**
- Cualquier aproach que considere "el chain hace los checks por nosotros" — el chain valida invariantes ON-CHAIN; el worker garantiza que las TXS que envía son consistentes con el state mirror y respeta el lifecycle

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si dos `createDuel` concurrentes intentan firmar con el mismo nonce?
2. ¿Qué pasa si un skill game pasa `value > 0n` a la simulación (overpay)?
3. ¿Qué pasa si `emergencyCancel` revierte con `DuelNotActive` — se reintenta o se devuelve `already_handled`?
4. ¿Qué pasa si `emergencyCancel` revierte con un error transient — cuántas veces reintenta?
5. ¿Qué pasa si un duel del batch del reaper arroja RPC error — los demás duels se procesan?
6. ¿Qué pasa si el reaper basa una decisión en in-memory state SIN leer on-chain — qué se rompe?
7. ¿Qué pasa si un duel está exactamente en el boundary de timeout (`now - createdAt === timeout`) — se considera stale?
8. ¿Qué pasa si `blocksElapsed === reaperEmergencyTimeoutBlocks` exacto — se invoca emergencyCancel?
9. ¿Qué pasa si el RPC falla durante reconcile para un duel — los demás siguen reconciliándose?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del dominio ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `creator.property.test.ts` (3 INV-X), `duel-reaper.property.test.ts` (3 INV-X), `reconcile.property.test.ts` (1 INV-X agrupado) | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `creator.test.ts` (19 tests + VRF lock), `duel-reaper.test.ts` (R.1-R.12 + MK-R-1..14 mutation kills), `reconcile.test.ts` (RC.1-RC.7), `state.test.ts` (basic) | Casos canónicos con nombres + boundary cases + mutation kills explícitos |
| **Defensa en código** | NonceQueue obligatoria, switch exhaustivo sobre status, try/catch per duel, discriminated `EmergencyCancelResult`, `SKILL_TYPES_SET` compartido | §3, una capa por sección, comentada con su rol |

**Regla de oro**: cualquier change futuro de `creator.ts`, `duel-reaper.ts` o `reconcile.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/duels-grade-up-p2-2` (esta sesión)
- Constitución hermana: `docs/constitutions/WS-SAGA-CONSTITUTION.md` — la saga consume `DuelCreator.createDuel` (frontera saga↔creator)
- Constitución hermana: `docs/constitutions/NONCE-QUEUE-CONSTITUTION.md` — la cola que serializa todas las txs del operator
- Constitución hermana: `docs/constitutions/SIWE-CONSTITUTION.md` — la auth que precede a saga (mismo patrón estructural de constitución)
- Constitución hermana: `docs/constitutions/VAULT-CONSTITUTION.md` — el contrato que valida invariantes on-chain
- Skill: `.pi/skills/test-driven-development/SKILL.md` — property-based testing
- Skill: `.pi/skills/defi-security/SKILL.md` — threat model operator wallet (nonce reuse, fee drift)
- `docs/RONIN.md` — VRF coordinator API (estimateRequestRandomFee + fulfillPending para testnet)
- `docs/SECURITY.md` — vectores cubiertos (fund freeze, double-spend, operator desync)
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD

La constitución se traduce a tests en **cuatro capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Property-based Creator** | `creator.property.test.ts` (3 INV-X) | observable post-call | INV-NonceQueueSerialization, INV-VrfFeeBoundary, INV-EmergencyCancelDiscriminated |
| **Property-based Reaper** | `duel-reaper.property.test.ts` (3 INV-X) | observable post-tick | INV-PerDuelIsolation, INV-OnChainAuthority, INV-StaleAndBlockBoundary |
| **Property-based Reconcile** | `reconcile.property.test.ts` (1 INV-X distribuido en 3 it() blocks: empty + arbitrary mix + RPC isolation slice) | observable post-reconcile | INV-StartupReconciliation cubre los 4 status paths + RPC error isolation + early-return |
| **Adversariales narrativos** | `creator.test.ts`, `duel-reaper.test.ts`, `reconcile.test.ts`, `state.test.ts` | escenario nombrado + mutation kills | Casos canónicos del lifecycle + MK-R-1..14 explícitos |

Adicional: `reconcile.integration.test.ts` cubre integración con `DuelStateManager` real — esa capa NO valida los invariantes de §1, valida el wiring del módulo end-to-end.

## 10. Properties FUERA DE SCOPE en este dominio (rechazos conscientes)

`worker/duels` **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del dominio — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope | Dónde sí se testea |
|---|---|---|---|
| 1 | Vault revierte con error custom no listado | El contrato vault valida sus propios invariantes | `contracts/test/invariants/*` |
| 2 | VRF coordinator falla por timeout | Cubierto por el `VRF_FEE_FALLBACK` y por el reaper que detecta zombies | `creator.test.ts::5` (fallback) + reaper handles zombies |
| 3 | Operator wallet sin RON para gas | Capa upstream (alerting + balance monitor) | Out-of-MVP, evaluación post-launch |
| 4 | Doble `createDuel` con mismos players (idempotencia) | El vault valida con `OnlyOneActiveDuelPerPlayer` revert | `contracts/test/invariants/in-duel-consistency.invariants.test.ts` |
| 5 | Reaper mientras reconcile corre (race) | Reconcile es one-shot al arrancar ANTES de que el reaper se inicie; secuencia controlada en `worker/server.ts` | `worker/server.ts` startup tests (futuro P3.x) |
| 6 | Multi-instance worker (dos reapers concurrentes) | MVP es single-worker. Multi-instance requiere lock distribuido sobre `duelId` | Out-of-MVP, evaluación post-launch |
| 7 | Reaper interval drift bajo carga | `setInterval` en V8 mantiene cadencia; el `checking` flag previene overlap | `duel-reaper.test.ts::R.3` (concurrency guard) |
| 8 | DuelCreator simula bien pero write falla | Cubierto por el wide logger + `wideLogger.operatorTx({ success: false })` | `creator.test.ts` mutation pattern |
| 9 | DuelStateManager corruption por cleanup() agresivo | `cleanup()` solo borra resolved/cancelled con `resolvedAt < cutoff` | `state.test.ts::cleanup` tests |

> *Estos nueve rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test del dominio para race conditions multi-worker está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-NonceQueueSerialization | `creator.property.test.ts::INV-NonceQueueSerialization` (1 test: arbitrary method invocation → nonceQueue.enqueue called ≥ 1 vez) + `creator.test.ts::1, 2, 6, 12, 13, 14` |
| 2 | INV-VrfFeeBoundary | `creator.property.test.ts::INV-VrfFeeBoundary` (2 tests: arbitrary gameType → exact value semantics, fallback path on RPC failure) + `creator.test.ts::1, 2, 4, 5` |
| 3 | INV-EmergencyCancelDiscriminated | `creator.property.test.ts::INV-EmergencyCancelDiscriminated` (5 tests: success path 'sent', DuelNotActive→'already_handled', EmergencyCancelTooEarly→'too_early', arbitrary permanent→throw+1 attempt, transient→3 attempts max) + `creator.test.ts::6, 7, 8, 9, 10, 11, 16, 17, 18, 19` |
| 4 | INV-PerDuelIsolation | `duel-reaper.property.test.ts::INV-PerDuelIsolation` (1 test: arbitrary array of outcomes → all duels processed regardless of errors in others) + `duel-reaper.test.ts::R.10` |
| 5 | INV-OnChainAuthority | `duel-reaper.property.test.ts::INV-OnChainAuthority` (2 tests: RPC fails→no mutation; RPC succeeds→read order < mutation order) + `duel-reaper.test.ts::R.4, R.5, R.7` |
| 6 | INV-StaleAndBlockBoundary | `duel-reaper.property.test.ts::INV-StaleAndBlockBoundary` (2 tests: age vs timeout boundary, blocks vs threshold boundary) + `duel-reaper.test.ts::MK-R-3, MK-R-4` |
| 7 | INV-StartupReconciliation | `reconcile.property.test.ts::INV-StartupReconciliation` (1 test: arbitrary array of statuses → exact action counts; RPC errors isolated) + `reconcile.test.ts::RC.1-RC.7` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | Dos `createDuel` concurrentes mismo nonce | OUT-OF-SCOPE §10 (NonceQueue serializa — cubierto por NONCE-QUEUE-CONSTITUTION P1.3) |
| 2 | Skill game con `value > 0n` | `creator.property.test.ts::INV-VrfFeeBoundary` (skill→0n exacto) + `creator.test.ts::2` |
| 3 | DuelNotActive → reintento o already_handled | `creator.property.test.ts::INV-EmergencyCancelDiscriminated::DuelNotActive→already_handled` + `creator.test.ts::7, 16, 17` |
| 4 | Transient error retry count | `creator.property.test.ts::INV-EmergencyCancelDiscriminated::transient→3 retries max` + `creator.test.ts::10, 11` |
| 5 | RPC error en un duel del batch | `duel-reaper.property.test.ts::INV-PerDuelIsolation::arbitrary outcomes→all processed` + `duel-reaper.test.ts::R.10` |
| 6 | Reaper sin readContract | `duel-reaper.property.test.ts::INV-OnChainAuthority::RPC fails→no mutation` + `duel-reaper.test.ts::R.10` |
| 7 | `now - createdAt === timeout` exacto | `duel-reaper.property.test.ts::INV-StaleAndBlockBoundary::boundary inclusive` + `duel-reaper.test.ts::MK-R-3` |
| 8 | `blocksElapsed === threshold` exacto | `duel-reaper.property.test.ts::INV-StaleAndBlockBoundary::boundary inclusive` + `duel-reaper.test.ts::MK-R-4` |
| 9 | RPC fail durante reconcile | `reconcile.property.test.ts::INV-StartupReconciliation::RPC error in arbitrary slot→others reconcile` + `reconcile.test.ts::RC.6` |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const outcomes: DuelOutcome[] = ['rpc_error', 'resolved', 'rpc_error'];
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso vacío en P2.2**: el grade-up no encontró bugs nuevos — el código pre-existente (creator.ts 557 LoC, duel-reaper.ts 359 LoC, reconcile.ts 118 LoC) ya cumplía las 7 propiedades antes del property test. Esto es esperado en un grade-up de un módulo que ya pasó por iteraciones manuales — los property tests actúan como pin futuro contra mutaciones (mutation testing del reaper ya existe en `MK-R-1..14`).

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del dominio no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Tres archivos (creator + reaper + reconcile)** | Un solo `DuelManager` con todos los métodos | Separation of concerns: Creator firma, Reaper monitorea, Reconcile arranca. Cada uno tiene una sola razón de cambio (SRP). Reconcile es one-shot vs Reaper periódico — fundir los dos esconde el lifecycle |
| **NonceQueue obligatoria para toda tx** | Direct `walletClient.writeContract` con retry interno | Operator wallet tiene un solo nonce counter — dos writes concurrentes con el mismo nonce uno revierte. La cola serializa atomicamente write+nonce assignment; sin ella, se necesita lock por tx-method que duplica complejidad |
| **VRF lock en testnet, no producción** | Lock siempre | Producción Ronin VRF es async (callback en bloque siguiente). Testnet VRF coordinator stora pending requests in-memory — dos `createDuel` consecutivos colisionan el slot pending. El lock localiza el problema a testnet |
| **Discriminated `EmergencyCancelResult`** | `Promise<string \| null>` (null = ya cerrado) | TypeScript exhaustivity check sobre union types fuerza al caller a manejar los 3 paths. Null sentinel se confunde con tx hash inválido downstream y no diferencia "ya cerrado" vs "demasiado pronto" |
| **Permanent reverts list explícita** | Catch-all retry para todo | `DuelNotActive`, `EmergencyCancelTooEarly`, `AccessControl`, `InsufficientFunds`, `Ownable` no se resuelven con tiempo — retrying es waste de RON y nonce. La lista es una constante referenciable, audit-friendly |
| **Retry exponencial 3 attempts (1s, 2s)** | Lineal o más attempts | Backoff exponencial responde a transient RPC blips (~100ms-1s). 3 attempts ≈ 4s total — aceptable para un reaper periódico cada 5s. Más attempts retrasan el backlog del reaper |
| **`>=` boundary inclusive** | `>` exclusive | Semántica intuitiva: un duel "cumple" timeout en el momento exacto. El `>` deja un tick extra de espera por race condition — innecesario en un reaper que ya tolera reintentos |
| **Distintos timeouts por gameType** | Timeout único | Chess legítimamente tarda minutos (legal moves). CoinFlip resuelve en segundos. Un único timeout calibrado para chess deja zombies coinflip vivos por minutos. Lo opuesto cancela chess legítimos |
| **Reconcile one-shot vs reaper-on-startup** | Solo reaper, primer tick = reconcile | Reaper periódico filtra por staleness — en arranque, todos los duelos parecen "fresh" (createdAt es del DuelCreated event original, pero la app acaba de bootear). Sin reconcile separate, un duel resuelto durante downtime queda ACTIVE in-memory hasta que se ponga "stale" otra vez (~30s) — gap inaceptable |
| **PENDING como anomaly** | PENDING como ACTIVE | El status PENDING significa "slot existe pero no inicializado" — solo posible si el processor metió un duel en state que aún no fue minado. Reconcile no debe asumir nada; mejor logar y skipear que mutar in-memory en estado ambiguo |
| **`waitForTransactionReceipt` antes de mutar in-memory tras emergencyCancel sent** | Mutar in-memory inmediatamente tras enqueue | Si la tx revierte tras enqueue (gas, race con resolve), in-memory queda CANCELLED pero on-chain sigue ACTIVE → próximo evento DuelResolved es ambiguo. Wait receipt cierra el ciclo |

**Cuándo revisitar**: si el operator wallet tiene multi-tx-per-block ratios altos (>10/s), revisitar §13 row "NonceQueue obligatoria" — bulk submit con nonce range puede ser más eficiente. Si el reaper interval drift se vuelve un problema bajo carga, revisitar el guard `checking`.

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Duel** | Match 1v1 con USDC en escrow on-chain. Nace en `DuelCreated` evento, vive hasta `DuelResolved` o `DuelCancelled` |
| **Operator wallet** | Cuenta del worker que firma todas las txs hacia el vault. Custodia el nonce counter |
| **Nonce (operator tx)** | Counter incremental EVM. Diferente del nonce de auth (SIWE) — esos son strings random single-use |
| **VRF (Verifiable Random Function)** | Mecanismo para randomness on-chain auditable. Ronin VRF coordinator emite un `requestId`; cuando se fulfill, el contrato recibe el seed |
| **Skill game** | Juego determinado por habilidad del player (chess, tetris). NO usa VRF — el resolver compara replays |
| **Self-heal** | Patrón donde el componente periódico detecta drift entre in-memory y on-chain y corrige in-memory para que coincida con on-chain |
| **Zombie duel** | Duel stuck en estado ACTIVE in-memory más allá del timeout normal — VRF callback no llegó, evento perdido, etc. |
| **Stale** | Adjetivo aplicado a duel cuyo `now - createdAt >= timeout` — candidato a barrido del reaper |
| **emergencyCancel** | Función del vault que cancela un duel ACTIVE pasado un block threshold y refunda escrow a ambos players. Solo OPERATOR_ROLE puede llamarla |
| **Discriminated union** | Tipo TypeScript donde un campo `kind`/`status` distingue variantes; el compilador fuerza switch exhaustivo |
| **Boundary inclusive (`>=`)** | Comparación que incluye el valor exacto. `now - createdAt >= timeout` es true cuando son iguales |
| **Reconcile** | Proceso one-shot al arrancar que sincroniza in-memory con on-chain leyendo cada duel ACTIVE del state |
| **Wide logger** | Estructurado event log para operaciones críticas: `wideLogger.operatorTx({ action, hash, nonce, success, durationMs })` |
| **Per-duel isolation** | Patrón donde un error en `handleStaleDuel(duelᵢ)` no aborta el procesamiento de `duelⱼ (j≠i)` — try/catch local |
| **Soft timeout** | Estado en el cual un duel es stale pero no eligible aún para emergencyCancel (`blocksElapsed < threshold`). El reaper retiene en active list y reintenta next tick |
| **REGRESSION pin** | Test determinista que freezea un counterexample histórico. P2.2 no introduce pins porque no se encontraron counterexamples |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-PerDuelIsolation` para todo arreglo de outcomes) |
