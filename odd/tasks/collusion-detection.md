# Collusion Detection — ODD (T1, REA transfer R21.1/P-BW+P-BX)

Header: implement the P-BW/P-BX laundering of `docs/product/SECURITY.md` §Colusión —
the block that gates leaderboard-with-prize, campaigns, and incentives in
PHASES Fase 3. Director authorized full Tiers 0-4 of the REA research transfer
(2026-12-05). Evidence base: PokerStars Game Integrity (Wayback snapshot SHA
5f7c5b36db375451 — "hasta el 95% de los casos breaching the Términos se
detectan primero por procesos internos"), patterns P-BW (auto-detection with
human decision), P-BX (cross-review before sanctions/payouts: recommendation →
second reviewer → majority if they differ). Root invariant (from SECURITY.md):
**el riesgo a mitigar es pagar incentivos por volumen fabricado, no la pérdida
de fondos** — the detector is evidence-generating, never fund-blocking.

## Specs

S1 (detector, P-BW — pure, in-memory, from existing pairing telemetry): the
signal source is the pairing history the worker already produces
(`mm:matched` telemetry, `MatchResult`). New module
`apps/worker/src/matchmaking/collusion-detector.ts` mantains a
rolling store (bounded LRU Map, max 10000 pairs, TTL 7 days) of
pairings (address-pair batches, normalized lowercase, sorted so {A,B} ===
{B,A}). `recordPairing(p1, p2, at)` records; `detect(topN)` returns the top-N
repeated pairs with their repeat counts and proximity signals (repeated
pairings of the same [pair] in the same tier+game bucket), sorted by count
desc. ZERO I/O: the detector never touches Redis, chain, or network — the
same fail-open posture as `match-telemetry.ts` (an I/O loss cannot block
pairing).

S2 (wiring, non-blocking by construction): `recordPairing` is invoked from
BOTH matchmaking implementations' pairing success paths —
`apps/worker/src/matchmaking/queue.ts` (in-memory, `tryMatch`) and
`apps/worker/src/matchmaking/redis-queue.ts` (atomicPair result handling) —
wrapped in a best-effort try/catch that degrades to a `logger.warn` on any
detector error (same pattern as `expireStaleBestEffort`). The hot path NUNCA
paga la penalidad del detector: si el detector lanza, se cae al suelo y el
matching está bien (fail-open telemetría). No change to selection ordering
neither to `atomic-pair.lua`.

S3 (review queue, P-BX — human cross-review; fails column): detection output
is NEVER auto-punished. `apps/worker/src/matchmaking/collusion-report.ts`
builds and logs a weekly (config `COLLUSION_REPORT_INTERVAL_MS`, default 24h;
barato) structured `collusion:report` log with topN pairs, aimed at Axiom
(OTLP) alerts + the ops inbox. The gate is `pnpm check:alerts` verifying
that the queried action exists. For Anti-Sanctions the ledger row is
`revisión manual antes de pagar` (Security.md préstamo de la tercera deuda ya
documentada) — the code emits evidence; a human decides. Hooking into the
payout path is OUT OF SCOPE (no payouts system exists today).

S4 (tests): new `apps/worker/src/matchmaking/collusion-detector.test.ts` —
RED→GREEN minimum: (a) repeated pair detection top-N ordering, (b) TTL decay
(7-day window excludes stale pairs), (c) normalization (mixed-case +
address-reversed pairs count as the same pair), (d) LRU cap does not throw
beyond 10000 pairs, (e) best-effort wrapper never breaks pairing (spy-throws
from detector are caught), (f) both queue implementations record on
`tryMatch`/`atomicPair`.

S5 (docs): SECURITY.md §Colusión rows flip **Sin mitigación → Mitigado por
detección + revisión humana (P-BW/P-BX)** for the two signals the detector
covers (`Auto-duelo`/`Lavado de volumen`, `Emparejamiento dirigido`) and
session-telemetry row stays open (multi-cuenta por IP/dispositivo needs
infra signal not in scope). `docs/HOOKS-INVENTORY.md` gains
`collusion:report` when Axiom spec is updated.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S1+S4 (detector + tests RED→GREEN) | implement | commit 1 |
| T2 | S2 (hook tryMatch/atomicPair, fail-open) | implement | commit 1 |
| T3 | S3 (reporter + Axiom spec) | implement | commit 2 |
| T4 | S5 (SECURITY.md SDK rows + hooks inventory) | docs | commit 2 |
| T5 | ADR-0043 (colusión policy + PER) | docs | commit 2 |

## Log

L1 (2026-12-05, director): «Procede con tus recomendaciones. Aplica tier 0, 1,
2, 3 y 4. ODD completo.» — campo de acción completo: T1 está definido por el
estándar REA transfer (S1-S5), no por una spec del director; su decisión en
la fila Index: `docs/product/PHASES.md` Fase 3 «empieza a operar la escalera
de MITIGACIÓN antes de lanzar leaderboards con premio» — el T1 cubre el PRÓXIMO
paso de esa escalera sin subir un leaderboard.