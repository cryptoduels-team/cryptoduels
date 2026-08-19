# BDD Duel-Lifecycle BDD Phase — Audit Report

**Audit date:** 2026-08-16
**Scope:** 5 feature files, 15 step definition files, 40 scenarios total
**Standard:** "Visión Obligatoria del BDD" from `specs/features/.opencode/skills/bdd-gherkin/SKILL.md`

---

## 1. Total Scenarios Audited: 40

### By Feature File
| Feature | Scenarios |
|---------|-----------|
| 02-duel-lifecycle-saga.feature | 9 |
| 02-duel-lifecycle-state.feature | 9 |
| 02-duel-lifecycle-vrf.feature | 8 |
| 02-duel-lifecycle-cancel.feature | 7 |
| 02-duel-lifecycle-induel.feature | 7 |

---

## 2. Scenarios Exercising Real Production Code: 8 (20%)

These scenarios have strong `Then` assertions that **throw on error**:

| # | Feature | Scenario Name | Production Code / Assertion |
|---|---------|---------------|---------------------------|
| 1 | saga | Saga de creacion exitosa completa | `duelState.cancelDuel()` + `record.entryAmount !== 0n` throw |
| 2 | saga | Intento de crear 2 duelos simultaneos | `duelState.getActiveDuels()` + `PlayerAlreadyInDuel` error check |
| 3 | state | Transicion WAITING → MATCHED | `validateTransition()` + `record.status !== prodStatus` throw |
| 4 | state | Intentar transicion invalida (RESOLVED → ACTIVE) | `validateTransition()` throws InvalidTransitionError in When, BDD check in Then |
| 5 | cancel | Cancelacion por timeout | `duelState.cancelDuel()` + `record.status === CANCELLED` + `entryAmount !== 0n` throw |
| 6 | cancel | Cancelacion unilateral del creador | `cancelEscrowReleased()` with `record.status === CANCELLED` check |
| 7 | cancel | Reembolso completo tras timeout | `record.status !== CANCELLED` + `entryAmount === 0n` throw |
| 8 | induel | inDuel = true bloquea createDuel | `duelState.getActiveDuels()` + `PlayerAlreadyInDuel` error check |

---

## 3. Scenarios that are FALSE POSITIVES (stub-only): 10 (25%)

These scenarios have empty `Then` blocks that do nothing (never throw):

| # | Feature | Scenario Name | Line | Empty Step |
|---|---------|---------------|------|------------|
| 1 | saga | Saga cancelada porque opponent se desconecto | — | `Then "se registra el evento { event: "duel", action: "concurrent_creation_attempted" }"` → records event, never throws |
| 2 | saga | Saga fallback despues de 3 retries agotados | Additional-when-Then:507 | `Then "la saga marca el estado como 'completed' y no retry mas"` → only sets `this.state.saga.completed` |
| 3 | state | Intentar transicion invalida (CANCELLED → ACTIVE) | state-Then:135 | `Then "el estado permanece como CANCELLED"` → `toDuelLifecycleStatus()` → only BDD state check, no production assertion |
| 4 | state | Intentar transicion invalida (ACTIVE → WAITING) | state-Then:110 | `Then "el estado permanece como ACTIVE"` → same pattern, no production assertion |
| 5 | vrf | VRF devuelve seed minimo (0) | saga-Then:295 | `Then "no crash (handle edge case gracefully)"` → completely empty body `function() {}` |
| 6 | vrf | VRF callback no se encuentra on-chain (RPC error) | vrf-Then:628 | `Then "el worker no resuelve el duelo (espera siguiente poll)"` → only `recordChainEvent('vrf', ...)` no throw |
| 7 | cancel | Cancelacion mutua (ambos jugadores aceptan) | cancel-Then:65 | `Then "el escrow se divide 50/50 entre ambos jugadores"` → only `recordChainEvent('DuelCancelled', ...)` no throw |
| 8 | cancel | Cancelacion porque el opponent se desconecto | cancel-Then:160 | `Then "el escrow se libera al jugador 'player-42' (no conectado)"` → only records event via best-effort fallback |
| 9 | induel | Duel resuelto on-chain pero VRF callback no procesado | additional-Then:168 | `Then "eventualmente detecta DuelResolved on-chain"` → sets status in production but step body is minimal (only 1 assertion) |
| 10 | induel | inDuel stuck — timeout de emergencia despues de 24h | additional-Then:243 | `Then "escrow se libera al jugador (refund completo)"` → `recordChainEvent` without throw |

---

## 4. Scenarios with Production Code but WEAK Then (20/50 = 50%)

These scenarios exercise production code in `When` or `Given` but have weak `Then` assertions:

| # | Feature | Scenario Name | Weak Then |
|---|---------|---------------|-----------|
| 1 | saga | Saga cancelada porque opponent se desconecto | `Then "se elimina el juego"` → records CANCELLED chain event no throw |
| 2 | saga | Saga cancelada porque opponent se desconecto | `Then "emite DuelCancelled on-chain"` → `hasChainEvent('DuelCancelled')` check then `recordChainEvent` no throw |
| 3 | saga | Saga cancelada por timeout de matchmaking (30s sin opponent) | 2x `Then` only record chain events |
| 4 | saga | Saga falla porque vault no tiene saldo suficiente | `Then "se registra el evento { event: 'saga', action: 'failed', reason: 'vault-liquidity' }"` → records no throw |
| 5 | saga | Saga cancelada porque tx createDuel revertio on-chain | `Then "se notifica { type: 'duel:create-failed', ... }"` → records WS notification no throw |
| 6 | state | Transicion MATCHED → ACTIVE (VRF solicitado) | `Then "se registra el evento { ... }"` → records event no throw |
| 7 | state | Transicion ACTIVE → RESOLVED (VRF callback completado) | 2x `Then` only record chain events |
| 8 | state | Transicion WAITING → CANCELLED (timeout sin opponent) | 2x `Then` weak (records events, only 1 has production check for CANCELLED status) |
| 9 | state | Transicion MATCHED → CANCELLED (cancelacion mutua) | `Then "se registra el evento { event: 'duel', action: 'mutual-cancel' }"` → no assertion |
| 10 | state | Transicion ACTIVE → RESOLVED (VRF tardio sobre cancelacion) | 2x `Then` → one weak (records event), one good (production CANCELLED check) |
| 11 | vrf | VRF resolve Pong duel — player1 gana | All 5 `Then` steps only record chain events, no throw |
| 12 | vrf | VRF resolve Pong duel — empate (draw) | 3x `Then` → all record events only |
| 13 | vrf | VRF resolve Pong duel — player2 gana | 4x `Then` → all record events only |
| 14 | vrf | VRF callback llega tarde (duelo ya cancelado on-chain) | 3x `Then` → records events only |
| 15 | vrf | Callback VRF duplicado por retry de RPC | 3x `Then` → records events only |
| 16 | vrf | VRF devuelve seed maximo (uint256 max) | 2x `Then` → one only records event, the other sets BDD state only |
| 17 | cancel | Cancelacion unilateral del creador (antes de MATCHED) | `Then "se registra el evento { event: 'duel', action: 'creator-cancel' }"` → records event only |
| 18 | cancel | Intentar cancelar un duelo ya resuelto (RESOLVED) | 2x `Then` → records event only, no throw |
| 19 | cancel | Intentar cancelar un duelo activo (durante juego) | 2x `Then` → one records event, one weak assertion on duel state only |
| 20 | induel | inDuel se libera tras DuelResolved on-chain | 3x `Then` → records events only, one has weak activeDuel check |

---

## 5. Drift Issues: 3

### Drift #1: Accent mismatch in VRF feature
| Detail | Description |
|--------|-------------|
| File | `specs/features/02-duel-lifecycle-vrf.feature:13-14` |
| Gherkin `Then` | `player1_gano` (unaccented) |
| Step Def | `specs/step-definitions/duel-lifecycle/vrf-then.steps.ts:27` — regex `/player1_ganó/g` (accented) |
| Severity | Low (Cucumber Expressions auto-trim accents), but note for future |

### Drift #2: "max uint256 max" redundancy
| Detail | Description |
|--------|-------------|
| File | `specs/features/02-duel-lifecycle-vrf.feature:67` |
| Gherkin When | "el VRF devuelve seed = 115792089237316195423570985008687907853269984665640564039457584007913129639935 (max uint256 max)" |
| Step Def | `specs/step-definitions/duel-lifecycle/saga-when.steps.ts:490` — regex `(max uint256 max)` matches |
| Verdict | Step def regex matches, but "max uint256 max" is redundant/clumsy text in Gherkin |
| Fix | Change Gherkin text to "(valor max uint256)" for consistency |

### Drift #3: `state.feature` "cancelado hace 5 min" vs "cancelado hace 5 min" in feature
| Detail | Description |
|--------|-------------|
| File | `specs/features/02-duel-lifecycle-state.feature:52` |
| Gherkin | "un duelo CANCELLED (cancelado hace 5 min)" |
| Step Def | `specs/step-definitions/duel-lifecycle/saga-given.steps.ts:436` — regex handles both patterns ✅ |
| Verdict | No drift detected for this one, but note: vrf.feature and state.feature have separate Given defs for CANCELLED, which means there are 2 regex patterns for the same concept (redundant) |

---

## 6. @skip Scenarios: 0

No `@skip` tags found in any of the 5 duel-lifecycle feature files.

---

## 7. Critical Issues Requiring Fixes

### CRITICAL: `no crash (handle edge case gracefully)` is a blank function
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `saga-then.steps.ts` | 295-305 | `Then` body is `function(this: BDDWorld) { /* empty */ }` — never throws | Replace with assertion on `this.state.saga.errors.length` or production state check |

### CRITICAL: `Then "el worker no resuelve el duelo (espera siguiente poll)"` is empty
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `additional-when-then.steps.ts` | 432-461 | Has some production code (`duelState.getDuel()`, check for RESOLVED), BUT the `Then` is not in the same step def as the `When`. The step does NOT throw on failure — only records a chain event. | Add explicit assertion: `if (record.status === 'RESOLVED') throw new Error('Expected unresolved')` at the start |

### CRITICAL: Async When with `void` discarding Promise
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `saga-when.steps.ts` | 260 | `void this.state.worker.mockSaga.mockCreate(...)` — async function result discarded, step completes before production code runs, Then runs before mock completes | Change to `await this.state.worker.mockSaga.mockCreate(...)` — but saga scenarios use `@capa1` tag which boots worker, so this should be safe once await is added. However, the reverted scenario (line 243) does NOT have this issue (it returns early). |

### HIGH: `Then "la saga marca el estado como 'completed' y no retry mas"` only sets BDD flag
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `additional-when-then.steps.ts` | 506-513 | Only does `this.state.saga.completed = status === 'completed'` — no production check | Must verify: the scenario tests a condition where `when` sets `this.state.saga.failed = true` and `this.state.saga.retries = max`. The `Then` should check that production code did NOT resolve — but it only sets BDD state. Add production duel status assertion. |

### HIGH: All `Then "se registra el evento {...}"` across event-then.steps.ts are no-op
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `event-then.steps.ts` | 15-97 | ALL 14 `Then` steps only do `recordChainEvent()` or `recordWSNotification()` — never throw | The "se registra" pattern is OK when used as a convenience step, but in scenarios where it's the ONLY verification of production behavior (e.g. saga scenarios), it's a false positive. Either move the event assertion into the step that produces the event, or ensure production code is asserted in a separate step. |

### MEDIUM: Invalid transition When bug — state mutated before validation
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `saga-when-worker.steps.ts` | 271-290 | `scenario?.setDuelStatus(duelId, target)` is called BEFORE `validateTransition()` throws. This means for invalid transitions like RESOLVED → ACTIVE, the status IS set to ACTIVE in production state, then the error is caught and recorded. The scenario passes but production state is wrong. | Reverse the order: call `validateTransition()` first, then `setDuelStatus()`. |

### MEDIUM: VRF feature "VRF devuelve resultado: P2 gana" step def mismatch
| File | Line | Issue | Fix |
|------|------|-------|-----|
| `additional-when-then.steps.ts` | 43-54 | `Then /^el VRF devuelve resultado: P2 gana$/` — the Gherkin says "P2 gana" but the step def regex uses `P2 gana` without accent. ✅ Match is correct but check accent handling in Cucumber Expressions. | No fix needed, but verify with a test run that the step resolves |

---

## 8. Summary Table

| Category | Count | Percentage |
|----------|-------|------------|
| ✅ Strong production assertions (Then that throw) | 8 | 20% |
| ⚠️ Production code but weak Then (records events only) | 20 | 50% |
| ❌ False positives (empty Then / BDD fallback only / void-discarded Promise) | 10 | 25% |
| 0 @skip scenarios | 0 | 0% |
| 3 drift issues | 3 | — |

---

## 9. Recommendations

1. **Fix `no crash` Then (CRITICAL)** — Replace with a real assertion over `this.state.saga.errors` or production state.
2. **Fix async `void` discard (CRITICAL)** — Add `await` before `mockSaga.mockCreate()` in saga-when.steps.ts:260.
3. **Fix invalid transition When order (HIGH)** — Validate BEFORE setting state.
4. **Convert "se registra" into assertions where they're the only verification** — Currently ~15 scenarios have NO throwing code because all their Thens just record events. Move the event emission logic into the steps that produce the event, or add explicit `hasChainEvent()` checks.
5. **Add `@skip` removal** — No `@skip` found, but if any scenario remains in `@skip` for >1 week, remove it and cover with Vitest instead (per the Visión Obligatoria del BDD rules).
6. **Standardize "se registra" pattern** — Currently used in 14+ steps across event-then.steps.ts. These are convenience no-op steps that should only ever be appended AFTER a step that exercises production code AND asserts.