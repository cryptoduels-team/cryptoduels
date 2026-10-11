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
- [ ] T1 — Recon: vault resolution/cancel paths (Vault, VaultSkill, Admin), reaper
- [ ] T2 — RED: vault fallback tests (deadline, operator, permissionless 2×, source
        event, instant-cancel blocked, skill cancel intact, late real callback no-op,
        reentrancy, zero-address/unknown-id edges)
- [ ] T3 — RED: coordinator commit-reveal tests (commitment stored, no plaintext seed
        readable pre-fulfill, revealed seed verifies keccak == commitment)
- [ ] T4 — GREEN: vault resolveFallback + instant-cancel gate + event
- [ ] T5 — GREEN: coordinator commit-reveal
- [ ] T6 — Worker: reaper fallback-resolve path (env deadline), RandomnessFailed
        alert subscription, tests
- [ ] T7 — Shared types + frontend: source in duel:result, Sileo toast, history
        badge, tests
- [ ] T8 — Full verification (forge-equivalent hardhat suite, worker vitest, web
        vitest, type-check) + work-unit commits + PR

## Evidence
(none yet — populate per task as it completes; never pre-filled)

## Commits
(none yet)

## Out of scope
- Mainnet deployment (real Ronin VRF + F2 both supported by the same vault code).
- Bot / matchmaking changes (fallback does not touch pairing).
- skill games (chess/pong) — their timeout/forfeit mechanics are separate.

## UPGRADE UUPS EJECUTADO (2026-10-11) — paquete completo vivo en Saigon
- Coordinador v2: 0x7de2e0Fd4E494Ff6bF608d46f99E45b7a362423C (skip-on-failure + commit-reveal + gas cap + sweep).
- Vault impl nueva: 0xf0617030863b2c46c92c47a651626ac574873952 (upgrade tx 0xd01a1f55, bloque 56214962). Proxy intacto 0xf46e…77e. storage:check ✓ antes.
- Worker Railway realineado: vrf:coordinator_aligned con 0x7de2e0 (boot guard PASS) tras actualizar VRF_ADDRESS+TESTNET_VRF_ADDRESS.
- Smoke happy-path: duelo #229 CREATED→RESOLVED (premio 1.9 USDC). Smoke fallback: duelo #230 sin fulfill → resolveFallback tras 302 bloques → RESOLVED. FALLBACK LIVE VERIFIED.
- Commit del e2e con coordinador v2: pendiente (scripts/e2e-vrf-fix-verify.ts modificado en local).
