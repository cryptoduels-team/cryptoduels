# Permissionless Settlement Wiring — ODD task

Header: settlement feature, director-authorized 2026-11-22. Wires the EXISTING
on-chain EIP-712 path (`CryptoDuelsVaultSkill.settleSkillDuel`, ATTESTOR_ROLE
already rotated to a dedicated key in Railway) using the patterns extracted
from EWIO and ChainEsport REA (documented in odd/rea-intelligence/). The
design is NOT invented here — it comes from the two REA docs below.

## Specs

S1 (director, verbatim): "Cablear el settlement permissionless usando los
patrones de EWIO/ChainEsport ya documentados (no hay que inventar diseño)."

S2 (design sources, binding):
- `odd/rea-intelligence/duel-lifecycle/ewio-settlement-ladder.md` — per-duel
  settlement preference (`api_when_possible` / `player_confirm_only`),
  first-tap-locks consensus (one player proposes a winner, the other confirms
  with their own key), explicit pre-settlement consensus reset.
- `odd/rea-intelligence/duel-lifecycle/chainesport-dispute-machine.md` —
  dispute = immediate void (both stakes back, no fee), NOT a fifth on-chain
  state; disagreement must be user-visible.
- Contract truth (CryptoDuelsVaultSkill.sol:224-271): EIP-712 domain
  {name:"CryptoDuels", version:"1", chainId, verifyingContract=vault}, struct
  SkillResult(duelId, winner, replayHash); ANYONE can submit; recovered
  signer MUST hold ATTESTOR_ROLE; settles identical to resolveSkillDuel.

S3 (scope discipline): full wiring spans worker (signing, WS protocol, saga)
+ web (Won/Lost/Dispute UI) — multiple work units across sessions. This
feature doc tracks all of them; each lands as its own commit slice.

## Boundary conditions

- The ATTESTOR key NEVER signs a result that the consensus layer has not
  produced (attestation is the last step, after player agreement or the
  documented disagreement path).
- Void-on-disagreement refunds both stakes without fee — must match the
  existing cancel/refund path semantics (ADR-0037 ladder untouched).
- settleSkillDuel is permissionless on-chain: the worker SUBMITS but so can
  anyone; our UX must not assume we are the only submitter.
- WS protocol changes go through packages/shared schemas with BigInt-as-string
  at the boundary; versioned messages per message-protocol-design skill.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S2 | Worker: EIP-712 attestation signer module (typed-data builder + signTypedData with ATTESTOR_PRIVATE_KEY + recover/verify helper) with fixture-key unit tests proving contract-equivalent digests | DONE (mwrsrm07-7, this branch) |
| T2 | S2 | Worker: result-report consensus layer (Won/Lost/Dispute messages, first-tap-locks, disagreement→void request) — shared schemas + worker handlers | feat branch |
| T3 | S2 | Worker: settlement-preference per duel + submission path (prefer permissionless settle when attested, fall back to operator resolveSkillDuel) | feat branch |
| T4 | S2 | Web: Won/Lost/Dispute UI on skill-duel end + disagreement visibility | feat branch |
| T5 | S1-S3 | End-to-end: Saigon test duel settled via permissionless path, evidence in log | feat branch |

## Log

L1 (2026-11-22, director): "procede con lo que queda: 2. Cablear el
settlement permissionless usando los patrones de EWIO/ChainEsport ya
documentados (no hay que inventar diseño)."

L2 (2026-11-22, execution): T1 done by worker mwrsrm07-7. RED: 3 tests failing
(module absent, schema field absent); GREEN: settlement 14/14, config 33/33
preserve, type-check clean, biome clean. Typehashes hardcoded from
CryptoDuelsVaultSkill.sol:39-45 and verified contract-equivalent by manual
keccak256 recomputation. ATTESTOR_PRIVATE_KEY optional in env (empty =
settle:attestor_disabled, vrf-oracle convention). T2-T5 remain (consensus,
preference/submission, web UI, e2e).

L3 (2026-11-22, execution): T2+T3 done by worker mwrtrvxn-8. Shared schemas
settle-messages.ts (settle:report/settle:reset in, settle:consensus out,
duel:force_cancelled gains 'dispute', errors 4045-4047, BigInt-as-string).
Consensus state machine in settlement/consensus.ts (first-tap-locks,
dispute-voids, terminal-final, Redis CAS via Lua — wire test caught and
fixed a real unpack/nil-hole bug). Controller settlement/controller.ts
(participant guard, bounded CAS retry, broadcasts; void path REUSES cancel
semantics — CANCELLED + clearVrfTracking + clearMatchmaking, no 5th on-chain
state per chainesport-dispute-machine conclusion). Submission
settlement/submission.ts (attestor path via T1 signer + NonceQueue
settleSkill:<duelId>, attestor-disabled fallback to operator
resolveSkillDuel, ADR-0033 drop-once). Bootstrap wiring via
config/settlement.ts factory (env-audits precedent). Gates: shared 496/496,
worker settlement+ws 615/615, full unit 3034, wire 6/6, abi-parity OK.
T4 (web UI) dispatched; T5 (Saigon e2e) pending.

L4 (2026-11-22, T4 + replayHash): web UI shipped (SettleReportPanel +
reducer, dispute CancelledState, 4045-4047 toasts) by worker mwrvq43t;
director-flagged replayHash gap closed server-side (controller falls back
to the resolver-persisted draw-seed hash — 3 RED→GREEN tests; the client
never needed to carry the hash, server-authoritative). Branch
feat/settlement-t2-t5 pushed. T5 (Saigon e2e) BLOCKED on merge+deploy:
steps = merge branch → Railway auto-deploys → confirm settle:consensus
logs + ATTESTOR key loaded (settle:attestor_disabled absent) → run
contracts/scripts/e2e/keeper-saigon.ts (or a chess duel) → verify
SkillDuelResolved emitted via settleSkillDuel (attested path) → record
tx hash here.
