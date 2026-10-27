# Slither Triage Record

> **Clase: X (registro)**
>
> **Status of this record (2026-09-29).** The run below predates PR #1324
> ("feat: no ties, and the player never chooses", merged 2026-09-27), which
> removed both files these findings pointed at: `contracts/CommitRevealResolver.sol`
> and `contracts/vendor/VRFConsumer.sol`. Against current `main` all five findings
> are moot, and so are the `prevrandao` tie-break, the missing tie test and the
> open RPS question: the no-ties rule is implemented (disjoint assignment via
> `GameResolver.getAssignment`, chess draws decided by VRF inside `resolveSkillDraw`,
> RPS retired). The record below is kept verbatim as the point-in-time triage of
> the 2026-09-25 run; the next Slither run gets its own triage.

## Why this document exists

The first real Slither run in this repository's history happened on **2026-09-25**.
Before that date `.github/workflows/slither.yml` was rejected whole by GitHub for an
invalid step key, so the security gate had never executed and no finding had ever
been triaged. See `odd/tasks/slither-workflow-never-ran.md` for that repair.

A gate that starts reporting must also start triaging, hence this record. It is
written for the next auditor, not for the CI run.

## Run under triage

| Field | Value |
| --- | --- |
| Date | 2026-09-25 |
| Tool | Slither 0.11.6 (venv on Python 3.12 inside WSL) |
| Command | `scripts/security-slither-wsl.sh` via `.github/workflows/slither.yml` |
| Scope | 42 contracts, 100 detectors, `--exclude-dependencies` |
| Compiler | solc 0.8.28 via Foundry (crytic-compile auto-detected Foundry over Hardhat) |
| Result | 5 findings: 0 High, 2 Medium, 0 Low, 3 Informational |
| Verdict | pass (the gate blocks on HIGH only) |
| Artifact | `slither-results.json`, 93 842 bytes, uploaded by the workflow |

## Triage table

| # | Check | Impact | Location | Verdict |
| --- | --- | --- | --- | --- |
| 1 | `incorrect-equality` | Medium | `contracts/CommitRevealResolver.sol:325` | **False positive**, justified below |
| 2 | `incorrect-equality` | Medium | `contracts/CommitRevealResolver.sol:319` | **False positive**, justified below |
| 3 | `dead-code` | Informational | `contracts/vendor/VRFConsumer.sol:44-63` | Real but harmless; decision pending |
| 4 | `low-level-calls` | Informational | `contracts/vendor/VRFConsumer.sol:53-59` | Real, in the same dead function |
| 5 | `unused-state` | Informational | `contracts/CommitRevealResolver.sol:101` (`_entryAmount`) | Real; **must not be removed naively** |

## Findings 1 and 2: `incorrect-equality` is a false positive here

Slither's detector description is:

> Use of strict equalities that can be easily manipulated by an attacker.

and its exploit example is a crowdsale checking `this.balance == 100 ether`, where
anyone can send a token and make the condition permanently false. The premise of the
detector is that **one side of the comparison is a quantity an attacker can move**.

In `_resolve` that premise does not hold:

```solidity
uint8 c1 = _commitments[duelId][p1].choice;   // 0 = Rock, 1 = Paper, 2 = Scissors
uint8 c2 = _commitments[duelId][p2].choice;

if (c1 == c2) {                                // line 319
    ...
} else {
    winner = ((c2 + 1) % 3 == c1) ? p1 : p2;   // line 325
}
```

1. **Neither side is attacker-manipulable.** Both are choices already revealed and
   verified against `keccak256(msg.sender, duelId, choice, salt)` in `revealChoice`.
   Once a commitment is posted, the player's own choice is fixed; no third party can
   influence either value, and a player cannot change their own.
2. **These are enumerations, not balances or amounts.** Slither's detector is written
   for quantities with a continuous range (balances, timestamps); comparing a
   three-value enumeration with `==` is the idiomatic and clearest expression of the
   rule, not a hazard.
3. **The rule itself is correct and cross-verified.** With `0 = Rock, 1 = Paper,
   2 = Scissors`, `c1 == (c2 + 1) % 3` is exactly "c1 beats c2":
   `(2+1)%3 = 0` (Rock beats Scissors), `(0+1)%3 = 1` (Paper beats Rock),
   `(1+1)%3 = 2` (Scissors beats Paper). The same formula is implemented in the
   frontend at `apps/web/src/games/commit-reveal/determine-winner.ts` and covered
   there by tests including a parity property
   (`apps/web/src/games/commit-reveal/determine-winner.test.ts`). (Both frontend files
   were removed with PR #1324; parity is now covered by
   `contracts/test/game-parity.test.ts` and `packages/shared/src/types/game-plugin.test.ts`.)

**Decision.** Recorded as a false positive. No `// slither-disable-next-line` was
added: `.pi/skills/slither-analysis/SKILL.md` prescribes the inline suppression for a
*genuine HIGH* false positive, and for MEDIUM the workflow is to document it with a
reason. Adding a suppression here would hide a line that a future reader should still
see while the real issue below is open.

## The real issue the detector pointed near: the tie-break randomness

Reading the same function for the triage surfaced a genuine problem, in a
fund-adjacent path:

```solidity
uint256 tiebreaker = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId)));
winner = tiebreaker % 2 == 0 ? p1 : p2;
```

`block.prevrandao` (EIP-4399) is **not a secure randomness source and is biasable by
whoever produces the block**. EIP-4399 states it explicitly, and the exposure is worse
on an L2: CryptoDuels runs on Ronin as an OP Stack chain, so the sequencer controls
block production and can influence the value within its ordering latitude. The
decision being biased is a **single bit** (`% 2`), and what it decides is the payout of
the entire pot when both players tie.

The existing comment justifies the *choice of `prevrandao` over `blockhash`*
(`blockhash()` is unreliable post-L2 over a 256-block window) but does not address
biasability, which is the property that matters for a paid outcome.

**Severity: Medium, latent.** It requires a block producer willing to act, and the gain
is the pot, which is capped by tier limits, but the class of adversary is real and not
hypothetical on an L2 with a single sequencer. It is recorded as latent rather than
open because `CommitRevealResolver` is **not in the live game catalogue**
(`COIN_FLIP`, `DICE`, `HIGHER_LOWER`, `CHESS`): the exposure only materialises if RPS
is activated with this source of randomness.

**Additional gap found during this triage: the tie path has no test.**
`contracts/test/commit-reveal-resolver.test.ts` covers the happy paths, wrong
salt/choice, double commit, sender and duelId binding, reveal timing and both timeout
paths, but no case exercises `c1 == c2`. A branch that decides a payout with no test is
where regressions hide.

**The governing rule, and what it means here.** CryptoDuels does not accept ties: once
a duel starts the money is played, there is always a winner and a loser, two players
can never be assigned the same value, and refunds or replays are not options. The
randomness that decides an outcome must be the VRF. That rule, with the per-game state
as measured in the code and the implementation plan, lives in
`odd/tasks/no-ties-game-resolution.md`. It supersedes the options this section
originally listed, two of which are prohibited (refund the stake, replay the duel).

Follow-up work unit: `odd/tasks/no-ties-game-resolution.md`.

## Findings 3 and 4: dead code and a low-level call in a vendored file

`VRFConsumer._requestRandomness` (`contracts/vendor/VRFConsumer.sol:44-63`) is reported
as never used, and the low-level call inside it is what triggers `low-level-calls`. The
two findings are the same object seen twice: a vendored function that nothing calls.

Triage: the function is not in the live call path, so neither finding carries
exploitability today. The open question is whether the vendored consumer should keep
an unreachable request path at all. If it is kept as reference, it should say so; if it
is unused, dead code that makes raw low-level calls is surface with no benefit.
Decision deferred to a follow-up; no action taken under this record.

## Finding 5: `unused-state` on `_entryAmount` is not a free cleanup

`CommitRevealResolver._entryAmount` (line 101) is never read. In an ordinary contract a
dead state variable is removed. **Not here.** `CommitRevealResolver` is a UUPS
upgradeable contract, so its storage layout is consensus-critical: deleting a variable
shifts every slot declared after it and silently corrupts the state of an already
deployed proxy.

Triage: keep the slot. If the variable is genuinely dead, the correct actions are
either to document it as reserved (with the layout note) or to deprecate it explicitly
without changing the layout, and to let the storage-layout drift gate
(`pnpm run storage:check` in `contracts-tests.yml`) confirm the layout is unchanged.
Removing it on the strength of an Informational finding would be the most expensive
possible response to the cheapest finding in the list.

## Method notes for the next triage

- The verdict comes from the JSON report, not the tool's exit code: `--fail-high` is
  inert in Slither 0.11.6 and the binary exits 0 even after crashing.
- `--exclude-dependencies` is what keeps OpenZeppelin noise out; see
  `.pi/skills/slither-analysis/SKILL.md` for the known false-positive patterns.
- Triage each finding against the code, not against the finding's title. Two of the
  five pointed at the right function and the wrong reason, and the reason they missed
  turned out to be the one worth acting on.
