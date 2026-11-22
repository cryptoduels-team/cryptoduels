# Bot Fallback Liveness + Consent — ODD task

Header: matchmaking defect fix, director-approved 2026-11-22. The bot
fallback (plan C of the lichess-pool-study design) currently runs as a
CONCURRENT interceptor of the dynamic rating window instead of the LAST
RESORT the study and the constitution describe. Two humans with an ELO gap
cannot pair in chess tier-1 (proven live on Saigon, duels 28-31, see
odd/tasks/permissionless-settlement.md L6). Director decisions this session:
implement BOTH features on branch feat/bot-liveness-and-commit-ux, and
restore the FULL constitution-#8 consent flow (it existed in PRs #407-#410
and was removed by #1066 in August).

## Specs

S1 (defect, evidence — binding): With MM_WIDEN_RATE=2/s, the anchor's window
needs ~16s to cover a 32-pt gap. The bot timer fires at 5s (BOT_MATCH_DELAY_MS)
and retries ~every 2s (bot.ts retry loop), intercepting the anchor as soon as
widen ≥ |botRating − anchorRating| (16). The bot's pending-proposal TTL
(PENDING_MATCH_TTL_MS = 45s) exceeds the tier-1 queue timeout (30s,
QUEUE_TIMEOUT_S), so the sweeper's requeue-with-original-score path never
survives to widen past the human gap. Result: bot always wins the race.
Live proof: Railway logs 18:17→18:31 (duels 28/29/30), mm:matched bot with
widenPts=16 ratingDiff=16 while the human pair needed widenPts ≥ 32.

S2 (constitution #8, verbatim constraint): "Un humano NUNCA es emparejado
contra un bot sin haberlo aceptado explícitamente. El bot se OFRECE
(mensaje propuesto: `queue:bot_offered`), el cliente DECIDE
(`queue:bot_accepted` o `queue:leave`), y solo entonces se procede."
Current prod pairs silently (queue:bot_offered/accepted unimplemented;
INV-Consent in matchmaking-invariants-isolation.property.test.ts is a
comment heading — blocked contract). The flow existed: PR #407-#410 chain +
runbook docs/runbooks/bot-consent-flip.md, removed by #1066 (d144e37f0,
"bot auto-inject — remove Property #8 consent flow", 2026-08-24).

S3 (design source, binding): odd/rea-intelligence/matchmaking/lichess-pool-study.md
§5.4 — "ensanche = espera menos, timeout = no esperas nunca para siempre,
bot fallback = plan C". The three are ordered: the bot may only fire on the
LIVENESS path (queue:timeout / expired max-wait), never inside the widening
race.

S4 (director, this session, verbatim): implement "Ambas juntas" — the
bot-liveness/consent work AND the commit-UX fix on the same branch
(feat/bot-liveness-and-commit-ux) — with "Consent completo" (restore the
full queue:bot_offered → queue:bot_accepted/queue:leave flow per S2).

## Boundary conditions

- The kill switch (MM_WIDEN_CAP=0) currently set on Railway QA is a
  MITIGATION, not the fix; the window feature stays disabled until the bot
  is gated to liveness (then restore CAP and pin the A/B with tests).
- A bot proposal that expires must NOT leave the human stuck in mm:induel
  (stale_induel_retries_exhausted observed 18:31) — the recovery path needs
  a test.
- No new Redis structures; reuse mm:timeout:{addr} counter for bot-offer
  tracking if needed.
- The consent messages go through packages/shared schemas (versioned,
  BigInt-as-string at the boundary).
- The consent offer is UI-visible state: the waiting player must SEE the
  offer and choose (accept keeps waiting for a bot duel; leave exits the
  queue with their escrow intact — leaveQueue is never pausable).

Slice note (T1): commit 1 of this branch = 580 lines (worker bot gate + test migrations + the two ODD docs). The ~400-line slice rule was exceeded because the T1 sweep touched 11 legacy test files mechanically; T2 (consent) lands as its own commit.

Slice note (T2): commit ec28a9144 = 1308 lines (shared schemas + worker offer/accept + web BotOfferCard + INV-Consent property). Exceeds one 400-line slice by design: the consent flow is one behavior across three packages — splitting it would strand a half-wired protocol. Delivery strategy: chained review in the PR by package (shared → worker → web).

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S3, S1 | Worker: gate executeBotMatch to the liveness path — the 5s timer (scheduleBotMatch) no longer auto-injects; the bot joins only when the human's queue timeout fires (queue:timeout path in join-queue.ts) or when no human is left waiting; remove the 2s retry loop | feat branch |
| T2 | S2 | Shared + worker + web: restore queue:bot_offered → queue:bot_accepted / queue:leave consent flow (schema, worker handler, lobby/matchmaking UI with offer + silence-timeout auto-decline); RED→GREEN INV-Consent un-blocks the it.todo | feat branch |
| T3 | S1 | Worker: expired-bot-proposal recovery — stale mm:induel cleared, human requeued with original score, no retries-exhausted dead end (property/wire test) | feat branch |
| T4 | S1 | Ops: restore MM_WIDEN_CAP on Railway (post T1-T3 deploy) + A/B note in docs/runbooks/qa-saigon-railway-setup.md | ops task |

## Log

L1 (2026-11-22, director): "CAP=0 hoy + fix bot en ODD" — approved the
immediate MM_WIDEN_CAP=0 mitigation on Railway QA and the creation of this
task for the root-cause fix (bot gated to liveness + consent #8).

L2 (2026-11-22, director, this session): "Ambas juntas" (order) +
"Consent completo" (scope). The commit-UX feature rides the same branch;
its specs live in odd/tasks/commit-required-ux.md.

L3 (2026-11-22, T4 ejecutado): MM_WIDEN_CAP restaurado a 300 en Railway
worker (variables --set + redeploy d6d40115 SUCCESS 21:25Z, healthz ok /
readyz {rpc:true,redis:true}). El kill switch queda documentado en
qa-saigon-railway-setup.md con la vía de rollback (CAP=0 sin deploy).

L4 (2026-11-22, cierre): T1-T3 implementados + U1/U2 de commit-ux en la misma
rama (feat/bot-liveness-and-commit-ux, 11 commits hasta e18a3f59a). Gates:
ci:local 18/18 PASS (slither SKIP), worker coverage 74.05% >= 74, tsc 0,
biome 0. T4 ejecutado (CAP=300 en Railway). Tareas T1-T4: DONE. Pendiente:
push + PR + merge (decisión del director) — hasta entonces Railway corre el
código viejo de main con CAP=300, así que el defecto de interceptación está
vivo en QA; el rollback inmediato es CAP=0 (kill switch documentado).
