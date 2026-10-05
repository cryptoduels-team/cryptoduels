# GitHub Issues Backlog — 9 automated review issues (2026-09-16 → 2026-10-04)

## Goal
Resolve every finding in the 9 open automated issues (daily reviews, docs audits, memory reviews), oldest first (#1238 → #1379), deduplicating overlaps between consecutive audits. Professional web3 gaming standard; verify everything point-to-point.

## Issue inventory (chronological)
| # | Date | Type | Findings | Key overlaps |
|---|------|------|----------|--------------|
| #1238 | 09-16 | Daily Review | 16 (1 HIGH) | bulkhead drain (#1247), ws test dedup (#1265), skills drift (#1360) |
| #1247 | 09-19 | Daily Review | 11 (3 HIGH) | natspec ownership contradiction; foundry rules dead targets; bulkhead hang |
| #1263 | 09-20 | Docs Audit | 16 (1 C) | OZ STACK.md (→#1379), emergency-pause B15 (→#1379), index rows (→#1379), PHASES refs (→#1379), ADR 0011 |
| #1265 | 09-20 | Daily Review | 31 (7 H) | empty VRF invariant, phantom safe-init test, echidna consumer, lastGasPriceToFulfill, Dependabot ×3 |
| #1282 | 09-21 | Memory Review | 7 human decisions | mem_judge/mem_compare mechanically; CCS tombstones |
| #1326 | 09-27 | Docs Audit Run 2 | 20 (3 C) | **schema .max(4) is a CODE BUG** (RPS=5); RPS missing from RESOLVER/GAMES/ARCH; persists in #1379 |
| #1327 | 09-28 | Memory Review W40 | 0 pending | verify and close |
| #1360 | 09-30 | Daily Review | 12 (4 H) | 24× next.config.ts dead targets; pragma 0.8.37; version reconciliation; validate-skills root fix |
| #1379 | 10-04 | Docs Audit Run 3 | 16 (2 C) | gameType domain docs (persists #1326); 7 index rows; OZ; runbook; 2 ADRs; Currency markers |

## Execution plan (waves)
1. **Verify**: 3 scouts determine VIGENTE / YA-FIXED / OBSOLETO per finding with evidence.
2. **Wave 1** — code #1238+#1247 (worker/contracts): operator case-sensitivity, bulkhead timeout+logger, VAULT_ADDRESS from deployments, ws tests dedup, docstrings.
3. **Wave 2** — code #1265: contracts test fixes (VRF invariant, safe-init, echidna, gas formula), LiveActivityFeed, nonce resync.
4. **Wave 3** — docs #1263+#1326+#1379: STACK.md OZ, README index, emergency-pause runbook, ADRs, gameType domain (+ schema .max fix), Currency markers, PHASES refs, Pong netcode, Effect layer.
5. **Wave 4** — skills/tooling #1360+#1238: next.config.mjs, pragma, versions, validate-skills target check, app/** coverage.
6. **Wave 5** — memory #1282+#1327: mem_judge verdicts, tombstones consolidation.
7. **Wave 6** — Dependabot: evaluate 3 PRs (peers + coverage gates), merge or close.
8. **Close**: comment + close each issue, final sweep.

## Evidence log
### Waves 1-6 executed (2026-10-05, branch fix/automated-issues-backlog-2026-10, tip 6c6c481f)
- Wave 1a worker: 1bf097d2 (nonce resync rejection TDD, escalation logging, dead test removal, WS test dedup, CB unification).
- Wave 1b contracts: 9598c7d6 (natspec ownership reconciled — FACT: initialize grants _owner, transfer IS required), a4c76a51 (pause env), ea669ecf (EXPECTED_IMPL fail-closed), 080ccd81/9194c547 (ProxiableUUID), 8bdd2f32 (VRF invariant implemented).
- Waves 3a/3b docs: 057ce895 ODD doc, 0b38a9f0 (RPS property tests), 3410a3be (constitutions+GAMES+diagram), STACK/README/runbook/ADRs 0014-0016.
- Wave 4 skills: c0a123d9 (validate-skills target guard + 25 dead targets fixed), fd73a989, ffb7ceb6, ffb7ceb6-fix contracts/contracts revert (ffb7ceb6).
- Delta advisory fixes: 7dc0552b, 24ecf001, d429afdf (connectOperatorFromEnv), 6c6c481f (symlink tolerance).
- Native review receipts: full candidate exceeded lens budget → split into 4 chained slices + delta = 5 lineages burned: review-4cc167edf2f5d2ca (contracts), review-8a962a2075f75926 (docs), review-3724c56026f8c0cf (skills, 4 lenses), review-49fc52c60e8cfe70 (code, 4 lenses), review-d279331bf80abe07 (delta, 4 lenses). All approved+acknowledged.
- Remaining advisory SUGGESTIONs from lineage 16 recorded as polish (plugin reuse in loop, wsurl-encode, module-state in validate-skills) — non-blocking per protocol; tracked here, not re-reviewed.
- Issues: all 9 closed with resolution comments (0 open issues, 0 open PRs).
- Memory: 6 mem_compare verdicts registered (issue #1282); tombstones CCS left for director decision.

### Lessons
- gh pr merge --delete-branch on a stacked base auto-closes dependent PRs (see session memory).
- Native review budget: ~85-file candidates exceed lens context — slice by area.
- GGA hook auto-stages: work-unit commits must account for hook staging behavior.

### Wave 0 — verification (3 scouts, 2026-10-05)
- YA-FIXED since audits: #1238 A1,A3,A4,A5,A8,A9,A10,A11,A13,A14,A15,A16; #1247 B2,B3,B7,B9; #1265 D2,D3,D4,D6,D9,D10,D12,D13,D15,D16,D17,D18,D19,D20,D21,D23,D26,D27; #1360 E1,E2,E4,E6,E7,E8,E12; #1326 C14,C21,C22; #1263 C4(ADR-0011 exists w/ different topic),C7.
- VIGENTE code: B1 natspec/ownership (CAMBIADO→CryptoDuelsVaultSkill.sol:55); B4p pause-contracts.ts hardcode; B5 EXPECTED_IMPL fail-open (safe/upgrade-vault-via-safe.ts:116); B6 ws test dup; B10 ProxiableUUID dup const; D1 VRFIdempotency empty invariant; D5 verify-skills games path; D7 emits collapsed (VaultSkill.sol:106-108); D11 CompensationEscalation swallow (saga:465-478); D22 nonce re-queue stale; D24 typeof test; A2 3 CB impls (listener inline); A12 Math.random jitter.
- VIGENTE docs: C1 STACK OZ; C3 README index ×7; C5 emergency-pause runbook B15; C6 PHASES refs ×5; C8 SIWE timer; C9 ARCH Effect+RPS; C10 it.todo; C11 link text; C12 cb-state wording; C13 audit 11→13; C15 RESOLVER INV-Domain {0,1,2} vs code 5; C16/C23 INV-17 + SkillDuelDrawDecided; C17 GAMES ×5; C18 PHASES RPS; C19 ARCH diagrams; C20 diagram html; C24 2 ADRs; C25 currency markers; C26 STACK pino/Next/Pong netcode; C27 PROCESSOR; C28 crossTier JSDoc.
- VIGENTE skills: A6 gh version; A7 dead ref; D5; D14 gentle-shell; E3 motion@^12; E5 next 16.3.6; E10 checklist mjs; E11 app/** coverage; E13 validate-skills target check; B8 note rule.
- Dispositioned (no change needed): D25 (comment already present), B11 (negative bigint intentional for clamp coverage), E9 (historical traceability table), C4 (ADR-0011 covers different decision; same-tier ADR re-eval in docs wave).

## Decisions log
- (filled per wave)
