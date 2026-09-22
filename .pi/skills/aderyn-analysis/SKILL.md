---
name: aderyn-analysis
description: >-
  Run Cyfrin Aderyn static analysis as a second opinion to Slither.
  Covers: detectors, comparison with Slither, centralization risks,
  Ronin-specific false positives, report interpretation, MCP server,
  CI Assistant GitHub Action, auditor-mode, custom detectors.
trigger: "aderyn, cyfrin, second opinion security, centralization risk, aderyn mcp, aderyn ci, auditor mode"
verified: 2026-09-22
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
npm package: @cyfrin/aderyn v0.6.8 (~2.7K weekly, ~14.9K monthly).
Stars: ~790+ (Sep 2026).
License: MIT (npm) / GPL-3.0 (source code).

> **Release cadence:** Cyfrin commits to new detectors monthly. Re-verify this
> skill monthly. Releases are lockstep — all crates bump to the same version.

## When to Run

1. **After Slither** — different engine finds different bugs.
2. **Centralization risk review** — `centralization-risk` flags owner-privileged
   functions. Essential for operator/owner separation in CryptoDuels.
3. **Before audit preparation** — auditors expect both tools were run.
4. **Quick pre-commit check** — `--highs-only` is sub-second.
5. **CI pipeline** — via [Aderyn CI Assistant](https://github.com/marketplace/actions/aderyn-ci-assistant)
   GitHub Action (`Cyfrin/aderyn-ci@v0`).
6. **Auditor mode** — `--auditor-mode` outputs only manual audit helpers
   (no auto-detected findings), useful for structured audit checklists.
7. **AI-assisted triage** — via MCP server, LLM agents triage findings
   intelligently instead of manually reading long reports.
8. **JSON parsing / CI automation** — `--output report.json` produces parseable JSON
   for automated gating without markdown parsing.

## Installation

> **Windows:** npm package (`@cyfrin/aderyn`) works natively without WSL.
> Cyfrinup install script and VS Code extension require WSL.

```bash
# npm — RECOMMENDED for Windows (works without WSL)
npm install -g @cyfrin/aderyn

# Cyfrinup — cross-platform installer (requires WSL on Windows)
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/cyfrin/aderyn/releases/latest/download/aderyn-installer.sh | bash

# Homebrew (macOS/Linux)
brew install cyfrin/tap/aderyn

# Verify
aderyn --version   # expect 0.6.x
```

> **Old install migration:** If an older version exists at `~/.cyfrin/bin/aderyn`,
> remove it: `rm -f ~/.cyfrin/bin/aderyn`. Cyfrinup/npm/Homebrew no longer use
> this path by default (PR #1052 removed cyfrinup directory from aderyn repo).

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
# Custom output (.md, .json)
aderyn . --output security/aderyn-report.md

# Exclude test/mock files
aderyn . -x test,mocks,node_modules

# Include only specific files
aderyn . -i src/Vault.sol,src/GameResolver.sol

# High severity only (quick check)
aderyn --highs-only -x test,mocks,node_modules

# Omit code snippets (reduces report size)
aderyn . -n

# Output to stdout
aderyn . --stdout

# Structured JSON output — parseable by CI tools (v0.6.8+)
aderyn . --output report.json

# Auditor mode — only manual audit helpers, no auto-detected findings
aderyn . --auditor-mode

# Skip cloc line-count analysis
aderyn . --skip-cloc

# Skip version check
aderyn . --skip-update-check
```

### CLI Flags

| Flag | Short | Description |
|------|-------|-------------|
| `[ROOT]` | | Project root (default: `.`). Auto-detects Hardhat/Foundry |
| `--src <path>` | `-s` | Source directory (auto-detect for Hardhat/Foundry) |
| `--path-excludes <paths>` | `-x` | Comma-separated path segments to exclude |
| `--path-includes <paths>` | `-i` | Comma-separated path segments to include |
| `--output <file>` | `-o` | Output path (`.md`, `.json`); default `report.md`. JSON (v0.6.8+) is parseable for CI automation |
| `--no-snippets` | `-n` | Omit code snippets |
| `--highs-only` | | Run only high severity detectors |
| `--stdout` | | Print output to stdout instead of file |
| `--auditor-mode` | | Run in Auditor mode (manual audit helpers only) |
| `--skip-cloc` | | Skip cloc analysis (line numbers, etc.) |
| `--skip-update-check` | | Skip checking for new versions |
| `registry` | | List all available detector names |
| `init` | | Initialize `aderyn.toml` in current/sub directory |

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
  "selfdestruct-identifier",
]
```

> **VS Code Extension:** CLI flags don't carry over. Use `aderyn.toml` for
> shared settings. Bootstrap: search "Aderyn: initialize config file" in palette.

```bash
# List all available detector names
aderyn registry
```

## Detectors

Aderyn ships 100+ detectors organized by severity. Full list:
https://cyfrin.gitbook.io/cyfrin-docs/project-configuration/list-of-supported-detectors.md

### High (Funds at Risk)

Key detectors relevant to CryptoDuels:
`arbitrary-transfer-from`, `unprotected-initializer`, `unchecked-low-level-call`,
`selfdestruct-identifier`, `contract-locks-ether`, `function-selector-collision`,
`incorrect-erc20-interface`, `incorrect-erc721-interface`, `weak-randomness`.

### Low (Trust / Business Logic)

Key detectors relevant to CryptoDuels:
`centralization-risk` (essential), `state-variable-changes-without-events`,
`require-without-string` (BLOCKER — custom errors), `deprecated-oz-functions`,
`unsafe-erc20-functions`, `unspecific-solidity-pragma`, `push-zero-opcode`.

### v0.6.8 New Detector: Semantic Ordering (viaIR)

`semantically-sorted-state-variables` detects state variables compiled with viaIR
that are not in descending order of memory slot usage. **For CryptoDuels UUPS proxy:**
storage layout changes are the #1 cause of upgrade corruption. This detector catches
silent collisions that Slither's storage layout check sometimes misses in viaIR builds.

### Suppressed by Default

In `aderyn.toml`: `push-zero-opcode` (0.8.28 uses PUSH0),
`unspecific-solidity-pragma` (project pins 0.8.28).

### v0.6.8 Changes (January 2026)

Internal refactoring and new detection capabilities:
- **Structured JSON responses** (PR #1008): `--output report.json` now produces
  parseable JSON with severity, detector_id, and file:line — enables CI automation
  and programmatic triage without markdown parsing.
- **Semantic ordering detector viaIR** (PR #1029): detects unintended state variable
  ordering shifts when compiled with viaIR. **Critical for CryptoDuels** — storage
  layout changes in UUPS proxy upgrades can corrupt existing storage slots. Run this
  before any upgrade to catch silent storage collisions Slither might miss.
- **Shell completions auto-gen** (PR #999): bash/zsh/fish completions generated at
  build time (cargo install, npm, etc.). Not a security feature but improves CLI UX.
- License changed to GPL-3.0 (PR #998), npm package still MIT (dual license).
- `Makefile` → `justfile` (PR #1055), `issue_detector!` macro removed (PR #1057),
  workspace context refactored with macros (PRs #1033, #1050).
- cyfrinup directory removed from repo (PR #1052).

### v0.6.7 (Previous)

- MCP graduated from beta to stable (PR #1027).

## What Aderyn Finds That Slither Misses

| Category | Why Aderyn |
|----------|-----------|
| Centralization risk patterns | Dedicated detector flags access-controlled admin functions |
| Missing event emissions | `state-variable-changes-without-events` detector |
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

**HTTP stream default port: 6277** (`--port <n>` to override). Stdio: no port needed.

**Use case for CryptoDuels:** Let the AI agent triage findings — filter false
positives, cross-reference with Slither, prioritize by CryptoDuels context
(UUPS proxy, VRF, operator permissions).

**MCP grep API (v0.6.5+):** search contracts by pattern for AI-assisted review.

## CI Assistant (GitHub Action)

Official GitHub Action for CI pipelines:

```yaml
- name: Aderyn Check
  uses: Cyfrin/aderyn-ci@v0
  with:
    fail-on: high
```

Use in GitHub Actions to catch vulnerabilities before merging. Available for free
on [GitHub Marketplace](https://github.com/marketplace/actions/aderyn-ci-assistant).

## CryptoDuels-Specific Usage

### Key Commands

```bash
# Focus on core contracts
aderyn . -i Vault.sol,GameResolver.sol --output security/aderyn-core.md

# Full scan excluding tests
aderyn . -x test,mocks,node_modules --output security/aderyn-full.md

# Pre-commit quick check
aderyn --highs-only -x test,mocks,node_modules

# Auditor mode — manual audit helpers only
aderyn . --auditor-mode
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
  "selfdestruct-identifier",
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
| `selfdestruct-identifier` | Ronin (OP Stack L2) doesn't support selfdestruct | Suppress in `aderyn.toml` |

### Custom Detectors (Nyth Framework)

Write custom Rust detectors against the Solidity AST. Potential CryptoDuels-specific:

- **Dual-duel guard:** verify `inDuel` checked before `createDuel`
- **VRF callback safety:** verify `duel.status == ACTIVE` in `_fulfillRandomSeed`
- **Fee invariant:** verify `fee = (2 * entryAmount * feeBps) / 10000`
- **Pausable exemption:** verify `withdraw()` and `cancelDuel()` are NOT behind `whenNotPaused`

Guide: https://cyfrin.gitbook.io/cyfrin-docs/internals/detectors-quickstart.md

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

- GitHub: https://github.com/Cyfrin/aderyn (~790 stars)
- Cyfrin Docs: https://cyfrin.gitbook.io/cyfrin-docs/aderyn/
- CLI Options: https://cyfrin.gitbook.io/cyfrin-docs/aderyn/cli-options.md
- Detector List: https://cyfrin.gitbook.io/cyfrin-docs/project-configuration/list-of-supported-detectors.md
- Custom Detectors: https://cyfrin.gitbook.io/cyfrin-docs/internals/detectors-quickstart.md
- VS Code Extension: https://github.com/Cyfrin/vscode-aderyn/
- Aderyn CI Assistant: https://github.com/marketplace/actions/aderyn-ci-assistant
- Solodit: https://solodit.xyz (20,000+ vulnerability findings)
- npm: https://www.npmjs.com/package/@cyfrin/aderyn
- Foundry Book: https://getfoundry.sh/config/static-analyzers
