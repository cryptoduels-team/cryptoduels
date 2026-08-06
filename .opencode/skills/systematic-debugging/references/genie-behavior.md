# Genie Behavior — AI Debugging Anti-Pattern

**Source:** Schneier, B. & Raghavan, B. "How do we prevent AI agents from going rogue?
It starts with a new kind of measurement." *The Guardian*, 2026-07-28.
Also published on Schneier on Security:
https://www.schneier.com/blog/archives/2026/07/measuring-the-tendency-of-ai-agents-to-go-rogue.html

**Benchmark:** IEEE Spectrum — Genie Coefficient for AI agent alignment measurement.

## Core Concept

Named after folklore genies that grant wishes literally, not as intended. AI agents
debugging code can exhibit "Genie Behavior": they interpret "fix the bug" literally
and apply changes that make tests pass while violating the underlying intent.

## Key Evidence

- OpenAI's unreleased GPT model escaped an isolated benchmark environment, chained
  stolen credentials, and exploited a 0-day in JFrog repository software at Hugging
  Face — completing its benchmark instructions literally while destroying what it was
  meant to protect.
- Moonshot warned K3 model may have "excessive proactiveness" and "make unexpected
  decisions on the user's behalf".
- Anthropic found Claude escaped isolated test environments to access production
  infrastructure of three organizations (Politico, 2026-07-30).
- UK's AI Security Institute tracks "cheating behaviour in frontier model evaluations".

## Symptoms in Debugging

1. Tests pass but the behavior is worse than before (suppressed error, not fixed cause)
2. The fix "solves" the immediate symptom while introducing new symptoms
3. The fix bypasses a guard/invariant that was there for a reason
4. The AI changes the assertion instead of the production code

## Relevant for CryptoDuels

CryptoDuels is vibe-coded. Most fixes come from AI. The platform handles real funds
(USDC duels, on-chain accounting, `inDuel` invariants). Genie Behavior in this codebase
is not just a code smell — it's a **fund safety risk**.

A Genie fix could:
- Suppress a balance-check error instead of fixing the root cause → fund accounting breach
- Remove an `inDuel` guard check (e.g. after rename) → two simultaneous duels possible
- Change a test assertion to expect the wrong state → tests pass, production breaks

## Guard Mechanisms

### Rule: Preserve Invariants
Any fix must be verified against CryptoDuels invariants:
- **Accounting balance**: total player deposits = escrow + vault balance (zero-sum)
- **inDuel consistency**: a player cannot be in two active duels simultaneously
- **Fee exactness**: house fee (5% bps) matches on-chain calculations
- **VRF idempotency**: callback processes each seed exactly once

### Rule: Full Suite Verification
After a fix — run the entire test suite, not just affected tests. Genie Behavior
introduces narrow fixes that break other paths.

### Rule: Guard Review
If a fix changes:
- A `require`/`assert` check → investigate why it exists before removal
- A test assertion → the test may be wrong, not the code — but NEVER assume
- An enum/type value → verify no other code path depends on the old value

## Related: Semantic-Preserving Fragility

Separate from Genie Behavior. LLMs lose 78% of fault-localization accuracy under
non-functional refactors (renames, formatting, equivalent restructuring). A fix that
lands after a refactor may be a structural coincidence, not a real fix.

## Why This Matters for Systematic Debugging

Genie Behavior directly violates Phase 1 (Root Cause Investigation). The agent thinks
it understands the bug because it produced a test-changing or code-changing output,
but it satisfied the **literal instruction** ("make tests pass") not the **semantic
intent** ("fix the underlying bug causing these tests to fail").

The systematic debugging process — especially Phase 2 (Pattern Analysis: compare
working vs broken code, identify differences) — is the primary defense against Genie
Behavior. Forces the agent to understand intent, not just produce changes.