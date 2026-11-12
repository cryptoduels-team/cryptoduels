# Chance duels have a single resolution owner; the oracle never blocks the outcome

A chance duel is settled by the first honest source available — VRF if it answers,
the blockhash fallback if it does not — by exactly one automated process, with
expiration as the last resort only.

## Context

The chance-game resolution path accumulated six patches without ever acquiring a
guaranteed owner. Measured on Saigon (vault `0x7779d43095d3eee830b77aee9914e340d4253f20`,
2026-11-12):

- The VRF coordinator (`0xa60c1e07fa030e4b49eb54950adb298ab94dd312`) received
  **5 `RandomSeedRequested` events over ~200,000 blocks (~4.6 days) and fulfilled
  none**. Every chance duel on record (duels 6–10, COIN_FLIP/DICE) ended `EXPIRED`;
  the only resolved duels (2–4) are chess, which settles by operator attestation
  (ADR-0024), not by the oracle.
- Duel 10 (DICE) was created at block 57593840 and expired at 57594162 (+322
  blocks, keeper-initiated). **Zero `FallbackAnnounced` events exist** for it — or
  for any duel — in 14,000 scanned blocks, even though the worker reaper implements
  and tests the announce path (`apps/worker/src/duels/duel-reaper.test.ts`, "instant
  game ACTIVE … calls announceFallback"). In production the keeper process
  (`apps/worker/src/keeper-main.ts`, which owns permissionless `expireDuel`) won a
  race the worker never entered. Two automated processes, no single owner.
- The timing parameters are inverted by construction:
  `FALLBACK_MIN_AGE` (300, `contracts/contracts/CryptoDuelsVault.sol:93`) plus
  `FALLBACK_REVEAL_DISTANCE` (50, `:85`) = 350 blocks before `executeFallback` can
  run, while `duelExpirationBlocks` = 300 — read on-chain — opens permissionless
  expiration first. The permissionless fallback cannot beat its own expiry.
- `announceFallback` is operator-only until `createdBlock + 600` and
  permissionless afterwards (`CryptoDuelsVault.sol:232-245`); `executeFallback` is
  always permissionless.
- `VRF_AUTO_FULFILL_QA=true` is set in the production worker environment against the
  real coordinator — the exact trap documented in
  `docs/runbooks/vrf-coordinator-mismatch.md`.
- Prior decisions constrain the design: ADR-0022 makes the VRF player-funded and
  forbids the platform from funding it; ADR-0025 retired per-duel commit-reveal in
  favour of a single VRF path; ADR-0021 made expiration permissionless. Each was
  correct locally; together they leave the oracle as a single point whose failure
  converts every instant game into a silent refund after a "less than 15 minutes"
  wait.

## Decision

We will give chance-duel resolution exactly one owner per environment, with the
oracle demoted from dependency to opportunistic acceleration:

1. **One settle path.** The worker reaper is the only component that settles
   chance duels on Saigon. It already holds the operator key (it signs
   `createDuel`), so it announces the fallback at `createdBlock + FALLBACK_MIN_AGE`
   with no role changes. The keeper stays roleless by design
   (`apps/worker/src/keeper-main.ts`): it never announces, and it calls
   permissionless `expireDuel` only when `duelExpirationBlocks` have passed with no
   fallback announcement — the backstop after the owner had its window, never a
   rival in it. One process, one priority ladder: VRF callback → announce+execute
   fallback → expire.
2. **Timing guard, on-chain and in code.** A Safe transaction sets
   `duelExpirationBlocks = 900` on Saigon (bounds: `MIN_DUEL_EXPIRATION_BLOCKS=300`,
   `MAX_DUEL_EXPIRATION_BLOCKS=30 days`, `CryptoDuelsVaultAdmin.sol:30,42`), so
   expiration opens strictly after announce (300, operator) + reveal (50) with a
   550-block margin. The worker refuses to boot when
   `FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks`, so this
   inversion cannot ship again silently.
3. **Environment doctrine.** On Saigon the blockhash fallback (`announceFallback`/
   `executeFallback`) is the guaranteed primary resolver and the VRF is
   opportunistic. On mainnet the Ronin VRF stays primary and the blockhash fallback
   stays as backstop under the same guard. In neither environment does a duel wait
   on the oracle past the fallback window.
4. **Flag removal.** `VRF_AUTO_FULFILL_QA` and `VRF_AUTO_FULFILL` leave the
   production environment and their code paths are deleted in the implementing PR;
   the QA fulfilment loop it bypassed (`creator-vrf-auto-fulfill`) is retired with
   it.
5. **Phase 2, deferred.** Lowering `FALLBACK_MIN_AGE` (implementation upgrade) to
   bring Saigon resolutions near one minute, or deploying
   `contracts/contracts/test/TestnetVRFCoordinator.sol`, happens only if testnet
   gameplay density demands it. Phase 1 ships no contract deployment.

Phase 1 scope boundary: the player-funded VRF fee of ADR-0022 stays in place —
`createDuel` still requests randomness and the intent still pays RON — so the
"no RON needed beyond gas" UX is *not* part of phase 1 and
`PRE-MAINNET-CHECKLIST` C11 remains open. Removing the testnet fee is contract
work and belongs to phase 2 alongside the timing upgrade.

This decision changes no fund flow: escrow, refunds, fees and the permissionless
expiry of ADR-0021 are untouched; it changes only *who* resolves and *when*.

## Consequences

- **Positive**: every chance duel on Saigon resolves in bounded time (~12 minutes
  worst case in phase 1: announce at +300, execute at +350, expiry at +900 as
  backstop); one owner ends the keeper-vs-reaper race; `PRE-MAINNET-CHECKLIST` D4
  (global procedure for a dead coordinator) closes as a structural property instead
  of a runbook step; no new contracts; the QA flag family disappears.
- **Negative**: the blockhash seed is proposer-influenceable in principle — an
  accepted risk on testnet stakes that must never graduate to mainnet; fallback
  settlement costs two worker transactions (announce + execute); worst-case wait
  stays ~12 minutes until phase 2, and the RON fee the player funds the oracle
  with is unchanged until phase 2 removes it.
- **Trade-off**: on testnet we buy guaranteed liveness with weaker randomness; on
  mainnet we keep cryptographic strength and accept VRF-bound latency, with the
  blockhash fallback as the outage insurance this incident proves is necessary.

## Alternatives considered

- **Deploy `TestnetVRFCoordinator` and switch the coordinator**: rejected for now —
  the coordinator is immutable in the vault, so it forces a new implementation plus
  a proxy upgrade, and replaces one oracle with another keeper-driven fulfilment
  loop: more machinery, same single-owner problem, deferred to phase 2.
- **Wait for Ronin to repair the Saigon VRF**: rejected — zero fulfillments across
  4.6 days is already an unbounded external outage; the product must not gate on it.
- **Per-duel commit-reveal at creation**: rejected — ADR-0025 retired it deliberately;
  reintroducing it adds a signing step per match and reopens the two-path liquidation
  it removed.
- **Operator attestation for chance results** (the skill-duel model of ADR-0024):
  rejected — it hands the outcome of a money game to one key, the trust regression
  this architecture exists to avoid.

> Affects `docs/product/PRE-MAINNET-CHECKLIST.md` items **D4** (closes) and
> **B13** (runbook `vrf-callback-stuck.md` premise update required in the
> implementing PR).
