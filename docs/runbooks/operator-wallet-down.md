# Runbook: Operator Wallet Down or Depleted

Severity: SEV2 by default; SEV1 once a resolution fund-transfer is stuck.
Audience: whoever is paged. Executable at 3am: every step has an expected
output.

## Impact

The operator wallet signs `createDuel()` and (role-gated) cancels. No RON gas
means: no new duels, pending VRF requests unfunded, matchmaking queues grow.
Player funds are NEVER at risk — `withdraw()` and `cancelDuel()` are
player-side and never paused.

## Detection

- `apps/worker/src/operator/balance-monitor.ts` classifies balance:
  `HEALTHY ≥ 5 RON` · `WARNING < 5` · `CRITICAL < 1` · `EMERGENCY < 0.1`.
- Structured log lines with `action: operator_balance` and level warn/error.
- Secondary: nonce queue stall (`operator/nonce-queue.ts` — serialized sends
  stop advancing), volume-cap rejections (`operator/volume-cap.ts`, default
  100 tx/h).

## Diagnosis (ordered)

1. Is the worker up? `GET /health` on the worker (same port as WS).
2. Which balance band is logged most recently — depleted, or signer error?
   (A key-rotation mistake looks like "insufficient funds" but fails with an
   address mismatch.)
3. Any stuck pending tx? Read inflight state (`operator/nonce-persist.ts`
   recovers it on restart via `getTransactionCount('pending')`).
4. Is the volume cap being hit because of an incident loop (mass retries)?
   That is a different incident — check queue congestion first
   (`matchmaking/congestion.ts`).

## Mitigation

**Case A — balance depleted:**
1. Top up from treasury multisig (Gnosis Safe — skill
   `gnosis-safe-multisig`). Amount: restore > 5 RON; never route top-ups
   through the operator itself (chicken-and-egg with gas).
2. Expected: balance monitor returns to `HEALTHY` within its poll interval.
3. Drainage resumes automatically — nonce queue is durable across restarts.

**Case B — stuck tx (queued behind a low-fee tx):**
1. RBF bump per `operator/rbf.ts` (≥10% priority-fee bump, hard caps
   100 gwei priority / 200 gwei max).
2. If still stuck after 15 min, restart the worker — inflight recovery
   re-syncs the nonce from chain.

**Case C — key compromise (never assume, always ask):**
1. Rotate signer immediately: deploy/update operator credentials off the
   hot path; on-chain role change (`OPERATOR_ROLE` grant/revoke) goes through
   the multisig.
2. Treat as incident with postmortem (see `postmortem-template.md`); audit
   logs for unexpected tx since last known-good.

## Verification after fix

- New `createDuel()` tx confirmed with `action: operator_tx` structured log.
- Nonce queue depth returns to 0 within one matchmaking tick.
- Pending VRF requests start resolving (see `vrf-callback-stuck.md` B-side).

## Escalation

Owner (multisig holder) for anything touching roles or treasury. If funds
movement is anomalous, this becomes SEV1 and `mass-cancel.md` runs too.

- Last tested: 2026-08-31 (tabletop — first live drill tracked in checklist E-group).
