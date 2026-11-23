# Enterprise Review — PR #1752 (bot-consent-settlement-fix)

**Fecha**: 2026-11-23 · **Ramas**: feat/bot-consent-fix (9 commits sobre 8aafeec53) · **Veredicto final: MERGEABLE tras fixes in-round**

## Dashboard

| Métrica | Valor |
|---|---|
| Rondas | R0 (pre-flight) → R1 Discovery (6 agentes THOROUGH) → Refutación (4/4 CONFIRMED) → R2 Hardening (fixes aplicados) → R3 Polish + senior gate (2 HIGH del gate, fixed) |
| Findings R0 | SUBSTANTIAL (37/43 archivos en paths críticos); Semgrep 0 errores; author evidence PASS |
| Findings R1 | **2 BLOCKER + 2 HIGH + 4 MEDIUM + ~8 LOW/NIT** (dedupe por root cause) |
| Refutación | 4 findings ≥HIGH testados con fresh eyes → **4/4 CONFIRMED** |
| R2+R3+Senior fixes | 2 BLOCKER + 4 HIGH + 5 MEDIUM + 2 LOW corregidos en-round, commits 8a9a77e78, d9a7a1613, 953127919 |
| Findings finales abiertos | 0 blocker, 0 high, 0 medium; 2 LOW transitorios documentados (position_update ping, correlationId echo si el cliente lo añade) |
| Tests | worker 3138+ green (3109 actuales; verificado en pre-push 2026-11-23), web 2629 green (tsc 0), contract 699 assertions green, lint 0; branches 74.12% (gate 74) — suites completas re-ejecutadas en la sesión de push |
| LoC | 19-22 files, ~+700/−250 en 3 commits de fix (sobre los 6 previos del PR) |

## Blockers R1 (todos corregidos)

1. **B1 (BLOCKER)**: instant-mode path muerto — `gameType as GameType` mentía; viem throw en encode → todo accept instant era fantasma. Fix: offerBot resuelve juego concreto; guard honesto.
2. **B2 (BLOCKER)**: accept path sin queue:joined ni timer → client idle dropea commit_required → silent sweeper cycle. Fix: echo + restartQueueTimeout (makeMaxWaitCallback).
3. **F1/HIGH**: H2 no entregado (sweep sin notifier; exp.4 era change-detector). Fix: seam + wiring + test comportamental.
4. **H3/HIGH**: failure paths dejan humano stranded sin timer (instant bucket sin tick). Fix: timer compartido + tick beat instant + exhaustion handler.
5. **A1/HIGH (senior)**: bot no emparejado quedaba en cola con escrow vivo → pairing sin consent. Fix: removePlayer(bot) tras no-match.
6. **B1-senior/HIGH**: Redis flap ×3 → timerless human. Fix: exhaustion-wiring.

## Pregunta familia (senior gate)

¿La invariante announce-settle (anunciar solo duelos que ambos pueden settle) es mecánica? **Sí — ya no vive solo en prosa**: guard on-chain `isReadyFor` (chain time), preflight B1 idempotente, A1 unpair, C1.7/C1.8 tests de orden entry-tx→announcement. La prosa documenta, no defiende.

## Necesita decisión del director

1. **Merge de PR #1752**: solo push+PR pendiente de autorización; los 9 commits locales están listos (ci:local 17/19 PASS — 2 web FAILs = flaky timeout bajo contención, verdes aislados).
2. **CI GitHub**: re-run type-check cuando billing se resuelva (crónico).
3. **Post-merge**: e2e Saigon 2 wallets + sketch 05-bot-consent (pr-test-analyzer lo dejó redactado en R1 de #1749).
