# Daily Review Run 55 (#1722) + Memory hygiene W47 (#1710)

Director order 2026-11-19: proceed with both automated review issues. Same discipline
as skills-verify-remediation: small parts, double verification, no false positives,
2026 standards. Re-verified against main @ 3cd9d3994 (2026-11-19): 13 OPEN / 3 FIXED
(T4, T10, M17 — fixed by recent merges) / 1 STALE (M18).

## Specs

S1 (T1, CRITICAL, dragged from Run 53): `apps/worker/src/vrf/prover.ts:280` —
`for (let nonce = 1n; ; nonce++) {` unbounded nonce loop. Bound it and throw on
exhaustion.
S2 (T2, HIGH): `contracts/contracts/VRFCoordinator.sol:75-78,137-141` —
`requestRandomSeed` does not validate `refundAddress != address(0)`; the refund at
:139-140 pays a dead address. NOTE: coordinator is LIVE in Saigon — the contract fix
needs a deploy-sequencing decision (director); caller-side validation ships first.
S3 (T3, HIGH): `apps/worker/src/vrf/oracle-service.ts:289-292` — `vrf_handler_exception`
log lacks `reqHash` (declared at :281 inside try).
S4 (T5, HIGH): `apps/web/src/queue/useCreateDuelFromQueue.ts:151-157` +
`use-queue-write.ts:84-91` — tx confirmed but DuelCreated decode fails → SET_FAILED
"Inténtalo de nuevo" although the duel exists on-chain and retry reverts;
receipt-wait failure after send reported as `failed` and discards txHash. Separate
"tx sent, verify on-chain" from "reverted".
S5 (T6, HIGH): `create-duel-saga.ts:227-233` — CompensationEscalation emit inside
try/catch that only logs; bus failure loses the escalation on a funds path.
S6 (T7, HIGH): `create-duel-saga.ts:106` — `onChainDuelCheck` optional and unwired in
production (`bot-saga-deps.ts:22-24` cast passes undefined; only tests inject it).
Wire it or remove it — cannot be optional best-effort.
S7 (T8, HIGH): `contracts/scripts/e2e/keeper-saigon.ts:82,256-262` — hardcodes
`JOIN_VALUE = 1_000_000_000_000_000_000n` as msg.value instead of reading
`vrfFeeFallback` and funding players like `duel-saigon.ts`.
S8 (T9, HIGH): `packages/shared/src/constants/vault-abi.mutability.test.ts:70` —
`if (deployed === undefined) continue;` passes with missing/stale artifact;
artifact-side assertion for `createDuelFromQueue` missing.
S9 (T11, MEDIUM): `apps/worker/src/matchmaking/pending-match.ts:52` — `redis.hgetall`
without `withAbortTimeout` on critical path.
S10 (T12, MEDIUM): `apps/worker/src/config/vrf-oracle.ts:95` — `oracleKey.trim() as
'0x${string}'` cast without format validation (coordinator address gets a regex, key
does not).
S11 (M8): `QueueSection.tsx:102-106` paints lobby-selection `gameLabel`/`tierId` in
the commit branch while `create()` at :138-142 uses `commitRequired.gameType`/`.tier`.
S12 (M9): `useQueueEntry.ts:103-127` watches only `VAULT_QUEUE_ENTERED_EVENT_FRAGMENT`;
doc claims QueueLeft too — a leave from another tab leaves the card stale.
S13 (M10): `QueueCountdown.tsx:13-17,36-47` — useState initializer ignores later
`expiresAt` changes; interval recreated every tick with accumulated drift.
S14 (M11): `QueueIdleCard.tsx:41,77` — USDC amount from `MOCK_TIERS`, not on-chain
tiers, in a card that blocks funds.
S15 (M12): `QueueSection.tsx:181` + `QueueIdleCard.tsx:82,85` — hardcoded
`gameType === 3 || gameType === 4` duplicating `isSkillGame` (skill-classification.ts
is the documented single source).
S16 (M13): `use-queue-write.ts:84` — `buildArgs() as never`; `useEnterQueue.ts:18-19`
`argsRef.current ?? []` can send `[]` if `execute()` runs before `enter()`.
S17 (M14): `bot-queue-handler.ts:27-31` — `duelState?`/`deliveryManager?`/
`vaultAddress?` document an `onReceiptSuccess` fast-path that exists nowhere.
S18 (M15): dead `Intent*` declarations in three layers — `CryptoDuelsVaultIntents.sol:9,30`
(stale @notice, `DuelIntentConsumed`), `Declarations.sol:48-50,76-80`,
`abi/vault-abi.signatures.json` Intent*/DuelIntent* entries.
S19 (M16): `CryptoDuelsVaultQueue.sol:284` — `_queueEntryOf` internal duplicate, zero
callers.
S20 (L20): `game-reducer.ts:196` — `commitRequired.expiresAt` derived client-side
from `expiresInMs` + `Date.now()` (clock skew).
S21 (L21): `create-duel-saga.ts:238-244` — error WideEvent lacks `step` indicator.
S22 (L22): `disable-operator-duel-creation.ts:37` — dead ABI entry
`operatorDuelCreationDisabled`.
S23 (L23): `disable-operator-duel-creation.ts:76-84` — irreversible gate checks
`isReadyFor(0x…01, 1, 0)` placeholder, not a real queue DuelCreated.
S24 (M19): `code-review/references/rules.yaml:9` —
`expect: "AGENTS.md\|AGENTS.md\|convention"` duplicate token.
S25 (M24): `rns-integration` + `vulnerability-scanner` rules.yaml use `# Format: v1`
while the convention is `# Formato: v1`.
S26 (#1710 R6): stale memory queue saturated — bulk `mark_reviewed` for historical
review/ship records; raise automation limit to 60.
S27 (#1710 R3): `ENGRAM_AGENT_CLI` unset in the memory-review automation env —
semantic conflicts scan skipped 4 consecutive weeks.
S28 (#1710 R1, director decision): topic_key convention for review phases
(`review/<change>/r1` vs stable `review/<change>`).

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| A1 worker VRF hardening (T1+T3+T12) | S1,S3,S10 | worker inline/writer | bd1b2b6eb |
| A2 worker matchmaking+saga (T11+T6+T7+M14+L21) | S9,S5,S6,S17,S21 | worker writer | 8a3930180 |
| A3 web queue write honesty (T5+M13) | S4,S16 | web writer | dbd960016 |
| A4 web queue display (M8+M9+M10+M11+M12) | S11-S15 | web writer | 70d0c2197 |
| A5 contracts cleanup (M15+M16+L22+L23+T8+T9) | S18,S19,S22,S23,S7,S8 | contracts writer + inline worker ABI | 50081ef22 |
| A6 VRFCoordinator refundAddress (T2) | S2 | contracts inline (deploy deferred to director) | 116820e13 |
| A7 tooling rules (M19+M24) | S24,S25 | inline | 67b0160d4 |
| A8 memory hygiene (R3+R6) | S26,S27 | inline sweep + automation fix | 82dab6e0d |
| A10 L20 wire expiresAt (director-approved in-branch) | S20 | web+worker writer | 6d8d25807 |
| A11 S28 topic_key convention (director option a) | S28 | inline doc | fe08ed20a |
| A9 director decisions | S28 + L20 wire change scope | ask | |

Excluded (already fixed / stale, evidence in triage): T4 (match:found carries
on-chain duelId, game-reducer sets activeDuelId), T10 (skills say 2.57.16), M17
(releaseExpiredEntry permissionless), M18 (verified-date line removed).

## Log

L1 (2026-11-19, director): "Run the enforce-skills (v5.1.0) skill loader for the
task: procede con: [Daily Review] 2026-11-17 (Run 55) automated review
cryptoduels-team/cryptoduels#1722" (+ #1710 memory-review weekly hygiene W47 in
context).
L2 (2026-11-19): triage vs main 3cd9d3994 — 13 OPEN / 3 FIXED / 1 STALE; T4/T5
interact: on-chain match:found navigates the player even when the hook shows the
misleading "Inténtalo de nuevo".
L3 (2026-11-19): slice strategy — same as skills-verify-remediation (#1731): one
branch/PR for the whole Run 55 cycle, slice boundaries recorded here. Boundary 1
after A2: 347 authored lines / 2 commits (53 left of the ~400 guide).
L4 (2026-11-19): token-gate lesson — JS `.length` counts UTF-16 units, not bytes;
the gate counts BYTES/4 (statSync). Count bytes when pre-checking files. The
A2 commit needed a dedup of the T6/D4.2c bus setup (makeThrowingBus) to bring
create-duel-saga.test.ts from 5,055 to 4,972 tokens.
L5 (2026-11-19): slice boundaries — A3 dbd960016 (919/4), A4 70d0c2197 (1,506/5),
A5 50081ef22 (1,809/6), A6 116820e13 (1,838/7), A7 67b0160d4 (1,846/8),
A8 82dab6e0d (1,859/9 total). One PR for the whole Run 55 cycle (same strategy
as #1731).
L6 (2026-11-19): the A5 worker misreported the native-and-escrow type error as
pre-existing — it was caused by the event removal (event existed at origin/main).
Fixed inline with A6. Lesson: a worker's "verified pre-existing" claim needs the
orchestrator's own baseline check when a gate goes red.
L7 (2026-11-19): A6 deployment note — the VRFCoordinator fix ships with the NEXT
coordinator deploy (no emergency redeploy; live path passes msg.sender, exploit
path empty). Deploy sequencing is a director decision recorded here.
L8 (2026-11-19): A8 memory sweep — 55 historical PR records marked reviewed;
kept for real review: #800, #893 (content drift per W47 report) and #1014/#1030/
#1031 (living decisions). Semantic scan unblocked (ENGRAM_AGENT_CLI=claude +
piped confirmation); probe run showed 3 semantic-judging API errors (non-blocking
fallback documented in the automation).
