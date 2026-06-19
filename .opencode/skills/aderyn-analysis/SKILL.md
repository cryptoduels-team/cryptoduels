---
name: aderyn-analysis
description: >-
  Run Cyfrin Aderyn static analysis as a second opinion to Slither.
  Covers: detector list, comparison with Slither, centralization risks,
  Ronin-specific false positives, report interpretation, VS Code extension,
  MCP server for AI-assisted triage.
triggers:
  - aderyn
  - cyfrin
  - second opinion security
  - centralization risk
  - aderyn mcp
verified: 2026-06-18
version_tracked: "0.6.8"
scope: contracts
auto_invoke:
  - "Use when relevant: Run Cyfrin Aderyn static analysis as a second opinion to Slither"
---

# Aderyn Analysis

Cyfrin Aderyn is a Rust-based Solidity static analyzer (GPL-3.0, open-source
public good). It complements Slither (Python/Trail of Bits) by using a different
AST engine and detector philosophy — running both catches more bugs than either
alone.

**Current version:** v0.6.8 (January 22, 2026 — still latest as of 2026-06-18).
npm package: @cyfrin/aderyn v0.6.8 (MIT license, ~2.5K weekly downloads).

> **Release cadence (2026):** Cyfrin commits to shipping new detectors EVERY
> MONTH. Re-verify this skill monthly and check `aderyn registry` after upgrade
> to spot newly added detectors. Releases are **lockstep** — all crates in the
> repo bump to the same version, even unchanged ones, so the VS Code extension
> stays in sync. A minor version bump is required when a breaking change lands,
> which triggers a forced VS Code extension update prompt to users.

## When to Run

1. **After Slither, as second opinion** — different engine finds different bugs.
2. **Centralization risk review** — Aderyn's `centralization-risk` detector flags
   owner-privileged functions. Essential for CryptoDuels where operator/owner
   separation matters.
3. **Before audit preparation** — auditors expect both tools were run.
4. **After major contract changes** — quick sanity check (Rust speed: sub-second).
5. **AI-assisted triage** — via MCP server, LLM agents can triage findings
   intelligently instead of manually reading long reports.

## Installation

```bash
# Option A — npm (works on Windows without WSL) — RECOMMENDED
npm install -g @cyfrin/aderyn

# Option B — cyfrinup (Linux/macOS/WSL)
curl -L https://raw.githubusercontent.com/Cyfrin/aderyn/dev/cyfrinup/install | bash
cyfrinup

# Option C — Homebrew (macOS/Linux)
brew install cyfrin/tap/aderyn

# Verify
aderyn --version   # expect 0.6.x
```

> **Windows note:** native binary requires WSL. The npm package wraps the
> binary and works on Windows directly — prefer `npm install -g @cyfrin/aderyn`.

## Running Aderyn

### Basic (zero-config for Hardhat projects)

```bash
# CRITICAL for Hardhat: compile FIRST. Aderyn does NOT auto-compile Hardhat.
cd contracts && npx hardhat compile && aderyn .
```

Aderyn auto-detects `hardhat.config.ts` and sets `contracts/` as source root.

> **Hardhat vs Foundry compile gotcha:**
> - **Foundry**: Aderyn auto-runs `forge build` if `foundry.toml` is detected.
> - **Hardhat**: Aderyn does NOT auto-compile. You MUST run `npx hardhat compile`
>   first or Aderyn analyzes stale/missing artifacts and produces silent garbage
>   reports. CryptoDuels uses Hardhat 3 → always chain `compile && aderyn`.

### With Options

```bash
# Custom output path (supports .md, .json, .sarif)
cd contracts && aderyn . --output security/aderyn-report.md

# Exclude test and mock files
cd contracts && aderyn . -x test,mocks,node_modules

# Include only specific paths
cd contracts && aderyn . -i src/Vault.sol,src/GameResolver.sol

# JSON output (useful for CI parsing)
cd contracts && aderyn . --output aderyn-report.json

# SARIF output (GitHub Code Scanning integration)
cd contracts && aderyn . --output aderyn-report.sarif

# High severity only (fast focused scan)
cd contracts && aderyn --highs-only

# Omit code snippets (shorter report)
cd contracts && aderyn . -n
```

### CLI Flags Reference

| Flag | Short | Description |
|------|-------|-------------|
| `--src <path>` | `-s` | Source contracts directory (default: auto-detect) |
| `--path-excludes <paths>` | `-x` | Comma-separated path substrings to exclude |
| `--path-includes <paths>` | `-i` | Comma-separated path substrings to include |
| `--output <file>` | `-o` | Output file path (`.md`, `.json`, `.sarif`) |
| `--no-snippets` | `-n` | Omit code snippets from report |
| `--highs-only` | | Run only high severity detectors |

> **Note:** `-x` replaced the older `-e` flag. Use `-x` for excludes.

### Configuration File (`aderyn.toml`)

For persistent config, create `contracts/aderyn.toml`:

```toml
# aderyn.toml — must be version 1
version = 1

# Base path for resolving remappings
root = "."

# Source directory (auto-detected for Hardhat/Foundry)
# src = "contracts/"

# Path segments to include (partial or full match)
# include = ["contracts/Vault.sol", "contracts/GameResolver.sol"]

# Path segments to exclude
exclude = ["test/", "mocks/", "node_modules/"]

[detectors]
# Run only specific detectors (use `aderyn registry` to list all):
# include = ["reentrancy-state-change", "centralization-risk"]

# OR exclude specific detectors (use one or the other, not both):
exclude = ["todo", "empty-block"]

[env]
# Environment variables for compilation (e.g., Foundry profiles)
# FOUNDRY_PROFILE = "production"
```

List all available detector names:

```bash
aderyn registry
```

## Built-in Detectors

Aderyn ships 100+ detectors organized by severity. **v0.6.8 note:** detector
registration was migrated from the `issue_detector!` macro to a cleaner pattern
(PR #1057), improving maintainability but NOT changing detector behavior.

### High Severity

| Detector Name | What It Catches |
|---------------|----------------|
| `reentrancy-state-change` | State change after external call |
| `weak-randomness` | Predictable randomness sources (`block.timestamp`, `blockhash`) |
| `arbitrary-transfer-from` | Attacker drains tokens via arbitrary `from` in `transferFrom` |
| `tx-origin-used-for-auth` | `tx.origin` used for authentication |
| `delegatecall-unchecked-address` | Delegatecall to arbitrary address |
| `unprotected-initializer` | `initialize()` callable by anyone |
| `unsafe-casting` | Dangerous integer type casting |
| `unchecked-low-level-call` | Low-level call without success check |
| `selfdestruct` | Use of deprecated `selfdestruct` |
| `contract-locks-ether` | Contract can receive but not withdraw ETH |
| `function-selector-collision` | Hash collision in function selectors |
| `incorrect-erc20-interface` | Non-compliant ERC20 implementation |
| `incorrect-erc721-interface` | Non-compliant ERC721 implementation |
| `yul-return` | Assembly return bypassing modifiers |
| `incorrect-shift-order` | Bitwise shift operand swap |
| `delegate-call-in-loop` | Unbounded gas + context manipulation |

### Low Severity (Selection)

| Detector Name | What It Catches |
|---------------|----------------|
| `centralization-risk` | Owner-privileged functions (admin can drain/pause) |
| `unsafe-erc20-operation` | Direct `.transfer()` / `.approve()` without SafeERC20 |
| `state-change-without-event` | State changes without event emissions |
| `unspecific-solidity-pragma` | Floating pragma (e.g., `^0.8.0`) |
| `state-variable-could-be-constant` | Unchanging state vars waste storage |
| `state-variable-could-be-immutable` | Constructor-set vars should be immutable |
| `unused-state-variable` | Declared but unused state |
| `unused-import` | Imported but unused symbols |
| `unused-error` | Custom error declared but never reverted (per Cyfrin docs) |
| `dead-code` | Unreachable code paths |
| `empty-block` | Empty function bodies (forgotten implementation) |
| `costly-loop` | Expensive operations in loops |
| `missing-inheritance` | Missing interface inheritance |
| `boolean-equality` | Unnecessary `== true` / `== false` |
| `division-before-multiplication` | Precision loss pattern |
| `deprecated-oz-functions` | Deprecated OpenZeppelin function calls |
| `ecrecover` | `ecrecover` without signature malleability protection |
| `push-zero-opcode` | Solidity version doesn't use PUSH0 optimization |
| `require-with-string` | `require()` with string (use custom errors) |
| `constants-instead-of-literals` | Magic numbers instead of named constants |
| `useless-public-function` | Public functions never called internally |
| `non-reentrant-before-others` | `nonReentrant` not first modifier |
| `large-literal-value` | Large numeric literals (readability) |
| `unindexed-events` | Events with unindexed parameters |

### NC / Gas

Non-critical and gas optimization findings (style, naming, inefficiencies).

### v0.6.7 Addition

New detector: **state variable initialization ordering with `via_ir`** — flags
semantic ordering differences when `via_ir` is enabled in `foundry.toml`.

### v0.6.5 Addition

MCP **grep API** (PR #1012) — enables MCP clients to search contracts by
pattern, useful for AI-assisted code review workflows.

## What Aderyn Finds That Slither Misses

| Category | Why Aderyn Catches It |
|----------|----------------------|
| **Centralization risk patterns** | Dedicated detector flags `onlyOwner` / access-controlled admin functions |
| **Missing event emissions** | `state-change-without-event` detector |
| **Unsafe ERC20 operations** | Catches non-SafeERC20 calls including edge cases |
| **Weak randomness sources** | Detects `block.timestamp`, `blockhash` used as randomness |
| **Unprotected initializers** | Flags `initialize()` without `initializer` modifier |
| **Unindexed events** | Events that are hard to filter on-chain |
| **Deprecated OZ functions** | Catches outdated OpenZeppelin API usage |
| **SARIF output** | Native SARIF for GitHub Code Scanning (Slither needs conversion) |

## What Slither Finds That Aderyn Misses

| Category | Why Slither Catches It |
|----------|----------------------|
| **Complex reentrancy paths** | Dataflow/taint analysis traces across multiple calls |
| **Storage layout conflicts** | Detects proxy upgrade storage collisions |
| **Taint analysis** | Tracks user input reaching dangerous operations |
| **Vyper contracts** | Aderyn is Solidity-only |
| **Deeper call-graph analysis** | SSA-based IR enables cross-function reasoning |
| **More detector breadth** | 80+ mature detectors with larger community/ecosystem |
| **Python-based customization** | API for writing custom analyses in Python (vs Rust) |

### Honest Assessment

A 2025 Kleros benchmark gave both tools a 'D' grade on a specific 5-vulnerability
test suite: Slither found 2/5, Aderyn found 1/5 — with Aderyn also generating
more verbose false positives (e.g. "locked ETH", "unchecked addresses"). **2026
update**: independent reviews still place Aderyn behind Slither in detector
breadth (Slither 80+, Aderyn 100+ but fewer mature) and ecosystem maturity, but
the gap is narrowing. **GitHub: ~780 stars** (up from 755 in May 2026). Industry
consensus in 2026: **neither tool alone is sufficient** — automated static
analysis catches ~40-60% of bugs when both tools are combined (estimates vary by
methodology). The 2026 trend: running 3–5 engines in parallel is the minimum for
contracts holding real value. Pair Slither + Aderyn (or Wake/Mythril) for second
opinion, then add manual review.

> **Foundry Book endorsement (2026):** Aderyn is now listed as a recommended
> static analyzer in the official Foundry Book documentation, alongside Slither.

## VS Code Extension

Aderyn has an officially supported VS Code extension (1,800+ extension
downloads; ~2.5K weekly npm downloads as of 2026-06) providing real-time static
analysis as you write Solidity:

- **Inline diagnostics** with explanatory tooltips (squiggly lines on save)
- **Project-wide vulnerability tree view** in Activity Bar sidebar
- **AI-assisted fixes** — Copilot and other AI tools can interface with Aderyn
  diagnostics to suggest inline fixes
- **Fully local** — code never leaves your machine
- **Auto-updates** — Welcome page downloads latest Aderyn version on startup
- **Uses `aderyn.toml`** for persistent project configuration

Install from VS Code Marketplace: search "Aderyn" or "Cyfrin".

> **Windows note (extension):** the VS Code extension requires WSL on Windows.
> The npm CLI (`npm install -g @cyfrin/aderyn`) works natively without WSL, but
> the extension does not. CryptoDuels → use CLI for scans, extension in WSL only.

> **Cursor note:** manual install required — drag `.vsix` from GitHub Release
> assets to the Cursor Extensions sidebar. Marketplace install not available.

> **Config tip:** CLI flags don't carry over to the extension. Put your
> exclude/include/detector config in `aderyn.toml` so both CLI and extension
> share the same settings.

> **Config bootstrap tip:** open VS Code Command Palette (Ctrl/Cmd+Shift+P)
> and search "Aderyn: initialize config file" to scaffold a starter
> `aderyn.toml`. Useful when the project structure is non-standard (nested
> `hardhat.config.ts` or custom build pipeline).

## MCP Server (AI-Assisted Triage)

Aderyn includes a built-in MCP (Model Context Protocol) server for AI-assisted
analysis. Supported clients: Claude Code, Claude Desktop, Cursor.

> **MCP status (v0.6.7+):** MCP is no longer beta. It graduated to stable in
> v0.6.7 (PR #1027). Safe for production triage workflows.
>
> **MCP grep API (v0.6.5+):** Added `grep` tool for searching contracts by
> pattern. Useful for AI-assisted code review workflows.

```bash
# HTTP transport (default port)
aderyn mcp http-stream

# Custom port
aderyn mcp http-stream --port 8080

# Stdio transport (pipe to AI client)
aderyn mcp stdio
```

### Use Case for CryptoDuels

Instead of manually reading a long Aderyn report, configure the MCP server and
let the AI agent triage findings — filtering false positives, cross-referencing
with Slither output, and prioritizing by CryptoDuels-specific context (UUPS proxy,
VRF callbacks, operator permissions).

## CryptoDuels-Specific Usage

### Key Files to Analyze

```bash
# Focus scan on core contracts
cd contracts && aderyn . -i Vault.sol,GameResolver.sol --output security/aderyn-core.md

# Full scan excluding tests and OZ
cd contracts && aderyn . -x test,mocks,node_modules --output security/aderyn-full.md

# High severity only (quick pre-commit check)
cd contracts && aderyn --highs-only -x test,mocks,node_modules
```

### Recommended `aderyn.toml` for CryptoDuels

```toml
version = 1
root = "."
exclude = ["test/", "mocks/", "node_modules/"]

[detectors]
# Suppress known false positives for our setup
exclude = [
  "push-zero-opcode",       # We target 0.8.28 which uses PUSH0
  "unspecific-solidity-pragma",  # We pin 0.8.28 in hardhat.config.ts
]
```

### Centralization Checks (Critical for CryptoDuels)

Aderyn's `centralization-risk` detector will flag owner/operator patterns. Verify:

- **Operator power scope**: operator can `createDuel` and `resolveDuel` but
  CANNOT withdraw player funds or change fee structure unilaterally.
- **Pause scope**: `withdraw()` and `cancelDuel()` must NEVER be pausable
  (per project invariant). If Aderyn flags them as admin-controlled, confirm
  they are exempt from `whenNotPaused`.
- **Fee changes**: `setFeeBps()` should have bounds and/or timelock.
- **Upgrade authority**: UUPS `_authorizeUpgrade` must be properly restricted.

### Expected False Positives on Ronin

| Finding | Why It's a False Positive |
|---------|--------------------------|
| `weak-randomness` (`block.timestamp`) | CryptoDuels uses Ronin VRF, not block values |
| `centralization-risk` on `operator` role | By design — operator is the backend worker, not an admin |
| `unsafe-erc20-operation` on USDC calls | If using SafeERC20 wrapper already, flag is stale |
| `unspecific-solidity-pragma` | Project pins `0.8.28` — suppress in `aderyn.toml` |
| `selfdestruct` | Ronin doesn't support it anyway |
| `push-zero-opcode` | Solidity 0.8.28 uses PUSH0 — suppress in `aderyn.toml` |

### Custom Detectors (Nyth Framework)

Aderyn supports writing custom detectors in Rust against the Solidity AST using
the **Nyth** framework. Detectors walk the AST and flag patterns.

Potential CryptoDuels-specific detectors:

- **Dual-duel guard**: verify `inDuel` mapping is checked before `createDuel`
- **VRF callback safety**: verify `duel.status == ACTIVE` check in `_fulfillRandomSeed`
- **Fee invariant**: verify `fee = (2 * entryAmount * feeBps) / 10000`
- **Pausable exemption**: verify `withdraw()` and `cancelDuel()` are NOT behind `whenNotPaused`

Guide: https://docs.cyfrin.io/aderyn-custom-detectors/detectors-quickstart
Step-by-step: https://www.zealynx.io/blogs/How-To-Write-A-Detector-In-Aderyn-Step-By-Step

> **v0.6.8 internal change:** project migrated from `Makefile` to `justfile`
> (PR #1055). Detector registration also cleaned up (PR #1057). No behavioral
> changes for end users.

## Interpreting the Report

Aderyn generates a Markdown report with sections:

1. **Summary** — contract count, lines of code, findings count by severity
2. **Findings by Severity** — H, M, L, NC, GAS
3. **Each finding** — detector name, description, affected file:line, code snippet

### Severity Mapping

| Aderyn | Meaning | Action |
|--------|---------|--------|
| **H** (High) | Likely exploitable, funds at risk | Fix immediately |
| **M** (Medium) | Conditional exploit or trust assumption | Fix or document rationale |
| **L** (Low) | Best practice violation | Fix in next iteration |
| **NC** (Non-Critical) | Style / readability | Fix if low effort |
| **GAS** | Gas optimization opportunity | Evaluate ROI |

### Cross-Reference Rule

If **both Slither AND Aderyn** flag the same issue, it is almost certainly a
real vulnerability. Prioritize these findings above all others.

## Complementary Workflow

> **2026 industry standard**: running 2+ engines in parallel is the minimum
> for contracts holding real value. Some professional audits run 5 (Slither +
> Mythril + Semgrep + Aderyn + AI). For CryptoDuels, Slither + Aderyn is the
> baseline; add fuzzing (Echidna/Medusa) before any external audit.

```
1. Slither    →  Deep reentrancy + taint analysis
2. Aderyn     →  Centralization + event + ERC20 safety
3. Cross-ref  →  Issues flagged by BOTH = highest priority
4. AI Triage  →  MCP server for intelligent filtering (optional)
5. Fix        →  Address confirmed issues
6. Re-run     →  Both tools again to verify fixes
7. Document   →  Accepted risks with rationale
```

### CI Integration

```bash
# JSON for CI parsing
cd contracts && aderyn . -x test,node_modules --output aderyn-report.json

# SARIF for GitHub Code Scanning
cd contracts && aderyn . -x test,node_modules --output aderyn-report.sarif
```

Aderyn also provides a **GitHub Action** ("Aderyn CI Assistant") for automated
PR analysis.

## Anti-Patterns

| Anti-Pattern | Why It's Wrong |
|--------------|----------------|
| Running only Aderyn without Slither | Misses deep reentrancy and taint analysis |
| Running only Slither without Aderyn | Misses centralization patterns and event gaps |
| Ignoring NC findings blindly | Some become critical under specific conditions |
| Suppressing centralization warnings without review | The whole point of running Aderyn |
| Not re-running after fixes | Fixes can introduce new issues |
| Treating tool output as audit replacement | Static analysis catches ~30-40% of bugs |
| Using CLI flags instead of `aderyn.toml` | Extension won't inherit CLI flags |
| Not using `--highs-only` for quick checks | Full scan when you only need critical issues |

## Resources

- GitHub: https://github.com/Cyfrin/aderyn (~780 stars)
- Cyfrin Docs: https://docs.cyfrin.io
- CLI Options: https://cyfrin.gitbook.io/cyfrin-docs/aderyn/cli-options
- Custom Detectors: https://aderyn.cyfrin.io/internals/custom-detectors-guide
- VS Code Extension: https://github.com/Cyfrin/vscode-aderyn
- MCP Server: `aderyn mcp http-stream` or `aderyn mcp stdio`
- Solodit (vulnerability patterns): https://solodit.xyz
- npm: https://www.npmjs.com/package/@cyfrin/aderyn
- Foundry Book (static analyzers): https://paritytech.github.io/foundry-book-polkadot/config/static-analyzers.html
