# Runbook: Mass Duel Cancel / Systemic Incident

Severity: SEV1 — many escrowed duels must unwind at once (resolver bug,
oracle outage, economic attack, bad deploy).
Audience: on-call + owner (multisig). This playbook is the coordinated
version of `vrf-callback-stuck.md` Case B/C — run those first if the cause is
not yet known.

## Blast-radius control (do first, decide later)

1. **Pause intake**: owner multisig calls `pause()` on the vault — blocks
   `createDuel()` and `deposit()`. `withdraw()` and `cancelDuel()` keep
   working forever (never-pause rule, SECURITY.md + contracts/AGENTS.md).
2. **Stop the worker from feeding the queue**: matchmaking is already
   fail-closed without Redis (ADR-0008); if the incident is worker-side,
   let it drain connections (`drainingSeconds = 30`, Railway) rather than
   kill -9 — the nonce queue and event checkpoint persist on graceful
   shutdown.
3. **Announce**: status channel message with affected duel range (block
   window), what players should do (cancel or withdraw — both are
   self-service), and next-update time.

## Cohort identification

1. Pick the incident's block window `[fromBlock, toBlock]` from the bad
   deploy/bug timeline.
2. Enumerate ACTIVE duels in the window: `getLogs` over `DuelCreated` minus
   `DuelResolved`/duel-cancelled events (chunk Ronin `eth_getLogs` per
   on-chain-event-listener limits; split blocks at mainnet 55,577,490 /
   Saigon 45,528,550 boundaries when scanning history).
3. Export the id list + player addresses; this list is the work queue and
   the postmortem evidence.

## Unwind

- **Preferred**: players cancel after `CANCEL_DELAY` (300 blocks ≈ 10 min)
  via `cancelDuel()` — zero trust, exact-once refunds.
- **Operator-assisted** for inactive parties: `emergencyCancel(duelId)`
  through the operator (OPERATOR_ROLE). Respect the volume cap (default 100
  tx/h — `operator/volume-cap.ts`): for hundreds of duels raise it
  deliberately via config, do not bypass it, and expect queue serialization
  via the nonce queue.
- Idempotency: refunds key on `txHash:logIndex` (saga/idempotency pattern) —
  a re-run after a crash cannot double-refund; verify, then re-run safely.

## Verification (mandatory before unpause)

1. Every cohort duel reached CANCELLED or RESOLVED — none ACTIVE.
2. `INV-Accounting`: `sum(balances) + sum(activeEscrows) + sum(accumulatedFees)
   == USDC.balanceOf(vault)` via public reads.
3. A fresh end-to-end duel on the fixed system resolves on Saigon first.
4. Only then: `unpause()` via multisig — no auto-unpause exists by design.

## Exit criteria and rollback

- If the cause was a bad contract deploy: the UUPS upgrade path
  (`_authorizeUpgrade` via multisig) or rollback to the previous proxy
  implementation is an owner decision under `uups-proxy-patterns` — never
  improvised mid-cancel.
- Postmortem within 48h (template in this directory); link every cancelled
  duel count and the invariant-check outputs.

- Last tested: 2026-08-31 (tabletop — full drill scheduled pre-mainnet).
