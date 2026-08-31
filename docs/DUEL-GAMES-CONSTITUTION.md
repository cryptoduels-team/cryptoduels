# DUEL-GAMES-CONSTITUTION

Version: 1.0  ·  Status: ACTIVE  ·  Owner: web/duel + web/games/* (P4.3 grade-up)

> Currency: verified against codebase 2026-08-31. Drift noted: `@sentry/nextjs`
> is NOT installed in `apps/web` and `useDuelResultVerification` no longer
> performs Sentry side effects — `onSkip` is an available-but-unwired API
> (see comment at `apps/web/src/duels/hooks/useDuelResultVerification.ts`
> about grv-05 removal). All Sentry mentions in §§4, 7 and the decision log
> (13, 15, 21, 22, 24) are HISTORICAL records of the review rounds, not
> current behavior. The 17 invariants and 4 SUTs remain accurate.

> Executable specification for the duel-resolution + game-resolver layer of the
> frontend. Mirror of `CHESS-CONSTITUTION.md` and `WALLET-CONSTITUTION.md`.
> 8th REWRITE-mirror grade-up. Second consecutive frontend domain after P4.2.

---

## 1. Invariants

| ID | Name | SUT | Why |
|----|------|-----|-----|
| INV-1 | `INV-PrizePotEqualsTwiceEntry` | DuelPrizeCalculator | Pot is symmetric — both players ante equally. |
| INV-2 | `INV-PrizeFeeBoundedByPot` | DuelPrizeCalculator | `0 ≤ fee ≤ pot` — never overdraws. |
| INV-3 | `INV-PrizeAccountingComplete` | DuelPrizeCalculator | `prize + fee == pot` — no dust, no double-credit. |
| INV-4 | `INV-PrizeRangeGuards` | DuelPrizeCalculator | Negative entry / out-of-range bps throw `RangeError`. |
| INV-5 | `INV-ResolverDeterministic` | GameResolverDeterminism | Same input → same `GameResult` (mirror of contract). Per-resolver `it.each` (3 cases). |
| INV-6 | `INV-ResolverWinnerInPlayers` | GameResolverDeterminism | `winnerId/loserId ∈ players`, `winner ≠ loser`. Per-resolver `it.each` (3 cases). |
| INV-7 | `INV-ResolverWellFormedShape` | GameResolverDeterminism | `winnerDisplay/loserDisplay` non-empty strings. Per-resolver `it.each` (3 cases) + skill-mappers branch. |
| INV-8 | `INV-VerifierMismatchOnDifferentWinners` | DuelLogVerifier | WS hint disagrees with chain → `state: 'mismatch'`, payload is chain truth. |
| INV-9 | `INV-VerifierVerifiedOnSameWinnerCaseInsensitive` | DuelLogVerifier | Case-folded equality OR no hint → `state: 'verified'`. Hex-body case mutation (R1 L3). |
| INV-10 | `INV-VerifierIgnoresIncompleteLogs` | DuelLogVerifier | Partial decodes AND missing-args wrapper skip — never throw (R1 F4). |
| INV-11 | `INV-VerifierFiltersUnrelatedDuelIds` | DuelLogVerifier | Logs for other duelIds skip — no cross-duel leakage. |
| INV-12 | `INV-VerifierWalksPastBadEntries` | DuelLogVerifier | Mixed array `[stale, partial, valid]` resolves to valid + emits `onSkip` for partial-at-watched-id (R1 H2 + F3 fixes). |
| INV-13 | `INV-GameIconsFrozen` | GameRegistry | `GAME_ICONS` rejects mutation on registered AND novel keys (R1 F6 honest naming). |
| INV-14 | `INV-RegistryGameTypeIsPluginId` | GameRegistry | Registry key matches `plugin.id` — no contract↔frontend drift. |
| INV-15 | `INV-RegistryIconCoverage` | GameRegistry | Every registered gameType has an icon; unknown types fall back. |
| INV-16 | `INV-CoinFlipChoiceRouting` | GameResolverDeterminism | Coin-flip JS resolver agrees with index-based contract under any choice permutation (R3-02 cross-model). |
| INV-17 | `INV-ChessDrawShape` | GameResolverDeterminism | Chess `mapChessResult` draw branch emits `isTie:true` with empty winner/loser ids (R3-04 cross-model). |

Total: 4 SUTs / 17 INV-X / 18 written it() blocks (24 runtime cases counting `it.each` expansion). Updated post R1+R2+R3 enterprise-review hardening — added INV-VerifierWalksPastBadEntries, INV-CoinFlipChoiceRouting, INV-ChessDrawShape, per-resolver `it.each` × 3, terminal-ref-guard refactor of the hook to comply with Rules of React under StrictMode, plus 6 new example tests (markOptimistic-monotonic, replay-no-downgrade, breadcrumb-on-partial, partial-then-valid, optimistic-permits-verified, duelId-reset).

---

## 2. SUT — DuelPrizeCalculator

Source: `apps/web/src/duels/lib/prize-calculator.ts` (already pure since pre-P4.3).

Pure mirror of `CryptoDuelsVault.sol` prize math. Signature:

```ts
calculateDuelPrize(entryAmount: bigint, feeBps: bigint): { pot, fee, prize }
```

Formula (BigInt, multiply-before-divide per AGENTS.md §Security):

```
pot   = entryAmount * 2
fee   = (pot * feeBps) / 10_000
prize = pot - fee
```

Range guards: `entryAmount ≥ 0`, `0 ≤ feeBps ≤ 10_000`. Both throw `RangeError`.

INV-1..4 cover: pot identity, fee bound, accounting closure, range guards.

---

## 3. SUT — GameResolverDeterminism (cross-game property)

Tests the 3 VRF-mode resolvers as a single SUT under common cross-game
invariants:

- `apps/web/src/games/coin-flip/resolver.ts::interpretResult`
- `apps/web/src/games/dice/resolver.ts::interpretResult`
- `apps/web/src/games/higher-lower/resolver.ts::interpretResult`

All share the signature `(seed, players, choices?) => GameResult`. The skill-mode
mappers (chess `mapChessResult`, pong `mapPongResult`) are covered by the
shape-only branch of `INV-ResolverWellFormedShape` — they don't consume `seed`,
so the determinism check is trivially satisfied.

INV-5..7 cover: determinism, address-space soundness, shape well-formedness.

**Out of scope** (deferred to P4.4 or later):
- Symmetry: swapping `players[0]` and `players[1]` flips the winner deterministically. The current resolvers DO rely on positional semantics (e.g. coin-flip's "no choices" branch uses `players[0]=CARA`), so symmetry is intentionally NOT an invariant.
- Tiebreaker fairness: `INV-Tiebreaker` is on the contract side (`RESOLVER-CONSTITUTION.md`), not the JS mirror.

---

## 4. SUT — DuelLogVerifier (extracted)

Source: `apps/web/src/duels/lib/duel-log-verifier.ts` (NEW in P4.3).

Pure function extracted from `useDuelResultVerification.ts` to make the
WS-vs-chain cross-validation testable independently of React/Wagmi:

```ts
extractAndVerifyDuelLog(
  logs: ReadonlyArray<DuelResolvedLog>,
  duelId: bigint,
  wsWinner: `0x${string}` | undefined,
): { state, verifiedResult } | null
```

The hook's `onLogs` callback delegates to this function and only handles state
updates + Sentry side effects. Behavior preserved — verified by the existing
example tests in `useDuelResultVerification.test.ts`.

INV-8..11 cover: mismatch detection, case-insensitive equality, partial-decode
resilience, duelId filtering.

**Why extract**: property-based testing on a Wagmi/React hook is heavyweight
(act, renderHook, mock event scaffolding). The cross-validation logic itself
is pure and benefits from arbitrary log shapes — extraction unlocks that.

---

## 5. SUT — GameRegistry

Source: `apps/web/src/games/registry.ts` (existing).

Static configuration registry mapping `gameType: number` to:
- `getGame(gameType): GamePlugin | undefined` — runtime metadata + behavior
- `getGameIcon(gameType): Icon` — Phosphor icon, with default fallback

Both backing objects (`REGISTRY`, `GAME_ICONS`) are `Object.freeze`-d at module
load per AGENTS.md §Security ("Static configuration registries MUST use
`Object.freeze`").

INV-12..14 cover: freeze enforcement, key↔plugin.id parity, icon coverage.

---

## 6. Cross-cutting concerns

**BigInt math** — per AGENTS.md §Security, `Number()`/`parseFloat()`/`parseInt()`
are forbidden on USDC amounts. `prize-calculator.ts` is exclusively BigInt.
Property tests use `fc.bigInt({ min, max })` clamped to realistic ranges.

**Address case-folding** — Wagmi/viem may emit checksummed addresses (mixed
case) while WS payloads may be lowercase. All address comparisons in this
domain use `.toLowerCase()` before equality.

**Defense-in-depth** — `Object.freeze` on registries, `RangeError` on prize
guards, and skipping (not throwing) on partial logs all stack to make this
layer robust against (a) browser-DevTools tampering and (b) viem decode
glitches.

---

## 7. Test architecture

| File | INV-X | it() | Tool |
|------|-------|------|------|
| `apps/web/src/duels/lib/prize-calculator.property.test.ts` | 4 | 4 | fast-check 4.7 |
| `apps/web/src/games/game-resolver.property.test.ts` | 3 | 10 (3 INV × 3 resolvers via `it.each` + 1 skill-mappers branch) | fast-check 4.7 |
| `apps/web/src/duels/lib/duel-log-verifier.property.test.ts` | 5 | 5 | fast-check 4.7 |
| `apps/web/src/games/registry.property.test.ts` | 3 | 3 | fast-check 4.7 |
| **Total** | **15** | **22** | |

`numRuns` defaults to 25 per property. R1 hardening eliminated nested
`fc.assert` in DuelLogVerifier — single `fc.property` everywhere preserves
shrinking precision. `fc.assert` is split per-branch only when the SUT has
a true branching contract (e.g. INV-VerifierIgnoresIncompleteLogs covers
both partial-decode and missing-args branches).

Pure property tests + 3 new example tests in the hook (markOptimistic-monotonic,
replay-no-downgrade, breadcrumb-on-partial) added in R1 enterprise-review.

---

## 8. Mock conventions

None — the 4 SUTs are pure functions / frozen objects. No `vi.mock` factories.

The existing `useDuelResultVerification.test.ts` (example tests) keeps its
`vi.mock` declarations for `wagmi`, `@sentry/nextjs`, and `@/contracts/addresses`.
Those are unaffected by the extraction since the hook's surface is unchanged.

---

## 9. Traceability matrix

| INV-X | SUT | File | it() | Source |
|-------|-----|------|------|--------|
| INV-PrizePotEqualsTwiceEntry | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizePotEqualsTwiceEntry | `prize-calculator.ts` (pot formula) |
| INV-PrizeFeeBoundedByPot | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeFeeBoundedByPot | `prize-calculator.ts` (fee formula) |
| INV-PrizeAccountingComplete | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeAccountingComplete | `prize-calculator.ts` (prize = pot - fee) |
| INV-PrizeRangeGuards | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeRangeGuards | `prize-calculator.ts` (RangeError throws) |
| INV-ResolverDeterministic | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverDeterministic (`it.each` × 3) | 3× `interpretResult` files |
| INV-ResolverWinnerInPlayers | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWinnerInPlayers (`it.each` × 3) | 3× `interpretResult` files |
| INV-ResolverWellFormedShape (vrf) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (`it.each` × 3) | 3× `interpretResult` files |
| INV-ResolverWellFormedShape (skill) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (skill) | `chess/resolver.ts`, `pong/resolver.ts` |
| INV-VerifierMismatchOnDifferentWinners | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierMismatchOnDifferentWinners | `duel-log-verifier.ts` (mismatch branch) |
| INV-VerifierVerifiedOnSameWinnerCaseInsensitive | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierVerifiedOnSameWinnerCaseInsensitive | `duel-log-verifier.ts` (verified branch) |
| INV-VerifierIgnoresIncompleteLogs | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierIgnoresIncompleteLogs | `duel-log-verifier.ts` (`!log.args` + partial-decode guards) |
| INV-VerifierFiltersUnrelatedDuelIds | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierFiltersUnrelatedDuelIds | `duel-log-verifier.ts` (duelId filter) |
| INV-VerifierWalksPastBadEntries | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierWalksPastBadEntries | `duel-log-verifier.ts` (loop `continue` semantics + onSkip emission) |
| INV-GameIconsFrozen | GameRegistry | `registry.property.test.ts` | INV-GameIconsFrozen | `registry.ts` (`Object.freeze(GAME_ICONS)`) |
| INV-RegistryGameTypeIsPluginId | GameRegistry | `registry.property.test.ts` | INV-RegistryGameTypeIsPluginId | `registry.ts` + `*/config.ts` |
| INV-RegistryIconCoverage | GameRegistry | `registry.property.test.ts` | INV-RegistryIconCoverage | `registry.ts` (`getGameIcon` fallback) |
| INV-CoinFlipChoiceRouting | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-CoinFlipChoiceRouting | `coin-flip/resolver.ts` (choice→winner mapping vs `_resolveCoinFlip(seed)` index-based contract) |
| INV-ChessDrawShape | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ChessDrawShape | `chess/resolver.ts:33-50` (winner === null branch) |

---

## 10. Decision log

1. **4 SUTs over 1 monolith** — splitting by domain (Prize / Resolver / Verifier / Registry) keeps each property under 200 LoC and aligns with the matchmaking-grade pattern.

2. **DuelLogVerifier extraction** — moving the WS-vs-chain comparison out of the hook unlocks property tests on arbitrary log shapes (incl. partial decodes) without React/Wagmi scaffolding. The hook keeps its existing example tests; behavior preserved.

3. **3 VRF resolvers as one cross-game SUT** — they share the same signature and contract; combining them in `fc.constantFrom(...VRF_RESOLVERS)` lets one property test cover all three with 25 numRuns each, instead of duplicating the property body per resolver.

4. **Skill mappers in shape-only branch** — chess and pong don't consume a VRF seed; including them in the cross-game property would force conditional branches. Splitting the it() block (one for VRF resolvers, one for skill mappers) keeps each concern legible.

5. **No symmetry invariant** — coin-flip's "no choices" branch hardcodes `players[0]=CARA`. Adding a symmetry invariant would either fail or force conditional logic by resolver name; out of scope for P4.3.

6. **Range guards as RangeError, not return-null** — the calculator is a frontend mirror of contract math; throwing on negative entry / out-of-range bps stops garbage from cascading into UI. WS payload validation is upstream's responsibility.

7. **Object.freeze probe via mutation throw** — `Object.isFrozen()` returns true on the wrapper, but the property test also probes that mutation throws under strict mode (ES module scope). Defense-in-depth against a regression that swaps freeze for plain object literal.

8. **Address case-folding in verifier** — Wagmi/viem may emit checksummed addresses; WS payloads may be lowercase. Case-folding before equality is the canonical comparison. Property tests force the wsWinner case to differ from the chain winner to lock this in.

9. **Skip-not-throw on partial decodes** — the hook's `onLogs` callback runs inside Wagmi's event subscription; throwing would let viem's silent catch absorb the failure and the UI would stay stuck. Returning `null` from the verifier propagates "no decision" cleanly.

10. **Registry icon fallback documented** — `getGameIcon(unknownGt)` falls back to `CoinVertical`. The property test pins this explicitly so a regression that returns `undefined` triggers a TypeScript-level violation at consumer sites.

11. **No mutation testing in P4.3** — Stryker integration deferred. The 4 pure SUTs are simple enough that property tests + branch coverage (incl. range guards) approach the mutation kill ceiling.

12. **PongPhysics out of scope** — the physics simulator is a real-time game component, not a pure resolver. Its determinism is testable but heavy (frame-by-frame state). Defer to a future grade-up if needed.

13. **R1 enterprise-review TYPE-CC fix** — the original hook held two `useState` slots (`state` + `verifiedResult: VerifiedResult | null`), allowing impossible combinations like `state: 'verified' & verifiedResult: null` or `state: 'pending' & verifiedResult: stale`. Refactored to a single `VerificationState` discriminated union (`{ kind: 'pending' | 'optimistic' | 'verified' | 'mismatch'; verifiedResult? }`) — impossible states are now unrepresentable. Hook is not consumed in production yet (only by its example test), so the API change is non-breaking.

14. **R1 monotonic transitions (F1, F2)** — `markOptimistic` and `onLogs` both use functional `setState((prev) => ...)` so terminal states (`verified`, `mismatch`) are absorbing. Prevents two real failure modes: (a) parent re-render with stale `markOptimistic` regressing chain-truth state, (b) websocket reconnect replaying a benign matching log over a `mismatch` Sentry-fatal state. Two new example tests pin these in.

15. **R1 partial-decode observability (F3)** — the verifier now accepts an optional `onSkip` callback that surfaces structured `SkipEvent`s for `missing-args` and `partial-decode` AT the watched duelId. The hook forwards these to Sentry as warning-level breadcrumbs. Logs for other duelIds are silently filtered (not anomalies). One new example test pins the breadcrumb path.

16. **R1 missing-args guard (F4)** — `DuelResolvedLog.args` is now optional (`args?:`). Verifier guards `if (!log.args) continue` before reading `args.duelId`. Defends against viem versions where full decode failure produces a log without args wrapper. Property test exercises this branch.

17. **R1 walk-past-bad-entries (H2)** — added INV-VerifierWalksPastBadEntries: feeds mixed arrays `[stale, partial, valid]` and asserts the verifier resolves from the valid entry while emitting an `onSkip` for the partial-at-watched-id. Closes the gap that a regression `continue → return null` would slip through the 4 single-log properties.

18. **R1 nested-`fc.assert` removal (H1)** — flattened all properties in `duel-log-verifier.property.test.ts` to single `fc.property` calls. The previous nested pattern lost shrinking precision for the inner property; on a real failure the bisected reproducer would be useless. INV-VerifierIgnoresIncompleteLogs is the only place that retains 2 outer `fc.assert` calls — they cover two structurally distinct branches (partial-decode vs missing-args) and each keeps its own shrinker.

19. **R1 per-resolver `it.each` (M3)** — game-resolver INV-X switched from `fc.constantFrom(...VRF_RESOLVERS)` to `it.each(VRF_RESOLVERS)`. Failure isolation: a regression in `dice` fails only its case, not all three. Test count grew from 4 to 10 it() (3 INV × 3 resolvers + 1 skill-mappers branch).

20. **R1 hex-body case mutation (L3)** — case-mutation in INV-VerifierVerifiedOnSameWinnerCaseInsensitive now uses `\`0x${chainWinner.slice(2).toUpperCase()}\`` (preserves `0x` prefix), matching real Wagmi/viem checksum output. Previous `chainWinner.toUpperCase()` produced `"0X..."` (uppercase prefix) which no real path emits.

21. **R2 Rules-of-React refactor (FN-R2-01 CRITICAL)** — the R1 fix used functional `setState((prev) => ...)` with Sentry side effects INSIDE the updater. Under React 19 + Next.js 16 StrictMode (default), each non-terminal `onLogs` invocation would fire `Sentry.captureMessage(level: 'fatal')` TWICE per real mismatch — doubling the most security-critical telemetry. Refactored to: (a) `useRef` terminal-state guard outside React render, (b) decode + Sentry side effects OUTSIDE setState, (c) setState called non-functionally with the new state value. Functional update is retained ONLY in `markOptimistic` because it has no side effects.

22. **R2 unrelated-duel observability (FN-R2-07)** — verifier now emits `SkipEvent` with `reason: 'unrelated-duel'` and the LOG'S `duelId` (not the watched id) for cross-duel logs. Previously these were silently filtered, leaving the hook's `skip.duelId !== duelId` guard unreachable. Now the guard is meaningful: callers can choose to surface cross-duel leakage attempts to Sentry as a stronger signal than the silent `continue`. INV-VerifierWalksPastBadEntries now asserts BOTH skip events (unrelated-duel + partial-decode) emit correctly.

23. **R2 numRuns 25→50 on H1-flattened properties (FN-R2-05)** — pre-R1 nested `fc.assert(... { numRuns: 10 }, fc.assert(... { numRuns: 5 }))` ran 50 effective combinations. R1 H1 flattening preserved shrinking but silently halved coverage to 25. R2 bumps the 3 affected properties to `numRuns: 50` to keep the original coverage budget.

24. **R2 test discriminator scenarios (FN-R2-02 + FN-R2-06)** — added `partial-then-valid` and `optimistic-permits-verified` example tests. The original `replay-no-downgrade` test could pass under a regression like "early-return on any non-pending state". The new tests probe forward progress (pending → optimistic → verified) and partial-decode-does-not-freeze independently. Breadcrumb test now asserts `toHaveBeenCalledTimes(1)` to catch StrictMode double-fire regressions.

25. **R3 cross-model adversarial (Sonnet) — duelId reset (R3-01 HIGH)** — `terminalRef` was never reset when `duelId` changed. Sequential duels in one session would have the second+ duel's chain events silently blocked → UI freezes in stale terminal state. Fund-safety adjacent. Added `useEffect(() => { terminalRef.current = false; setState(PENDING); }, [duelId])` reset + dedicated example test. Cross-model finding the previous Opus rounds missed.

26. **R3 cross-model adversarial (Sonnet) — coin-flip parity (R3-02 HIGH)** — original game-resolver properties always assigned `{players[0]: CARA, players[1]: CRUZ}`. The contract `_resolveCoinFlip(seed)` is INDEX-based (returns players[0] when seed%2==0); the JS resolver is CHOICE-based. The fixed assignment masked any parity divergence under choice permutation. Added `INV-CoinFlipChoiceRouting` that probes both permutations and asserts the JS winner matches the side-equals-seed%2 contract.

27. **R3 cross-model adversarial (Sonnet) — feeBps cap drift (R3-03 MEDIUM)** — `prize-calculator.ts` accepted `feeBps ≤ 10_000` (100%); contract hard cap is `MAX_FEE_BPS = 1_000` (10%, `CryptoDuelsVault.sol#39`). Property arbitraries were exercising values the contract physically cannot emit — vacuous parity testing. Tightened JS guard to `≤ MAX_FEE_BPS = 1_000n`, exported the constant, mirrored in arbitraries. Existing example test bumped boundary cases.

28. **R3 cross-model adversarial (Sonnet) — chess draw branch (R3-04 MEDIUM)** — `mapChessResult(winner=null, ..., 'draw'|'stalemate')` branch was uncovered by both the existing example tests AND the new property tests (decisive-only). Added `INV-ChessDrawShape` to pin the draw contract: `winnerId/loserId === ''`, `isTie === true`, display strings non-empty.

29. **R3 simplifier — `makeChoices` helper** — extracted from 3 ternary blocks in `game-resolver.property.test.ts` (LOW finding from code-simplifier). Centralizes the `Record<\`0x${string}\`, string>` cast in one place. Verified non-regression — 10/10 it.each cases pass.

---

## 11. Glossary

- **VRF resolver** — Pure function `(seed, players, choices?) => GameResult` for games whose outcome is determined by the on-chain randomness (coin-flip, dice, higher-lower).
- **Skill mapper** — Pure function that formats a backend-determined outcome into a `GameResult` (chess, pong). No `seed` consumed.
- **Optimistic UX** — UI shows WS-derived state before chain confirmation; `useDuelResultVerification` cross-validates and downgrades to mismatch if disagreement.
- **Partial decode** — viem returns a log with some `args` fields `undefined` when ABI/event signature mismatches partially. The verifier MUST skip rather than throw.
- **Case-folding** — Lowercasing both sides before equality. Canonical for EVM addresses.
- **REWRITE-mirror** — Pattern: constitution doc + N property tests over collaborative SUTs, mirroring an existing constitution. P4.3 mirrors P4.2 / P4.1 / P3.4.
