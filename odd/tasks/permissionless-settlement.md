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
| T2 | S2 | Worker: result-report consensus layer (Won/Lost/Dispute messages, first-tap-locks, disagreement→void request) — shared schemas + worker handlers | DONE (mwrtrvxn-8, PR merged) |
| T3 | S2 | Worker: settlement-preference per duel + submission path (prefer permissionless settle when attested, fall back to operator resolveSkillDuel) | DONE (mwrtrvxn-8 + signing fix 98c4a2666 / PR #1747) |
| T4 | S2 | Web: Won/Lost/Dispute UI on skill-duel end + disagreement visibility | DONE (mwrvq43t, PR merged) |
| T5 | S1-S3 | End-to-end: Saigon test duel settled via permissionless path, evidence in log | DONE (duelo 31, L5-L7) |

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

L5 (2026-11-22, T5 DONE — Saigon live e2e, attested path PROVEN):
Production Railway worker (commit 98c4a2666) + vault proxy 0x7779…3f20
(impl 0x03ba…1d54). Flow: two real wallets SIWE-auth to the worker →
enterQueue(chess, tier1) ×2 on-chain (txs 0xfe38dbaa…/0xee6ae2cb…) →
worker pairs (WS queue:join → match:commit_required, roles creator/joiner,
opponent field verified) → createDuelFromQueue by player A (duelo 31, tx
0x7822cc82…) → chess:game_start ×2 → settle:report consensus: p1 'won'
WITH explicit replayHash (first-tap-locks; the ACTIVE game has no
resolver-persisted hash yet, so the proposer carries one — designed path),
p2 'lost' confirms → settle:consensus_proposed → settle:consensus_agreed →
**settle:submitted via='attested'** tx 0x5d59a28b818fca587b09841ef51545f5d9
eb5189d6b0b19d98f178b36f639e16 → **SkillDuelResolved on-chain** (block
58047031, status 1): winner=0xaBBE…cf52, replayHash
0x5509fa805d0c5f8a1a22165ba7c673be234b68213941e7864fe68ecdcf8edde8, prize
1800000 (1.8 USDC), fee 200000 (10%), gameType 3. The late chess-timeout
resolveSkillDuel correctly reverted DuelNotActive(31, 2) — ADR-0033 race
lost by design, no double-pay. Zero settle:submission_dropped for duel 31.
Balances after: A 177.25 / B 169.8 USDC.

L6 (2026-11-22, T5 defects found+fixed by the e2e — 2 prod bugs): (1)
submission.ts passed the operator's bare ADDRESS string as the viem
account → writeContract emitted wallet_sendTransaction (RPC signs) →
public RPC 400; the attested path had never succeeded live. Fixed:
account object (PrivateKeyAccount) wired in config/settlement.ts,
type narrowed in submission.ts, test pins the shape — PR #1747 merged
(98c4a2666), Railway redeployed. (2) matchmaking: with the dynamic rating
window (wave 1), two humans with an ELO gap (A-B 32 pts) could NEVER pair
in chess tier-1 — the bot (rating mid-gap, diff 16) intercepts at widen 16
(5s timer + ~2s retries) before the window reaches 32, and the bot
proposal TTL (45s) exceeds the tier-1 queue timeout (30s) so the
sweeper-requeue path never survives; the bot also pairs WITHOUT the
constitution-#8 consent flow (INV-Consent still a comment heading).
Director-approved immediate mitigation: MM_WIDEN_CAP=0 on Railway
(documented kill switch, pure FIFO) — pairing then works (duelo 31 paired
in 1.0s, widenPts=0 ratingDiff=0). Root-cause fix tracked in
odd/tasks/bot-fallback-liveness.md (bot as real plan C + consent #8).
Ratings post-31: A 1476, B 1524.

L7 (2026-11-22, T5-A companion evidence, chance path): chain-level
queue-entry e2e (contracts/scripts/e2e-chance-duel.ts) against the same
vault: enterQueue ×2 (txs 0xcb719a9d…/0x1a7995b5…), createDuelFromQueue
(duelo 27, tx 0x5b3f6673…, 3.7s), both queue entries consumed (0), VRF
resolved in 1 block (7.1s vs 60s SLA). The UI two-player flow remains
incomplete per the documented follow-up UX (odd/tasks/queue-entry-payments
L10: commit CTA only in lobby QueueSection; crossing route groups remounts
the WS provider and drops commit_required) — the e2e drives the WS + chain
directly, which is exactly the flow the UI must reproduce.
