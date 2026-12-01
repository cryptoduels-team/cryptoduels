# Platform Inspiration Program — ODD task

Header: research program authorized 2026-11-22. Study validated external
designs (open-source code, public apps, public docs) to de-risk matchmaking,
settlement, cashier UX and anti-cheat before building. Deliverables are
research docs under `odd/rea-intelligence/` (gitignored, local knowledge) plus
one concrete engineering proposal for the matchmaking pain. No production code
changes in this feature.

## Specs

S1 (director, verbatim): "Lichess primero (1 sesión, cero REA): clonar lila,
leer modules/pool y su anti-cheat. Es lo único de la lista con código de
producción disponible y ataca directamente nuestro peor dolor (emparejamiento).
De ahí saldría una propuesta concreta: ventanas de rating dinámicas sobre
nuestro sorted-set de Redis."

S2 (director, verbatim): "REA sobre EWIO (web) y ChainEsport (APK): sus
artefactos públicos, en local, con hallazgos a odd/rea-intelligence/ como manda
el skill. Objetivos concretos: la máquina de estados de disputa de ChainEsport
y la escalera de verificación de terceros de EWIO — ambos alimentarían nuestro
camino permissionless sin inventar el diseño desde cero."

S3 (director, verbatim): "Docs de Skillz + poker (sin REA): extraer el checklist
de UX de cashier (1-conf, SLA de retiro) y el mapa regulatorio skill-vs-gambling
— esto último importa si CryptoDuels alguna vez mira mainnet con jugadores de
jurisdicciones estrictas."

S4 (director, rationale, verbatim): "Hacer ingeniería inversa es legítimo. El
punto es que pudiendo tener en la mesa los planos de proyectos que ya funcionan
y mueven millones, levantar CryptoDuels es mucho más sencillo que ir dando
palos de ciego desarrollando soluciones que ni conocemos"

## Boundary conditions (from loader + director intent)

- AGPL boundary: lila is AGPL-3.0. We DESCRIBE patterns and formulas in our
  docs; we never copy lila code into this repo. Every findings doc states this.
- Evidence bar: every claim cites its source — lila file:line + commit SHA,
  URL + access date, APK version + provenance. Uncited claims are rejected.
- Honesty bar: "REA pendiente" docs from 2026-11-22 get upgraded only with
  artifact-level evidence; if an artifact is unobtainable (e.g. approval-gated
  APK), the blocker is documented, never glossed over.
- No PRs from this feature (loader rule); commits of odd/tasks docs only.
- The matchmaking proposal (S1) stops at proposal: implementing dynamic rating
  windows is a NEW feature the director authorizes separately.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | — | ODD scaffolding: this doc + Engram mirror + todo (parent, inline) | this branch |
| T2 | S1 | Worker: clone lila (shallow, .tmp), deep-read modules/pool + anti-cheat (playban/irwin/kaladin, fishnet), write `odd/rea-intelligence/matchmaking/lichess-pool-study.md` with the concrete dynamic-rating-windows proposal over our Redis sorted-set | DONE (mwrqpvqw-1) |
| T3 | S2 | Worker: REA EWIO web artifacts (bundles, API), extract challenge/escrow state machine + third-party settlement ladder, write `odd/rea-intelligence/duel-lifecycle/ewio-settlement-ladder.md` | DONE (mwrqpvqx-2) |
| T4 | S2 | Worker: obtain ChainEsport APK (reputable mirror, provenance recorded) or document blocker; extract Won/Lost/Dispute machine, write `odd/rea-intelligence/duel-lifecycle/chainesport-dispute-machine.md` | DONE (mwrqpvqx-3) |
| T5 | S3 | Worker: Skillz 10-K (SEC EDGAR) + legal + poker cashier policies, write `odd/rea-intelligence/duel-payments/cashier-ux-and-regulatory.md` | DONE (mwrqpvqx-4) |
| T6 | S1-S4 | Parent synthesis: update `odd/rea-intelligence/README.md` index, verify evidence bar per doc, report proposal + next steps to director | DONE (parent, this branch) |

## Log

L1 (2026-11-22, director, verbatim request): "Bien, arma un ODD-task con tu
recomendación y luego ejecuta REA: [S1, S2, S3 as quoted above]. Hacer
ingeniería inversa es legítimo…"

L2 (2026-11-22, prior research): competitive scan (6 surface-level docs saved
to odd/rea-intelligence/, Engram obs #6115 updated) produced the 3-step
recommendation this program executes.

L3 (2026-11-22, execution record): T2-T5 dispatched to 4 parallel
gentle-ai-worker agents (disjoint Allowed edit surfaces). All 4 completed.
Key findings: (T2) Lichess does NOT widen rating windows over time — wait
works via missBonus (12 pts/miss, cap 460 + per-level ceiling) in
MatchMaking.scala; our proposal inverts this into a per-anchor widening
window (2 pts/s, cap ±300, WIDEN_CAP=0 kill-switch) inside the existing
per-tier+game ZSET, rating stored in the player hash, tier crossing
impossible by construction (one ZSET key = one stake). (T3) EWIO escrow is
Base-mainnet native-ETH with 5% fee, verified against live transactions —
but setWinner is 100% operator-run: EWIO shipped a LESS permissionless
design than our unwired settleSkillDuel+ATTESTOR path. Robable: per-duel
settlement preference, first-tap-locks consensus, consensus reset, rulesHash
= keccak256(rulesJson) at creation. (T4) ChainEsport APK unobtainable (6
mirrors probed, open-testing approval-gated — documented blocker); web
bundle app.js contained MORE than the APK would have: full escrow ABI,
EIP-712 domain, Won/Lost/Dispute flow. Dispute = immediate void (both
stakes back, no fee) + off-chain 2-of-3 Safe ops circuit — conclusion: no
5th on-chain state needed; make disagreement user-visible instead. (T5)
Cashier checklist C1-C6 mapped to our wallet code (C1: fee/method table on
WithdrawPage; C2: deposit crediting wording; C3: error retry UX).
Regulatory: Skillz runs license-free on skill-gaming interpretation with
geofencing; our escrow is structurally better (non-custodial) but UNTESTED
on CoinFlip/Dice being CHANCE not skill (flagged), and we have no geofencing
nor age-gating. T6: README index updated with 4 new docs, evidence verified
(existence + citation density). Scratch dirs (.tmp/*-study, ~22 MB) left
gitignored for follow-ups.
