# Runbook: VRF Callback Stuck

Severity: SEV2 (duels locked past fairness SLA); SEV1 if systemic (oracle
fully down) because player funds are escrowed until cancel.
Audience: on-call. Cancel paths are safe by design: late callbacks after a
cancel are silent no-ops (`INV-VRFIdempotency`, `docs/SECURITY.md`).

## Symptom

Active duel requested a random seed but no `DuelResolved` event within
~5–10 min. Ronin L2 blocks are ~2s, so the contract's `CANCEL_DELAY` of 300
blocks ≈ 10 minutes (SECURITY.md §"VRF no responde").

## Detection

1. On-chain: duels with `status == ACTIVE` whose `createdBlock + 300 <
   block.number`. The worker's recovery scan (`matchmaking/bot-recovery.ts`)
   already surfaces these for bot duels; real-player duels rely on the
   players calling `cancelDuel()`.
2. RPC gas spike: fulfillment price model is
   `gasPriceToFulfill = block.basefee + vault.vrfGasPriceOffset()`
   (default offset 30 gwei — `duels/vrf-fee-estimator.ts`,
   `contracts/AGENTS.md` Ronin gas rules). A basefee jump above the funded
   gas price stalls fulfillment.
3. Worker logs: `vrf_request` without matching `vrf_fulfill` past delay.

## Diagnosis (ordered)

1. Check Ronin basefee vs the fee the request funded
   (`vrf-fee-estimator.ts` estimate is logged at request time).
2. Check VRF coordinator liveness (Chainlink page for Ronin VRF).
3. Count affected duels: one duel → likely per-request issue; many → gas or
   oracle issue.

## Mitigation

**Case A — gas-price underfunding (most common):**
1. Owner (multisig) raises `vrfGasPriceOffset` on the vault so *new*
   requests carry a higher floor. Tunable — no upgrade needed.
2. Existing stuck requests: wait for basefee to fall back under the funded
   gas price, or proceed to Case B.

**Case B — requests will not fulfill:**
1. Players self-serve: after `CANCEL_DELAY` each player can call
   `cancelDuel(duelId)` — refunds both deposits, clears `inDuel`. Announce
   this in the status channel; it is the preferred path (no trust needed).
2. Operator-assisted: for duels the worker tracks, run the recovery path
   (`bot-recovery.ts` cancels on the operator side after the delay).
3. Systemic: `emergencyCancel(duelId)` (OPERATOR_ROLE) per duel — used when
   players are inactive/bots; requires the operator wallet healthy (see
   `operator-wallet-down.md` first if gas is dead everywhere).

**Case C — oracle outage:**
1. `pause()` the vault (blocks `createDuel`/`deposit`; `withdraw` and
   `cancelDuel` are NEVER paused — SECURITY.md §"Alcance de pause()").
2. Let in-flight duels age to cancel eligibility; players exit normally.
3. Unpause only after a fulfilled test request on Saigon is confirmed.

## Verification after fix

- A fresh duel reaches `DuelResolved` end-to-end (create → request →
  fulfill → notify).
- No duel left `ACTIVE` past `CANCEL_DELAY` without a cancel decision.
- If cancels happened: `INV-Accounting` spot check —
  `sum(balances) + sum(activeEscrows) + sum(accumulatedFees) ==
  USDC.balanceOf(vault)` via public read of `CryptoDuelsVault`.

## Escalation

Multisig owner for `vrfGasPriceOffset` tuning or `pause()`. Postmortem if any
duel was cancelled (player-fairness event) — `postmortem-template.md`.

- Last tested: 2026-08-31 (tabletop against Saigon duels).
