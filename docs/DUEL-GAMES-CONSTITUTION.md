# DUEL-GAMES-CONSTITUTION

Version: 1.0  ·  Status: ACTIVE  ·  Owner: web/duel + web/games/* (P4.3 grade-up)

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
| INV-5 | `INV-ResolverDeterministic` | GameResolverDeterminism | Same input → same `GameResult` (mirror of contract). |
| INV-6 | `INV-ResolverWinnerInPlayers` | GameResolverDeterminism | `winnerId/loserId ∈ players`, `winner ≠ loser`. |
| INV-7 | `INV-ResolverWellFormedShape` | GameResolverDeterminism | `winnerDisplay/loserDisplay` non-empty strings. |
| INV-8 | `INV-VerifierMismatchOnDifferentWinners` | DuelLogVerifier | WS hint disagrees with chain → `state: 'mismatch'`, payload is chain truth. |
| INV-9 | `INV-VerifierVerifiedOnSameWinnerCaseInsensitive` | DuelLogVerifier | Case-folded equality OR no hint → `state: 'verified'`. |
| INV-10 | `INV-VerifierIgnoresIncompleteLogs` | DuelLogVerifier | Partial decodes (missing winner/prize/seed/gameType) skip — never throw. |
| INV-11 | `INV-VerifierFiltersUnrelatedDuelIds` | DuelLogVerifier | Logs for other duelIds skip — no cross-duel leakage. |
| INV-12 | `INV-RegistryFrozen` | GameRegistry | `GAME_ICONS` is `Object.freeze`-d; mutation throws in strict mode. |
| INV-13 | `INV-RegistryGameTypeIsPluginId` | GameRegistry | Registry key matches `plugin.id` — no contract↔frontend drift. |
| INV-14 | `INV-RegistryIconCoverage` | GameRegistry | Every registered gameType has an icon; unknown types fall back. |

Total: 4 SUTs / 14 INV-X / 14 it() blocks.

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
| `apps/web/src/games/game-resolver.property.test.ts` | 3 | 4 | fast-check 4.7 |
| `apps/web/src/duels/lib/duel-log-verifier.property.test.ts` | 4 | 4 | fast-check 4.7 |
| `apps/web/src/games/registry.property.test.ts` | 3 | 3 | fast-check 4.7 |
| **Total** | **14** | **15** | |

`numRuns` defaults to 25 per property; nested `fc.assert` (DuelLogVerifier
INV-8/9/11) uses 10×5 to keep run-time linear.

Pure property tests; existing example tests untouched.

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
| INV-PrizePotEqualsTwiceEntry | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizePotEqualsTwiceEntry | `prize-calculator.ts:14` |
| INV-PrizeFeeBoundedByPot | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeFeeBoundedByPot | `prize-calculator.ts:15` |
| INV-PrizeAccountingComplete | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeAccountingComplete | `prize-calculator.ts:16` |
| INV-PrizeRangeGuards | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeRangeGuards | `prize-calculator.ts:13-14` |
| INV-ResolverDeterministic | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverDeterministic | 3× `interpretResult` files |
| INV-ResolverWinnerInPlayers | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWinnerInPlayers | 3× `interpretResult` files |
| INV-ResolverWellFormedShape (vrf) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (vrf) | 3× `interpretResult` files |
| INV-ResolverWellFormedShape (skill) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (skill) | `chess/resolver.ts`, `pong/resolver.ts` |
| INV-VerifierMismatchOnDifferentWinners | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierMismatchOnDifferentWinners | `duel-log-verifier.ts:60-66` |
| INV-VerifierVerifiedOnSameWinnerCaseInsensitive | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierVerifiedOnSameWinnerCaseInsensitive | `duel-log-verifier.ts:60-66` |
| INV-VerifierIgnoresIncompleteLogs | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierIgnoresIncompleteLogs | `duel-log-verifier.ts:55-58` |
| INV-VerifierFiltersUnrelatedDuelIds | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierFiltersUnrelatedDuelIds | `duel-log-verifier.ts:54` |
| INV-RegistryFrozen | GameRegistry | `registry.property.test.ts` | INV-RegistryFrozen | `registry.ts:22-28`, `:34-40` |
| INV-RegistryGameTypeIsPluginId | GameRegistry | `registry.property.test.ts` | INV-RegistryGameTypeIsPluginId | `registry.ts:22-28`, `*/config.ts` |
| INV-RegistryIconCoverage | GameRegistry | `registry.property.test.ts` | INV-RegistryIconCoverage | `registry.ts:34-44` |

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

---

## 11. Glossary

- **VRF resolver** — Pure function `(seed, players, choices?) => GameResult` for games whose outcome is determined by the on-chain randomness (coin-flip, dice, higher-lower).
- **Skill mapper** — Pure function that formats a backend-determined outcome into a `GameResult` (chess, pong). No `seed` consumed.
- **Optimistic UX** — UI shows WS-derived state before chain confirmation; `useDuelResultVerification` cross-validates and downgrades to mismatch if disagreement.
- **Partial decode** — viem returns a log with some `args` fields `undefined` when ABI/event signature mismatches partially. The verifier MUST skip rather than throw.
- **Case-folding** — Lowercasing both sides before equality. Canonical for EVM addresses.
- **REWRITE-mirror** — Pattern: constitution doc + N property tests over collaborative SUTs, mirroring an existing constitution. P4.3 mirrors P4.2 / P4.1 / P3.4.
