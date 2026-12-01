# Bot Consent Settlement Fix — ODD task

Header: fix the 2 BLOCKERs + 8 HIGHs + MEDIUM set confirmed by enterprise-review
of PR #1749 (journal: sprint/bot-liveness-and-commit-ux/8a298d5/journal.md,
metrics rounds=3 findings=2/8/5/4 escapes=0). Director chose option 2 (fix the
set in this feature) after merging #1749 to main. Branch feat/bot-consent-fix
from main b615b7258. The root invariant (R3 senior gate): **a pairing may be
announced only when both participants can settle it on-chain** — the fixes make
that invariant mechanical (on-chain pre-flight + gate), not prose.

## Specs

S1 (B1, binding — bot never escrows): `enterQueue` is msg.sender-only
(CryptoDuelsVaultQueue.sol:78) and `createDuelFromQueue` requires
`isReadyFor(p2)` for the bot (VaultQueue.sol:206-207). Worker production code
has 0 `enterQueue` calls. Every bot duel reverts `NotReady(bot)` when the human
signs. The bot MUST sign its own `enterQueue(gameType, tierId)` via its
WalletClient (pattern: bot-recovery.ts:194-203) BEFORE the pairing is announced,
with a RON gas gate (getFeeData; INFRA-CONSTITUTION GAS_FLOOR_PRIORITY_FEE;
AGENTS: never hardcode gas). `AlreadyQueued` revert = idempotent pass when the
live entry matches the offered tier+game (read via `queueEntryOf`, vault-abi.ts
:119). Instant-mode pairs resolve gameType at pair time (engram #1681) — the
entry MUST be written for the game the saga will announce, so the pre-flight
resolves gameType BEFORE the entry tx, not after.

S2 (B2, binding — client drops the commit): saga steps emit `match:pending`
then `match:commit_required` (create-duel-saga.ts:155, steps.ts:24-33); the
reducer moves phase to 'pending' on pending (game-reducer.ts:148-156) and the
commit guard only accepts 'searching' (game-reducer.ts:203-207) → commit
DROPPED, CTA never renders. Fix: REMOVE createNotifyPendingStep from the saga
steps array. Guard relaxation is FORBIDDEN (it would move phase pending→
searching and violate INV-MonotonicMatchPhase). The reducer's `match:pending`
case STAYS for wire compatibility (human path never sent it in production;
removing the receiver would break versioning tolerance, message-protocol-design).

S3 (H1+H2, binding — requeued players lose liveness): compensation requeues
without re-arming the queue timeout (onRequeuedTimeout unwired in
buildBotSagaDeps) and the tier-1 sweeper evicts silently at 30s
(match-telemetry.ts:22 calls expireStaleQueueEntries without notifyPlayer,
QUEUE_TIMEOUT_S[1]=30 vs maxQueueWaitMs default 60s). Fix: wire
onRequeuedTimeout → restartQueueTimeout in the bot saga deps; pass
notifyPlayer from the matchmaking deps into expireStaleBestEffort so evicted
players receive `queue:timeout` (the message type exists in the shared
contract; the reducer gains a case to reset matching state).

S4 (H3+H4+latch, binding — phantom offers, bot consent bypass, livelock):
(a) offerBot fires unconditionally in the timeout callback (join-queue.ts:389)
— gate it on config.botEnabled && !isBotDisabledByRecovery();
(b) compensation re-queues the BOT (create-duel-compensate.ts:153) and the Lua
atomic-pair has no bot filter — a fresh human can be paired with a
non-consenting bot; compensation MUST exclude the bot from requeue;
(c) retryCounters + the `bot:skip_busy` gate are a permanent livelock after one
compensation (scheduleBotMatch is a retired no-op — the retry never fires);
delete retryCounters, the skip_busy gate, and the dead scheduler plumbing
(scheduleBotMatch, pendingTimers, cancelBotMatch, cancelAllBotTimers, related
params) per the code-simplifier deletion set.

S5 (MEADs, binding — observability + UX polish): (a) `deps as never` in
bot-accepted.ts — extract a typed adapter HandlerDeps→BotMatchDeps (type check
restored); (b) `queue:bot_accepted` handler awaits unbounded on-chain work —
bound it (withAbortTimeout, join-queue.ts:133 pattern) and document the 10s
client budget; (c) add BOT_NO_PENDING_OFFER (4048) to ERROR_DESCRIPTIONS
(game-state.ts:151) in Spanish; (d) BotOfferCard countdown freezes at 1s
(Math.max(1, …), empty onComplete) — real TTL countdown, onComplete clears the
offer; (e) delete the dead shared QueueBotAcceptedSchema
(packages/shared/src/schemas/ws-messages.ts:145) which violates that file's own
header; (f) contract-test sample gains queue:bot_accepted.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S2 | DONE (00bca7e43) — createNotifyPendingStep deleted from saga steps; reducer accepts commit_required from pre-commit phases; saga+property tests re-pointed | commit 1 |
| T2 | S1 | DONE (00bca7e43) — bot-enter-queue.ts (simulate→write→wait, gas gate, queueEntryOf pre-flight, AlreadyQueued re-read idempotency per GGA fix); executeBotMatch skips pairing when bot cannot settle; C1.7 + C1.8 GREEN | commit 1 |
| T3 | S3 | DONE (f4a58bc00) — onRequeuedTimeout re-arms max-wait + offer in buildBotSagaDeps; expireStaleBestEffort forwards notifyPlayer; reducer queue:timeout case | commit 2 |
| T4 | S4 | DONE (c4b98027c) — offerBot gated on botEnabled+recovery; compensate() excludes bot via SagaDeps.botAddress; retryCounters/skip_busy/pendingTimers deleted; cancelBotMatch = documented no-op | commit 3 |
| T5 | S5 | DONE (c4b98027c) — typed adapter, withAbortTimeout, ERROR_DESCRIPTIONS[4048], BotOfferCard real countdown + CLEAR_BOT_OFFER, dead schema deleted, contract sample added | commit 3 |

## Log

L1 (2026-11-23, director): "procede con el plan" — fix the confirmed set in a
dedicated feature after #1749 merged. Fixes specified by enterprise-review R2
(Engram review/feat/bot-liveness-and-commit-ux/8a298d5/R2), verified against
fresh main b615b7258 by the enforce-skills loader (Engram
odd/bot-consent-settlement-fix/loader).

L2 (2026-11-23, T1-T5 executed): all five tasks DONE across 3 commits
(00bca7e43 B1+B2, f4a58bc00 H1+H2, c4b98027c H3/H4/S5). GGA review
caught 3 real defects during the work: (1) AlreadyQueued idempotency
decided from a stale preflight snapshot with a partial key match —
fixed with a post-revert re-read of the CURRENT on-chain entry against
the full (tier, gameType) pairing; (2) abi/vault.ts crossed the 400
LoC ratchet — vaultQueueAbi split to operator/abi/vault-queue.ts;
(3) duplicated comment on the wrong seam in the test factory. All
suites green: worker src/ 2979 (+contract 29), web 435.
