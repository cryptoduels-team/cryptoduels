# Feature: vrf-fallback-resolution (PR 2)

## Goal
A matched instant (VRF) duel ALWAYS resolves — never refunds, never emergency-cancels.
Worst case, the system resolves it with clearly-labeled fallback randomness and the
player is told exactly what happened (Sileo toast + duel history row with the
resolution source).

## Director-approved design (2 PRs, this is #2)
- **F2 fallback (universal, mainnet-compatible)**: the VAULT resolves with on-chain
  randomness (`prevrandao ^ duelId ^ blockhash(n-1)`) after a deadline. Lives in the
  vault so it works with ANY coordinator (testnet QA + mainnet Ronin VRF).
- **F1 committed-seed**: dropped — the commit-reveal change (below) removes the
  plaintext seed from coordinator storage, and F2 is oracle-independent. Registered
  in the PR-1 design conversation; superseded here (documented trade-off).
- **Commit-reveal (testnet coordinator)**: pending requests store keccak(seed), not
  seed — kills the pre-resolution seed leak (cancel-griefing window).
- **No player cancel for instant games**: cancels were the griefing half of that leak.
- **Reaper resolves instead of cancelling** (operator calls resolveFallback after
  the deadline; permissionless after 2× the deadline — liveness without our infra).
- **Transparency**: new `DuelResolvedByFallback(duelId, source)` event + `source`
  field on the worker's `duel:result` WS message → Sileo toast + history badge.
- **Bundled vault UUPS upgrade**: v2 coordinator (skip-on-failure, gas-capped) goes
  live via this PR's upgrade together with the pending undeployed vault deltas
  (_settleDuel #1383, fixes #1382) — one reviewed deployment, storage-gated.

## Tasks
[x] T1 — Recon: vault resolution/cancel paths (Vault, VaultSkill, Admin), reaper
[x] T2 — RED: vault fallback tests (deadline, operator, permissionless 2×, source
        event, instant-cancel blocked, skill cancel intact, late real callback no-op,
        reentrancy, zero-address/unknown-id edges)
[x] T3 — RED: coordinator commit-reveal tests (commitment stored, no plaintext seed
        readable pre-fulfill, revealed seed verifies keccak == commitment)
[x] T4 — GREEN: vault resolveFallback + instant-cancel gate + event
[x] T5 — GREEN: coordinator commit-reveal
[x] T6 — Worker: reaper fallback-resolve path (env deadline), RandomnessFailed
        alert subscription, tests
[x] T7 — Shared types + frontend: source in duel:result, Sileo toast, history
        badge, tests
[x] T8 — Full verification (forge-equivalent hardhat suite, worker vitest, web
        vitest, type-check) + work-unit commits + PR

## Evidence
(none yet — populate per task as it completes; never pre-filled)

## Commits
(none yet)

## Out of scope
- Mainnet deployment (real Ronin VRF + F2 both supported by the same vault code).
- Bot / matchmaking changes (fallback does not touch pairing).
- skill games (chess/pong) — their timeout/forfeit mechanics are separate.

## Evidence (final)
- T2/T3 RED: 8 FB tests fallando antes de implementar (resolveFallback inexistente).
- T4/T5 GREEN: vrf-fallback 8/8 · vrf-fulfillment 33/33 (V.17/V.19 reescritas al nuevo diseño con emergencyCancel).
- Contratos totales: 494 passing (18 tests de cancel reescritos al nuevo diseño por el worker, verificados).
- T6/T7 (worker delegado): reaper→resolveFallback (env REAPER_FALLBACK_RESOLVE_AFTER_BLOCKS=300), RandomnessFailed alerta error-level, resolutionSource vrf|fallback end-to-end (ABI→operator→reaper→processor→shared→web reducer→Sileo toast→badge ResultState), golden snapshot actualizado, 3 ficheros partidos al cap 400 (processor 398, duel-operator 197, duel-reaper 309).
- Verificación: contratos 494 · worker 2827+4 skip · web 2128 · type-check 4/4 · GGA/solhint/commitlint/trufflehog por commit.
## Commits
- 23f2a308 feat(contracts): vrf fallback resolution and commit-reveal seed
- 8ab296ed test(contracts): rewrite instant-duel cancel tests to fallback
- 7efbaedb feat(worker): fallback resolution pipeline to player surface
