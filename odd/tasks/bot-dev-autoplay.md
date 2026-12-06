# Bot dev auto-play (consent removal) — ODD task

Header: matchmaking flow fix, director-verified 2026-12-05. The consent
window (constitution #8, restored by bot-fallback-liveness T2 / PR #1749)
blocks the director's ability to test matchmaking fluidly: he must wait 30s
for the offer modal, and the modal itself fails. Decision: the consent offer
is REMOVED; the bot returns to auto-play as a regular queue player
(development/testnet tooling). This supersedes bot-fallback-liveness.md S2
(descendant of the pre-#1066 model). docs/product/CONVENTIONS.md:435 is
already the source of truth for this shape ("Bot auto-inject (consent
removed)"; do not reintroduce queue:bot_offered / queue:bot_accepted).

## Specs

S1 (director, verbatim, binding): "El bot, para empezar: es un añadido que
DEBE estar ahora mismo. Es para probar el flujo en las partidas. En
producción NO habrá un bot habilitado. El que hay es solo para desarrollo,
para que yo pueda unirme a la cola, probar el emparejamiento, los duelos
rápidos, resolución de partidas de habilidad... NO debe haber una opción
para aceptar jugar con un bot después de 30 segundos. En estos momentos, yo
como jugador no puedo jugar de forma fluida, porque debo esperar 30 segundos
a que salga esa ventana para aceptar jugar contra un bot. Y encima, esa
ventana de por sí falla y no permite continuar. Por tanto, HAY que eliminar
esa feature. El bot es provisional y debe estar habilitado. Es para fines de
desarrollo y pruebas. Debe estar como un jugador más que se une a la cola"

S2 (mechanic, binding): the bot pairs with a waiting human WITHOUT any
consent step: after the human joins (else-branch of join-queue.ts, no instant
match), the worker schedules `executeBotMatch` at
`BOT_MATCH_DELAY_MS` (default 5000, existing env). Liveness (constitution
#6) unchanged: the per-player max-wait timer still removes the player and
sends `queue:timeout` — but with NO bot offer attached (plain timeout).

S3 (protocol removal, binding): `queue:bot_offered` (server) and
`queue:bot_accepted` (client) disappear from the WS protocol: shared types,
zod schemas, worker handler case, `bot-accepted.ts` command, error code
`BOT_NO_PENDING_OFFER` (4048). Web: BotOfferCard, reducer cases, provider
`botOffer` state, tracking events bot_consent_* gone.

S4 (safety, binding — unchanged): the bot remains testnet-only via
`resolveBotEnabled` (Saigon 202601 allowlist; mainnet 2020 blocked) and
`botEnabled` config gates (env + recovery disable). `bot-recovery.ts`
self-healing stays untouched.

S5 (liveness trade-off, accepted): the S1 defect evidence in
bot-fallback-liveness.md (bot intercepting the rating widen race, duels
28-31) is ACCEPTED for the dev phase: with BOT_MATCH_DELAY_MS the bot fires
5s after join and can pair before two humans widen into range. Network gate
keeps this impossible on mainnet. If humans-vs-humans testing becomes a
priority again, re-arm the widening study first.

## Tasks

| ID | Specs | What | Commit |
|---|---|---|---|
| T1 | S2 | Worker: auto-inject wiring (join-queue else-branch) + plain timeout (max-wait-callback without offer) + sweep without offer; max-wait fires only if bot failed | feat |
| T2 | S3 | Shared: remove bot_offered/bot_accepted messages + 4048; worker: handler case, bot-accepted.ts, bot-offer.ts deleted | feat |
| T3 | S3 | Web: delete BotOfferCard + reducer/provider wiring + consent tracking | feat |
| T4 | S2,S3 | Tests: consent suites retired/replaced (auto-inject pins: timer delay, skip-when-matched, plain timeout, testnet gate), INV-Consent property updated | test |
| T5 | S1,S5 | Docs: MATCHMAKING-CONSTITUTION #8 → rechazo consciente actualizado; runbook qa-saigon note; this doc Log | docs |

## Log

- L1 (2026-12-05, verbatim S1): director demands consent-window removal and
  bot-as-regular-player; matches CONVENTIONS.md:435 source of truth.
- L2 (2026-12-05): T1-T5 executed. scheduleBotMatch restored (real timer,
  idempotent per queue key, unref); join-queue schedules on join via shared
  toBotMatchDeps adapter; max-wait-callback + sweep are plain queue:timeout
  (no offers); bot-accepted.ts + bot-offer.ts + handler case + zod schema +
  4048 error code + web BotOfferCard/reducer/provider/tracking deleted;
  4 consent suites deleted, 4 rewired (sweep-notifier, schemas.property,
  INV-AutoInject, join-queue-bot-wiring W1 inverted), bot.test 9.3 timer pin
  green, BOT.H3 rewritten for the new pairing contract; constitution §3/§7/§10
  updated (propiedad #8 revocada), runbook qa-saigon + consent-flip RETIRED.
  Verified: worker 941/941, shared 500/500, web 2651/2651, tsc x3 0.
