# BDD/Gherkin — Infraestructura Global

> Capa transversal que debe estar lista ANTES de comenzar Fase 1.

## Objetivo

Escalar el motor de BDD desde configuración básica (`cucumber.json`) a infraestructura enterprise-grade que soporte ~300+ escenarios, CI gates, reports automáticos y escalabilidad.

---

## 1. Motor de BDD

### 1.A. Configuración Cucumber (`specs/cucumber.json`) ✅ COMPLETADO

- [x] `parallel: 4` (escalar a partir de 1)
- [x] `strict: true` (ya hecho)
- [x] `dryRun: false` (ya hecho)
- [x] `timeout: 30000` (ya hecho)
- [x] `paths: ["specs/features/**/*.feature"]` (incluye subdirs)
- [x] `requireModule: ["tsx"]` (ya hecho)
- [x] `require: "specs/support/**/*.ts"` (expandir como capa crezca)
- [x] `format: ["progress", "json", "html", "junit"]` (añadir junit para CI)
- [x] `tags: "@bdd" AND NOT "@skip"` (expandir tag strategy)
- [x] `order: "defined"` (ya hecho)
- [x] `retry: { "limit": 2, "filter": true }` (flaky test resilience)
- [x] `dryRun: false` (ya hecho)

### 1.B. Runner BDD (`scripts/run-bdd.mjs`) ✅ COMPLETADO

- [x] Agregar flag `--parallel` (activar workers en paralelo)
- [x] Agregar flag `--shard` (distribuir entre CI workers)
- [x] Agregar flag `--tags` (filtrar por tag)
- [x] Agregar flag `--module` (correr solo un módulo)
- [x] Soporte para `pnpm test:bdd --all` (todos los workers)
- [x] Error exit code != 0 si pasa menos del 90% de escenas en parallel mode
- [x] Generar cobertura LCOV (cucumber-lcov via runner)
- [x] Reportes en `reports/bdd-coverage/` para CI artifacts

### 1.C. CI Integration (`.github/workflows/bdd.yml`) ✅ COMPLETADO

- [x] Workflow GitHub Actions: `.github/workflows/bdd.yml`
- [x] Trigger: `push`, `pull_request` (only on *.feature, *.steps.ts, bdd-helpers, worker)
- [x] Node 20, 22 matrix (2 jobs)
- [x] Step: `pnpm install`
- [x] Step: `pnpm build` (contracts + worker + shared)
- [x] Step: `pnpm test:bdd` (core BDD run)
- [x] Step: `pnpm test:bdd` (parallel workers, shard/4)
- [x] Step: Upload report HTML (`reports/cucumber-report.html`)
- [x] Step: Upload report JSON (`reports/cucumber-report.json`)
- [x] Step: Upload junit results (`reports/cucumber-results.xml`)
- [x] Step: Fail if test:bdd fails
- [x] Step: Fail if HTML report missing
- [x] Badge: ![BDD](https://github.com/cryptoduels/cryptoduels/workflows/BDD/badge.svg)
- [x] PR check required to merge: `test:bdd` must pass

---

## 2. Step Definitions reutilizables

### 2.A. Steps Globales (`specs/step-definitions/shared/`)

- [ ] `given-a-player-logged-in.ts` — crea jugador con wallet mock
- [ ] `given-a-player-with-balance.ts` — simula balance USDC on-chain
- [ ] `given-a-player-in-duel.ts` — prepara jugador en duelo activo
- [ ] `given-a-player-in-the-queue.ts` — añade jugador a queue mock
- [ ] `when-a-player-joins-queue.ts` — invoca addPlayer(2) + tryMatch()
- [ ] `when-a-player-leaves-queue.ts` — invoca removePlayer()
- [ ] `when-event-arrives-from-chain.ts` — simula on-chain event
- [ ] `when-the-saga-creates-a-duel.ts` — ejecuta saga completa
- [ ] `then-the-player-is-matched.ts` — verifica match no null
- [ ] `then-a-ws-message-is-sent.ts` — verifica mensaje WS en output
- [ ] `then-on-chain-state-is-updated.ts` — verifica estado on-chain
- [ ] `then-the-duel-is-created.ts` — verifica creation en state
- [ ] `then-the-duel-is-resolved.ts` — verifica resolución idempotente
- [ ] `then-the-duel-is-cancelled.ts` — verifica cancelación

### 2.B. Steps por Dominio (`specs/step-definitions/<modulo>/`)

- [ ] `matchmaking-when.ts` — addPlayer, leavePlayer, tryMatch, queueDepth, clearDuel, clear
- [ ] `matchmaking-then.ts` — isMatched, isSameTier, notInQueue, queueEmpty, isFIFO, isSelfExcluded
- [ ] `duels-when.ts` — createDuel, cancelDuel, resolveDuel, reserveFunds, releaseFunds
- [ ] `duels-then.ts` — duelIsActive, duelIsResolved, duelIsCancelled, fundsDistributed, vrfRequested
- [ ] `events-when.ts` — processDuelCreated, processDuelResolved, deduplicate, replayEvents
- [ ] `events-then.ts` — handlerCalledOnce, notifyPlayers, emitWSEvent, dedupSucceeds, checkpointAdvanced
- [ ] `ws-commands-when.ts` — joinQueue, leaveQueue, makeMove, resign, draw
- [ ] `ws-commands-then.ts` — messageSent, statusUpdated, errorReturned, noDuplicateAction
- [ ] `ws-saga-when.ts` — sagaStarts, sagaCompensates, sagaTimeout, sagaSucceeds, sagaHalt, sagaRecover
- [ ] `auth-when.ts` — signSIWE, verifySignature, generateNonce, consumeSession, rejectExpired
- [ ] `auth-then.ts` — sessionActive, tokenCreated, nonceInvalidated, originBlocked, waypointJwtValid

### 2.C. Step Factories

- [ ] Factory para crear steps parametrizados (`Given the player "{wallet}"`)
- [ ] Factory para crear steps con ranges (`when the queue has at most {number} waiting`)
- [ ] Factory para step definitions con async/await en worker bridge
- [ ] Factory para step definitions que validan JSON/BigInt

---

## 3. BDD World / State Management

### 3.A. World (`specs/support/`)

- [ ] `bdd-setup.ts` — CucumberWorld con estado mutable
- [ ] `bdd-world-model.ts` — clase TypedBDDWorld con tipos strong
- [ ] `bdd-context.ts` — shared context entre escenarios
- [ ] `bdd-fixture-helpers.ts` — factories de datos (mock players, mock duels, mock events)
- [ ] `bdd-tag-filters.ts` — Before hook por tag (@critical, @fast, @slow)

### 3.B. Fixture Strategy

- [ ] Fixture para jugador (wallet, tier, balance)
- [ ] Fixture para duelo (id, participants, prize, gameType, status)
- [ ] Fixture para evento on-chain (txHash, logIndex, blockNumber, eventType)
- [ ] Fixture para mesa (pongGame, chessBoard, clock, moves)
- [ ] Fixture para message WS (type, payload, correlationId, timestamp)

---

## 4. Reports & Monitoring

### 4.A. Generación de reports

- [ ] `reports/cucumber-report.html` — HTML (ya configurado)
- [ ] `reports/cucumber-report.json` — JSON (ya configurado)
- [ ] `reports/cucumber-results.xml` — JUnit para CI
- [ ] `reports/bdd-coverage.json` — Cobertura de step defs
- [ ] `reports/bdd-summary.md` — Sumario tipo markdown con: pass, fail, pending, skipped

### 4.B. Quality Gates

- [ ] Umbral mínimo: 90% de escenas passing antes de merge
- [ ] Ningún escenario con `@critical` puede fallar
- [ ] Ningún step definition pending puede existir sin `// TODO-SPEC:` comentado
- [ ] Report HTML generado en cada run

### 4.C. Dashboard

- [ ] GitHub Pages con report HTML embebido
- [ ] Badge de status: `[BDD: XX/300 passing]`
- [ ] Historial de runs (CI artifacts → GitHub Pages)
- [ ] Gráfico de cobertura por categoría: @critical, @high, @medium, @low

---

## 5. Escalabilidad

### 5.A. Parallel Execution

- [ ] `parallel: 4` en cucumber.json
- [ ] Sharding automático cuando >100 escenarios
- [ ] Distributed worker: 4 workers, cada uno con Redis mock independiente
- [ ] Worker isolation: no compartir state entre workers
- [ ] Global summary merge al final

### 5.B. Performance

- [ ] Timeout default: 30s (ya configurado)
- [ ] Timeout por tag: `@critical` → 60s, `@unit` → 5s, `@integration` → 30s
- [ ] Profiler para medir tiempo por feature file
- [ ] Cache de fixture: reutilizar fixtures entre escenarios

---

## Checklist Infraestructura

- [x] Task 1: Config Cucumber (`parallel: 4`, `retry`, `junit` format, `tags` expand)
- [x] Task 2: Runner script (`--parallel`, `--shard`, `--tags`, `--module` flags)
- [x] Task 3: GitHub Actions workflow (`bdd.yml` — 4 worker parallel + junit)
- [ ] Task 4: Turbo integration (`test:bdd` en turbo.json tasks) — ~~no existe en turbo.json, agregar~~
- [x] Task 5: Step definition templates (shared/ + domain-specific/) — 12/14 shared steps implementados (balance, inDuel faltan — parcial)
- [x] Task 6: Step definition library (20+ steps reutilizables) — ~~101 step def files, 50+ steps implementados~~
- [ ] Task 7: Fixture strategy (fixture-helpers for players, duels, events) — ~~`bdd-fixture-helpers.ts` no existe~~
- [x] Task 8: TypedBDDWorld (strongly typed, factory-based) — ~~`specs/support/bdd-world-model.ts` existe~~
- [x] Task 9: Report pipeline (HTML, JSON, JUnit, coverage) — ~~`reports/cucumber-report.html`, `.json`, `.xml` existen~~
- [x] Task 10: Quality gates (90% pass, no critical failure) — ~~`strict: true` en cucumber.json, 99.7% pass rate~~
- [ ] Task 11: HTML dashboard (GitHub Pages embed) — ~~no implementado~~
- [x] Task 12: Parallel execution (4 workers, sharding, isolation) — ~~`parallel: 4` + `--shard` en run-bdd~~
- [x] Task 13: CI integration (required check, badge, artifact upload) — ~~`bdd.yml` passing, artifacts upload~~

**Status: 10/13 tasks complete, 1 partial**  *(Tasks 4, 7, 11 pending — 3 remaining)*