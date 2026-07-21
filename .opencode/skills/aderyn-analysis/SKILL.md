---
name: aderyn-analysis
description: >-
  Run Cyfrin Aderyn static analysis as a second opinion to Slither.
  Covers: detectors, comparison with Slither, centralization risks,
  Ronin-specific false positives, report interpretation, MCP server.
triggers:
  - aderyn
  - cyfrin
  - second opinion security
  - centralization risk
  - aderyn mcp
verified: 2026-07-21
version_tracked: "0.6.8"
scope: contracts
auto_invoke:
  - "Use when relevant: Run Cyfrin Aderyn static analysis as a second opinion to Slither"
---

# Aderyn Analysis

Cyfrin Aderyn is a Rust-based Solidity static analyzer (GPL-3.0). It complements
Slither by using a different AST engine and detector philosophy — running both
catches more bugs than either alone.

**Current version:** v0.6.8 (January 22, 2026 — still latest).
npm package: @cyfrin/aderyn v0.6.8 (~2.5K weekly downloads).
Stars: ~786 (Jul 2026).

> **Release cadence:** Cyfrin commits to new detectors monthly. Re-verify this
> skill monthly. Releases are lockstep — all crates bump to the same version.

## When to Run

1. **After Slither** — different engine finds different bugs.
2. **Centralization risk review** — `centralization-risk` flags owner-privileged
   functions. Essential for operator/owner separation in CryptoDuels.
3. **Before audit preparation** — auditors expect both tools were run.
4. **Quick pre-commit check** — `--highs-only` is sub-second.
5. **AI-assisted triage** — via MCP server, LLM agents triage findings
   intelligently instead of manually reading long reports.

## Installation

```bash
# npm (works on Windows without WSL) — RECOMMENDED
npm install -g @cyfrin/aderyn

# Alternative — cyfrinup (Linux/macOS/WSL)
curl -L https://raw.githubusercontent.com/Cyfrin/aderyn/dev/cyfrinup/install | bash
cyfrinup

# Alternative — Homebrew
brew install cyfrin/tap/aderyn

# Verify
aderyn --version   # expect 0.6.x
```

> **Windows note:** native binary requires WSL. The npm package wraps the
> binary and works on Windows directly — prefer `npm install -g @cyfrin/aderyn`.

## Running Aderyn

### Basic

```bash
# CRITICAL: compile FIRST for Hardhat. Aderyn does NOT auto-compile.
cd contracts && npx hardhat compile && aderyn .
```

> **Hardhat vs Foundry:** Foundry — Aderyn auto-runs `forge build` if
> `foundry.toml` detected. Hardhat — Aderyn does NOT auto-compile. You MUST
> chain `compile && aderyn` or Aderyn analyzes stale/missing artifacts.

### Options

```bash
# Custom output (.md, .json, .sarif)
aderyn . --output security/aderyn-report.md

# Exclude test/mock files
aderyn . -x test,mocks,node_modules

# Include only specific files
aderyn . -i src/Vault.sol,src/GameResolver.sol

# High severity only (quick check)
aderyn --highs-only -x test,mocks,node_modules

# Omit code snippets
aderyn . -n

# Output to stdout
aderyn . --output -
```

> **New CLI flags (requested, not yet released):** `--fail-low`, `--fail-high`
> (issue #1076) — exit non-zero on severity thresholds. `--stdout` (issue #1077)
> — output to stdout without file flag. Follow these for future adoption.

### CLI Flags

| Flag | Short | Description |
|------|-------|-------------|
| `--src <path>` | `-s` | Source directory (auto-detect for Hardhat/Foundry) |
| `--path-excludes <paths>` | `-x` | Comma-separated path segments to exclude |
| `--path-includes <paths>` | `-i` | Comma-separated path segments to include |
| `--output <file>` | `-o` | Output path (`.md`, `.json`, `.sarif`); `-` for stdout |
| `--no-snippets` | `-n` | Omit code snippets |
| `--highs-only` | | Run only high severity detectors |

### Configuration (`aderyn.toml`)

```toml
version = 1
root = "."
exclude = ["test/", "mocks/", "node_modules/"]

[detectors]
# Exclude known false positives for our setup
exclude = [
  "push-zero-opcode",
  "unspecific-solidity-pragma",
]
```

Full detector details and false positive catalog are in `references/`.

```bash
# List all available detector names
aderyn registry
```

## Detectors

Aderyn ships 100+ detectors organized by severity.

### High (Funds at Risk)

Full list with CryptoDuels relevance: `references/detector-list.md`

Key: `reentrancy-state-change`, `arbitrary-transfer-from`,
`unprotected-initializer`, `unchecked-low-level-call`, `selfdestruct`,
`contract-locks-ether`, `function-selector-collision`,
`incorrect-erc20-interface`.

### Low (Trust / Business Logic)

Key: `centralization-risk` (essential for CryptoDuels),
`state-change-without-event`, `require-with-string` (BLOCKER — custom errors).

### Suppressed by Default

In `aderyn.toml`: `push-zero-opcode` (0.8.28 uses PUSH0),
`unspecific-solidity-pragma` (project pins 0.8.28).

### v0.6.7 Addition

New detector: **state variable initialization ordering with `via_ir`** — flags
semantic ordering differences when `via_ir` is enabled in `foundry.toml`.

### v0.6.8 Internal Change

Project migrated from `Makefile` to `justfile` (PR #1055). Detector registration
cleaned up (PR #1057, removed `issue_detector!` macro). No behavioral changes.

## What Aderyn Finds That Slither Misses

| Category | Why Aderyn |
|----------|-----------|
| Centralization risk patterns | Dedicated detector flags access-controlled admin functions |
| Missing event emissions | `state-change-without-event` detector |
| Weak randomness | Detects `block.timestamp`, `blockhash` as randomness |
| Unprotected initializers | Flags `initialize()` without modifier |
| Unindexed events | Events hard to filter on-chain |
| Deprecated OZ functions | Catches outdated OpenZeppelin API usage |
| SARIF output | Native for GitHub Code Scanning |

## What Slither Finds That Aderyn Misses

| Category | Why Slither |
|----------|-------------|
| Complex reentrancy paths | Taint/dataflow analysis across calls |
| Storage layout conflicts | Proxy upgrade storage collisions |
| Taint analysis | Tracks user input to dangerous operations |
| Vyper contracts | Aderyn is Solidity-only |
| Call-graph analysis | SSA-based IR enables cross-function reasoning |
| Custom analysis API | Python-based, larger ecosystem |

## VS Code Extension

Officially supported. Provides inline diagnostics, project-wide vulnerability
tree view, and AI-assisted inline fixes. Fully local.

Install from VS Code Marketplace: search "Aderyn" or "Cyfrin".

> **Windows:** the extension requires WSL. Use CLI (`npm install -g @cyfrin/aderyn`)
> natively without WSL for scans.
>
> **Config:** CLI flags don't carry over to the extension. Use `aderyn.toml` for
> shared settings. Bootstrap: search "Aderyn: initialize config file" in palette.

## MCP Server (AI-Assisted Triage)

Run `aderyn mcp http-stream` or `aderyn mcp stdio` — integrates with Claude Code,
Claude Desktop, Cursor. MCP graduated to stable in v0.6.7 (PR #1027).

**Use case for CryptoDuels:** Let the AI agent triage findings — filter false
positives, cross-reference with Slither, prioritize by CryptoDuels context
(UUPS proxy, VRF, operator permissions).

**MCP grep API (v0.6.5+):** search contracts by pattern for AI-assisted review.

## CryptoDuels-Specific Usage

### Key Commands

```bash
# Focus on core contracts
aderyn . -i Vault.sol,GameResolver.sol --output security/aderyn-core.md

# Full scan excluding tests
aderyn . -x test,mocks,node_modules --output security/aderyn-full.md

# Pre-commit quick check
aderyn --highs-only -x test,mocks,node_modules
```

### Recommended `aderyn.toml`

```toml
version = 1
root = "."
exclude = ["test/", "mocks/", "node_modules/"]

[detectors]
exclude = [
  "push-zero-opcode",
  "unspecific-solidity-pragma",
]
```

### Centralization Checks (Critical)

Aderyn's `centralization-risk` flags owner/operator patterns. Verify:

- **Operator power scope:** operator can `createDuel` and `resolveDuel` but CANNOT
  withdraw player funds or change fee structure unilaterally.
- **Pause scope:** `withdraw()` and `cancelDuel()` must NEVER be pausable. If
  Aderyn flags them, confirm they are exempt from `whenNotPaused`.
- **Fee changes:** `setFeeBps()` should have bounds and/or timelock.
- **Upgrade authority:** UUPS `_authorizeUpgrade` must be properly restricted.

### False Positives

| Finding | Why | Action |
|---------|-----|--------|
| `weak-randomness` (`block.timestamp`) | CryptoDuels uses Ronin VRF | Ignore |
| `centralization-risk` on `operator` | By design — operator IS backend | Document rationale |
| `selfdestruct` | Ronin doesn't support it | Suppress |

Full FP catalog: `references/false-positives.md`.

### Custom Detectors (Nyth Framework)

Write custom Rust detectors against the Solidity AST. Potential CryptoDuels-specific:

- **Dual-duel guard:** verify `inDuel` checked before `createDuel`
- **VRF callback safety:** verify `duel.status == ACTIVE` in `_fulfillRandomSeed`
- **Fee invariant:** verify `fee = (2 * entryAmount * feeBps) / 10000`
- **Pausable exemption:** verify `withdraw()` and `cancelDuel()` are NOT behind `whenNotPaused`

Guide: https://aderyn.cyfrin.io/internals/custom-detectors-guide

## Interpreting the Report

Aderyn generates: Summary → Findings by Severity → Each finding with detector,
description, file:line, code snippet.

### Severity Mapping

| Severity | Meaning | Action |
|----------|---------|--------|
| **H** (High) | Likely exploitable, funds at risk | Fix immediately |
| **M** (Medium) | Conditional exploit or trust assumption | Fix or document |
| **L** (Low) | Best practice violation | Fix in next iteration |
| **NC** (Non-Critical) | Style / readability | Fix if low effort |
| **GAS** | Gas optimization opportunity | Evaluate ROI |

### Cross-Reference Rule

If **both Slither AND Aderyn** flag the issue → almost certainly real vulnerability.
Prioritize above all others.

## Complementary Workflow

**2026 industry standard:** running 2+ engines is minimum for contracts with real
value. Some professional audits run 5 (Slither + Mythril + Semgrep + Aderyn + AI).

```
1. aderyn --highs-only   →  Quick pre-commit check
2. Slither                →  Deep reentrancy + taint
3. aderyn .               →  Centralization + events + ERC
4. Cross-reference        →  Both = highest priority
5. AI triage via MCP      →  Intelligent filtering (optional)
6. Fix confirmed issues   →  Address H findings
7. Re-run both tools      →  Verify fixes
8. Document accepted risks →  Rationale for suppression
```

## Anti-Patterns

| Anti-Pattern | Why Wrong |
|---|---|
| Running only Aderyn without Slither | Misses deep reentrancy and taint |
| Running only Slither without Aderyn | Misses centralization and event gaps |
| Ignoring NC findings blindly | Some become critical under specific conditions |
| Suppressing centralization warnings | Defeats the purpose of running Aderyn |
| Not re-running after fixes | Fixes can introduce new issues |
| Treating tool output as audit | Static analysis catches ~30-40% of bugs |

## Resources

- GitHub: https://github.com/Cyfrin/aderyn (~783 stars)
- Cyfrin Docs: https://docs.cyfrin.io
- CLI Options: https://cyfrin.gitbook.io/cyfrin-docs/aderyn/cli-options
- Custom Detectors: https://aderyn.cyfrin.io/internals/custom-detectors-guide
- VS Code Extension: https://github.com/Cyfrin/vscode-aderyn
- Solodit: https://solodit.xyz (20,000+ vulnerability findings)
- npm: https://www.npmjs.com/package/@cyfrin/aderyn
- Foundry Book: https://getfoundry.sh/config/static-analyzers

## References

| File | Content |
|------|---------|
| `references/detector-list.md` | Full detector catalog with CryptoDuels relevance |
| `references/false-positives.md` | False positives + known Aderyn issues (May 2026) |
| `references/comparison-slither.md` | Aderyn vs Slither comparison and when to use each |
| `references/rules.yaml` | Verifiable rules consumed by verify-skills |
