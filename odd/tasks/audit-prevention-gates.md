# Audit prevention gates — run-2 determinism

Closing the security-audit run-2 gap: every defect class the audit marked "deterministically
preventable" becomes a gate, invariant, or errata in this repo — not prose.

## Specs

- S1: "coordinator-parity (extendiendo check:abi-parity + chain-read que upgrade-vault-v2.ts
  ya hace)" — a gate that fails when the VRFCoordinator source drifts from the committed
  deploy artifact, with a dated baseline for the known live drift (redeploy deferred to the
  director), plus a network diag script comparing the artifact against live chain bytecode.
  [Correction 2026-11-21, T1 implementation evidence: the oraclePk() getter claim in the
  audit finding was wrong — solc compiles `uint256[2] public oraclePk` to the per-element
  getter `oraclePk(uint256)` (0x4477d06f) on BOTH sides, so source↔artifact drift is
  exactly one selector: ZeroRefundAddress() 0x66928bea. Additionally the LIVE chain is
  OLDER than the committed artifact (3 custom-error selectors absent from live bytecode) —
  the diag exits 1 on that until the director's redeploy; that is its designed pre-remediation
  state.]
- S2: "startup-audit anti-wildcard en SIWE_DOMAINS" — the worker warns loudly (existing audit
  pattern) when SIWE_DOMAINS/SIWE_DOMAIN contains a wildcard, pinned by a test.
- S3: "gate estructural anti-writeContract-sin-nonce" — a structural gate that fails on any
  operator-EOA writeContract without an explicit nonce outside the NonceQueue adapters, AND
  the two existing offenders (VRF keeper fulfill, reaper expireDuel) routed through the
  existing NonceQueue so the gate is born green.
- S4: "knip sin eximir el schema muerto" — the dead packages/shared ws InboundMessageSchema
  (zero consumers, header claims to be the worker wire contract) is deleted or marked
  deprecated so drift between it and the real worker schema is impossible.
- S5: "warn por INTERNAL_RATE_LIMIT_SECRET unset" — the worker warns in production when the
  distributed rate-limit gateway is inert (secret unset), pinned by a test.
- S6: "assert post-deploy de ATTESTOR" — a diag script (repo precedent: contracts/scripts/diag-*.ts)
  that reads hasRole(ATTESTOR_ROLE, operator) on the deployed vault and can enforce (exit ≠ 0)
  when the role is still concentrated on the operator key; wired into PRE-MAINNET-CHECKLIST.
- S7: "forge test del invariant del ladder" — a Foundry test pinning the real fallback-ladder
  arithmetic (announce@createdBlock+300, execute@~+351, BEFORE the 450-block expiry) so the
  ADR-0037 claim can never silently drift again.
- S8: "Los 3 no linteables... reducen a invariant tests + documentación" — ADR-0037 corrected
  as a dated errata in all three locations that repeat the 550-block claim (ADR body,
  CryptoDuelsVaultAdmin.sol comment, duel-expiration test comment); threat-model note that
  the XFF containment depends on Vercel's edge overwrite (platform migration re-triggers).
- S9 (director's list, items 1-3 are NOT this task — they stay the director's decisions):
  redeploy coordinator, rotate ATTESTOR_ROLE + raise upgradeDelay, set
  INTERNAL_RATE_LIMIT_SECRET in Railway. This task builds the gates that make those actions
  safe and verifiable; it does not execute them.
- S10: "Aplica mejores prácticas y estándares de 2026" — 2026 patterns already in the repo
  (baseline gates, env-validator audits, node --test for script gates, Foundry tests) are
  reused rather than invented.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S1 | writer: coordinator-parity gate + baseline + diag chain-read | 8bfec0098 |
| T2 | S2, S5 | writer: worker startup audits (siwe wildcard + rate-limit secret) | a72cd20b5 |
| T3 | S3 | writer: nonce gate + route keeper/reaper through NonceQueue | 4a23c96b8 |
| T4 | S4 | writer: dead shared schema removal | a72cd20b5 |
| T5 | S6 | writer: diag-attestor-split + PRE-MAINNET-CHECKLIST row | 21f60332e |
| T6 | S7, S8 | writer: forge ladder test + ADR-0037 errata + threat-model note | 21f60332e |
| T7 | S1-S7 | parent inline: ci:local stage wiring + package.json entries + knip workspace | 796f77985 |

## Log

- L1 (2026-11-21, director): "procede con: Prevención determinista (el apartado que
  pediste) [...los 7 items...] Aplica mejores prácticas y estándares de 2026" — repo-scope
  work authorized. Items 1-3 of "lo que falta" (redeploy on-chain, role rotation, Railway
  secret) explicitly remain the director's decisions (AGENTS.md irreversible-action rule);
  the audit report already lists them as open action items.
- L2 (2026-11-21, loader/enforce-skills v5.3.0): manifest delivered; branch
  sec/audit-prevention-gates created (was on main). ADR correction mode decided: dated
  errata in-place (factual arithmetic fix, decision unchanged), full supersede rejected as
  disproportionate.
- L3 (2026-11-21, director via interaction): T4 option A — the BDD spec validates against
  the worker's REAL ClientMessageSchema and its 3 lying scenarios were flipped to production
  truth (green-against-a-lie was the defect; the v-validation aspiration stays in
  structural-debt, not in a red spec).
- L4 (2026-11-21, T1 implementation evidence): S1's oraclePk drift claim CORRECTED — solc
  compiles uint256[2] public to per-element getter on both sides; source↔artifact drift is
  exactly ZeroRefundAddress; live chain is older than the committed artifact (3 error
  selectors absent). Run-2 FINDINGS-DETAIL annotated.
- L5 (2026-11-21, parent wiring): coordinator-parity shares the new 'hardhat' group with
  the contracts stage (same artifacts/cache dirs — the R1 stale-build-info lesson);
  operator-nonce stage early (fast scan); packages/shared added to knip workspaces (T4
  writer flag); package.json gains check/test entries for both gates + test:hooks.
- L6 (2026-11-21, enterprise-review R1, group C): the 3 BDD expectation flips in
  specs/features/websocket-core/ (envelope v validation, duel:cancel) assert production truth per
  this review round; they implement option (b) of the pending wire-format decision (structural-debt
  L7: v-validation and/or a duel:cancel variant), which REMAINS OPEN for the director — if
  ratified later as (a), the three scenarios revert with this entry as the trail.
- L7 (2026-11-21, enterprise-review R1, group C): S7 delivered as a Hardhat TS test
  (contracts/test/fallback-ladder-timing.test.ts) instead of the ODD's "Foundry test": the existing
  contract fixtures live in hardhat and the pinning semantics are identical; it runs in the
  contracts stage.
