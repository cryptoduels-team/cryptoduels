# Feature: testnet-vrf-poison-queue

PR: #1454 (fix/testnet-vrf-poison-queue → main)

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
- [x] T5 — Coordinator unit/integration tests + worker hardening tests
- [x] T6 — Full verification: forge test + worker vitest + typecheck; work-unit commits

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
- T5 (RED→GREEN): D.1–D.3 dedupe-on-success tests (creator-vrf-dedupe.test.ts) — pre-fix the
  fulfilledTxHashes marker ran before the receipt, so a reverted/lost fulfill tx was never
  retried. Fixed: mark only on receipt.status === 'success'. Startup guard
  `verifyVrfCoordinatorAlignment` (vrf-coordinator-guard.ts, G1–G5) reads
  `vault.vrfCoordinator()` at boot and fail-fasts on mismatch — the live Saigon failure mode
  (vault → 0x9Ed1…, worker fulfilling 0xa3d4…) can no longer boot silently. Wired into
  bootstrap after verifyChainId; testnet-only (no-op when TESTNET_VRF_ADDRESS unset).
- T6: contracts 481 passing / 0 failing · worker 2818 passing / 4 skipped · type-check
  contracts+worker+web all green · solhint + aderyn + GGA + commitlint + trufflehog passed
  per commit. Debugging note: two self-caught issues — fake-timer deadlock in the retry tests
  (await-before-advance) and a first-draft `_refund` that reverted (would have reintroduced
  the poison via the fee path; fixed to non-reverting `RefundStuck` event).

## Commits (work units)
- `8f328860` test(contracts): reproduce poisoned VRF fulfill queue (RED)
- `a65e901c` fix(contracts): per-request skip-on-failure VRF fulfillment
- `c4b63ea3` fix(worker): add VRF coordinator guard and dedupe on success
- `b972d25a` test(contracts): use artifact ABI for RandomnessFailed decode

## Deployment cutover (director's decision, NOT in this PR)
The fix is in the coordinator SOURCE. The live QA coordinator `0xa3d4…61aa` is an old
version and the vault's immutable coordinator points to `0x9Ed1…000cE`. To activate:
1. Deploy the new coordinator (`deploy-testnet-vrf`).
2. UUPS-upgrade the Vault to an implementation constructed with the new coordinator
   (immutable in VRFConsumer — fund-path operation; use storage:check + upgrade tests).
3. Set worker `TESTNET_VRF_ADDRESS=<new coordinator>` (boot guard now enforces alignment).
4. Drain: owner calls fulfillPending() — with v2 semantics the poisoned requests are
   dropped (RandomnessFailed) and the live ones fulfill.
5. The 2 stuck ACTIVE duels (1 & 2): resolve via cutover or emergency-cancel by operator.
Alternative considered: full testnet redeploy (fresh vault+proxy) — strands player balances;
UUPS upgrade preserves state and exercises the production upgrade path.

## Coverage
Covered (planned): batch skip-on-failure; per-request fulfill; live+cancelled mix; empty queue;
non-owner rejected; refund path; double-fulfill; worker dedupe-on-success-only; retry after tx failure.
Out of scope: mainnet Ronin VRF wiring (real coordinator, unaffected); frontend (no change);
rescue of the currently deployed poisoned queue (cutover procedure documented at T4).

## Enterprise review (PR #1454) — R1 findings + fixes
Ran /enterprise-review v3.2.0 on the PR (SUBSTANTIAL: 9 files, 8 critical paths, R0+R1+R2+R3).
R1 THOROUGH team (6 agents) → 10 deduped findings. Fixes applied in this round:
- F-A retry/throw: known-reverted fulfill gets ONE internal retry; second revert throws
  VrfFulfillRevertedError (saga can react). Unknown outcomes stay fail-open (D.1–D.4).
- F-B gas: _fulfillBatch now O(1) per request (newest-first pop) — no shift loops, a deep
  queue can never OOG the drain; requests are independent so delivery order carries no weight.
- F-C refunds: RefundStuck gains reqHash; sweepStuckRefunds(to) owner-only dust recovery;
  worker scans fulfill receipts and warns on stuck refunds. Tests TP.5–TP.8.
- F-D tests: IndexOutOfBounds, exact MAX_BATCH=50 boundary, zero-events no-op, swap-pop
  order-instability documented + tested.
- F-F hot drift: verifyAndWatchVrfCoordinatorAlignment re-checks every 60s; drift →
  pauseController.pause(VRF_COORDINATOR_MISMATCH) (new PauseReason). Bootstrap stops the
  watch on shutdown; file kept ≤400 LoC by comment compression.
- Minor: EIP-55 checksum in G4 (viem getAddress), guard-skip info log, double-log merged,
  guard type widened to accept empty-string config.
Accepted with rationale: fulfilledTxHashes stays in-memory (bounded per worker lifetime;
contract+vault idempotent → restart duplicate is a no-op); RandomnessFailed event subscription
deferred to PR 2 (fallback resolution replaces reaper-cancel); no fulfillPending(maxCount)
overload (per-request path covers it); D-tests keep mock-call-count assertions (public contract).

## Enterprise review — R2 hardening (STANDARD team, incremental 20a7f7bb...HEAD)
4 agents: code-reviewer CLEARED (root-cause soundness table verified), silent-failure-hunter CLEARED,
pr-test-analyzer 1 HIGH + 2 MED, code-simplifier 3 LOW + 2 NIT. Fixes applied:
- sweepStuckRefunds now sweeps ONLY totalStuckRefunds (counter incremented on RefundStuck) —
  in-flight pending-request fees can never be drained (real bug found by review).
- onlyOwner modifier replaces 3 duplicated guards; StuckRefundsSwept moved to the event group;
  natspec on custom errors.
- warnOnStuckRefunds: empty catch → vrf:fulfill_refund_decode_failed warn (decode failures now
  leave a signal); redundant eventName filter removed. Covered by new vrf-fulfill-observability
  tests O.1–O.4 (real encoded log, clean receipt, missing logs, corrupt log skip).
- Guard watch: onDrift call guarded (no unhandled rejection), per-tick aligned log at debug
  (no 1,440 info lines/day), label vrf:alignment_watch_check_failed (not rpc-blaming).
- Test hardening: G3 full mismatch message, D.4 asserts typed cause (VrfFulfillRevertedError),
  TP.5 asserts exact StuckRefundsSwept amount + totalStuckRefunds reset, TP.7 asserts the 49
  RandomnessFailed events of the newest-first batch, G4/G6/G7 timer flushes.
Accepted: D.2 dedup-via-call-count (public contract; Set is private by design); attemptKey
ternary (clear as written); viem skips corrupt individual logs silently (documented behavior,
O.4 locks it in).
Verification: contracts 485/485, worker 2825+4 skipped, type-check 4/4, GGA+solhint+commitlint green.

## Enterprise review — R3 polish + senior gate (FINAL)
4 agents: code-reviewer 1 MED (CEI in sweepStuckRefunds — reentrancy could drain in-flight fees),
2 LOW + 2 NIT; silent-failure-hunter CLEARED; pr-test-analyzer CLEARED; code-simplifier 1 NIT.
Fixes: CEI reorder in sweepStuckRefunds (counter+event BEFORE transfer); fee.toString() without
optional chaining; unified aligned log label with tick field; duplicate docblocks removed
(guard + contract natspec).
Senior gate (operativo, sobre cada fichero del diff final): CEI fund-path OK, owner-only gates OK,
fund-adjacent observability señalizada, no silent failures abiertos, escala O(1) por request.
VERDICT FINAL: CLEARED — 0 HIGH+ tras fixes.

## CUTOVER EJECUTADO (2026-10-10) — fix vivo en Saigon
- Descubrimiento clave: Railway worker YA corre el merge (#1454, commit 88674678, deploy 12:34Z) con TESTNET_VRF_ADDRESS=0x9Ed1… (el coordinador REAL del Vault) y VRF_AUTO_FULFILL_QA=true → boot guard PASS. El incidente original fue el mismatch worker→0xa3d4; hoy están alineados.
- El Vault vivo es un build PRE-draw-seed (struct de 8 campos, 17277 bytes, keccak 0xa3ed7ab0…) — NO coincide con el source actual (delta: _settleDuel #1383, fixes #1382, draw features sin desplegar). Upgrade UUPS a ciegas habría llevado código no desplegado al camino del dinero.
- Decisión (conservadora, dentro del runbook): alivio inmediato SIN upgrade on-chain. Evidencia: el Vault vivo es late-callback safe (LateVrfCallback no-op verificado en vivo, tx 0x0a3db22a) y descarta reqHash desconocidos sin revertir; 0x9Ed1 no está envenenado.
- Ejecutado: fulfillPending en 0x9Ed1 como owner → cola drenada a 0 (tx 0x0a3db22a, LateVrfCallback duel 227). Smoke E2E en Saigon real (scripts/e2e-vrf-fix-verify.ts, PR #1455 merged): duelo 228 CREATED→RESOLVED, premio 1.9 USDC, fee 0.1, inDuel limpio.
- DEUDA registrada (va con PR 2): upgrade UUPS del Vault al coordinador v2 (skip-on-failure) + cambios pendientes del vault (_settleDuel etc.) revisados en bloque, con storage:check + timelock (scheduleUpgrade→executeUpgrade, upgradeDelay=0 en testnet) + smoke. Residual aceptado mientras tanto: v1 es envenenable por la vía de refund (RefundFailed revierte el lote) si un atacante quema RON propio — mainnet usa el VRF real de Ronin.
- Env worker local (si pruebas en local): TESTNET_VRF_ADDRESS=0x9Ed1cd7CFFb81c18197C201ea2969036064000cE · VRF_AUTO_FULFILL_QA=true (el boot guard verifica la alineación al arrancar).
