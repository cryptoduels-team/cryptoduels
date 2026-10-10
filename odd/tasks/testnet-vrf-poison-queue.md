# Feature: testnet-vrf-poison-queue

## Goal
Fix the persistent VRF duel cancellation cascade on testnet: `TestnetVRFCoordinator.fulfillPending()`
is all-or-nothing over the shared pending-request queue; a cancelled duel's orphaned request
reverts the whole batch (`DuelNotActive` → `CallbackFailed`), poisoning the queue and hanging
every subsequent instant duel until the Duel Reaper refunds it (~1 min each).

## Root cause (verified in code, read-only turn)
- `contracts/contracts/test/TestnetVRFCoordinator.sol` — `fulfillPending()` iterates ALL pending
  requests and reverts `CallbackFailed` on the first failed consumer callback.
- `CryptoDuelsVault` reverts `DuelNotActive` when the duel was already cancelled.
- Reaper cancels a hung duel while its VRF request is still queued → poison.
- Worker calls fulfill only when `TESTNET_VRF_ADDRESS` set AND `VRF_AUTO_FULFILL_QA=true`.

## Decision
Option A (director-approved): per-request fulfillment + skip-on-failure semantics in the
TESTNET-ONLY coordinator. Never revert the whole queue. Mainnet uses the real Ronin VRF
Coordinator (per-request, async) and is untouched.

## Tasks
- [x] T1 — On-chain verification (pendingCount/owner) vs deployed Saigon coordinator
- [x] T2 — Read Vault VRF wiring + worker creator dedupe/retry path
- [x] T3 — RED: test reproducing the poisoned queue (TP.1–TP.4)
- [x] T4 — GREEN: coordinator fix (skip-on-failure batch + per-request fulfillment)
- [ ] T5 — Coordinator unit/integration tests + worker hardening tests
- [ ] T6 — Full verification: forge test + worker vitest + typecheck; work-unit commits

## Evidence
- T1 (2026-10-10, Saigon): coordinator `0xa3d4…61aa` → `pendingCount()=2`; `owner()` REVERTS (deployed
  coordinator predates current source — no owner guard). Vault `0xf46e…77e` `duelCounter=227`;
  duels 1 & 2 ACTIVE, 1 USDC each, reqHash `0x…03` (old block-number-style coordinator), players
  stuck via inDuel. `cast send fulfillPending()` → **reverted `CallbackFailed(0x2cd5…)`** — poisoned
  queue CONFIRMED live. Note: `contracts/.env VRF_ADDRESS` points to Ronin's official coordinator
  (`0xa60c…312`); the QA testnet coordinator is `0xa3d4…61aa`.
- T2: `_vrfCoordinator` is `immutable` in `vendor/VRFConsumer.sol` → swapping coordinators
  requires a Vault UUPS upgrade (out of PR-1 scope; cutover documented at T4). Worker
  `creator.ts`: `fulfilledTxHashes.add()` runs BEFORE receipt wait (dedupe-on-failure bug);
  fulfill is gated on `TESTNET_VRF_ADDRESS` + `VRF_AUTO_FULFILL_QA`. Vault callbacks are
  late-safe (V.17–V.19) — the live poison mechanism is `OnlyCoordinatorCanFulfill`.
- T3 (RED): TP.1–TP.4 fail as expected (fulfillPending reverts / fulfillRequest missing);
  V.1–V.24 still green. Mock `contracts/contracts/test/MockRevertingConsumer.sol` added.
- T4 (GREEN): v2 coordinator — `fulfillPending()` bounded to MAX_BATCH=50, skip-on-failure
  (drops + `RandomnessFailed` event), `fulfillRequest(index)`, non-reverting refund
  (`RefundStuck` event — a reverting refundAddr can no longer poison the batch either),
  CEI preserved, OnlyOwner kept (V.16). Self-critique catch: first draft reverted on refund
  failure — would have reintroduced the poison via the fee path (testnet duels send 0.02 RON).
  contracts suite: 481 passing, 0 failing.

## Commits (work units)
(none yet)

## Coverage
Covered (planned): batch skip-on-failure; per-request fulfill; live+cancelled mix; empty queue;
non-owner rejected; refund path; double-fulfill; worker dedupe-on-success-only; retry after tx failure.
Out of scope: mainnet Ronin VRF wiring (real coordinator, unaffected); frontend (no change);
rescue of the currently deployed poisoned queue (cutover procedure documented at T4).
