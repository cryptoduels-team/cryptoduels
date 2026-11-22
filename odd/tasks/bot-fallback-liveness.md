# Bot Fallback Liveness + Consent — ODD task

Header: matchmaking defect fix, director-approved 2026-11-22. The bot
fallback (plan C of the lichess-pool-study design) currently runs as a
CONCURRENT interceptor of the dynamic rating window instead of the LAST
RESORT the study and the constitution describe. Two humans with an ELO gap
cannot pair in chess tier-1 (proven live on Saigon, duels 28-31, see
odd/tasks/permissionless-settlement.md L6).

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
comment heading — blocked contract).

S3 (design source, binding): odd/rea-intelligence/matchmaking/lichess-pool-study.md
§5.4 — "ensanche = espera menos, timeout = no esperas nunca para siempre,
bot fallback = plan C". The three are ordered: the bot may only fire on the
LIVENESS path (queue:timeout / expired max-wait), never inside the widening
race.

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

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S3 | Worker: gate executeBotMatch to the liveness path — fire only when the anchor's window has reached its tier max-wait (or the queue:timeout fired), remove the 2s retry loop; wire test: two humans with rating gap X pair before the bot when X ≤ widen(tier timeout) | feat branch |
| T2 | S2 | Worker + shared: queue:bot_offered → queue:bot_accepted / queue:leave consent flow; no createDuel for the bot without accept; RED→GREEN INV-Consent property un-blocked | feat branch |
| T3 | S1 | Worker: expired-bot-proposal recovery test (stale mm:induel cleared, human requeued with original score, no retries-exhausted dead end) | feat branch |
| T4 | S1 | Ops: restore MM_WIDEN_CAP on Railway (post T1+T2 deploy) + A/B note in docs/runbooks/qa-saigon-railway-setup.md | ops task |

## Log

L1 (2026-11-22, director): "CAP=0 hoy + fix bot en ODD" — approved the
immediate MM_WIDEN_CAP=0 mitigation on Railway QA and the creation of this
task for the root-cause fix (bot gated to liveness + consent #8).
