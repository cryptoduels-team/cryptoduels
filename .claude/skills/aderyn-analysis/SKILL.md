---
name: aderyn-analysis
description: >-
  Run Cyfrin Aderyn static analysis as a second opinion to Slither.
  Covers: detector list, comparison with Slither, centralization risks,
  Ronin-specific false positives, report interpretation.
triggers:
  - aderyn
  - cyfrin
  - second opinion security
  - centralization risk
verified: 2026-03-26
---

# Aderyn Analysis

Cyfrin Aderyn is a Rust-based Solidity static analyzer. It complements Slither
(Python/Trail of Bits) by using a different AST engine and detector philosophy,
so running both catches more bugs than either alone.

## When to Run

1. **After Slither, as second opinion** — different engine finds different bugs.
2. **Centralization risk review** — Aderyn's `CentralizationRiskDetector` flags
   owner-privileged functions (M-1 in its severity model). Essential for
   CryptoDuels where operator/owner separation matters.
3. **Before audit preparation** — auditors expect both tools were run.
4. **After major contract changes** — quick sanity check (Rust speed: seconds).

## Installation

```bash
# Option A — npm (works on Windows without WSL)
pnpm add -g @cyfrin/aderyn

# Option B — cyfrinup (Linux/macOS/WSL)
curl -L https://raw.githubusercontent.com/Cyfrin/aderyn/dev/cyfrinup/install | bash
cyfrinup

# Verify
aderyn --version
```

> **Windows note:** native binary requires WSL. The npm package wraps the
> binary and works on Windows directly — prefer `pnpm add -g @cyfrin/aderyn`.

## Running Aderyn

### Basic (zero-config for Hardhat projects)

```bash
cd contracts && aderyn .
```

Aderyn auto-detects `hardhat.config.ts` and sets `contracts/` as source root.

### With options

```bash
# Custom output path
cd contracts && aderyn . -o security/aderyn-report.md

# Exclude test and mock files
cd contracts && aderyn . -e test,mocks,node_modules

# Include only specific paths
cd contracts && aderyn . -i src/Vault.sol,src/GameResolver.sol

# JSON output (useful for CI parsing)
cd contracts && aderyn . -o aderyn-report.json

# Omit code snippets (shorter report)
cd contracts && aderyn . -n
```

### CLI Flags Reference

| Flag | Short | Description |
|------|-------|-------------|
| `--src <path>` | `-s` | Source contracts directory (default: auto-detect) |
| `--exclude <paths>` | `-e` | Comma-separated path substrings to exclude |
| `--path-includes <paths>` | `-i` | Comma-separated path substrings to include |
| `--output <file>` | `-o` | Output file path (default: `report.md`) |
| `--no-snippets` | `-n` | Omit code snippets from report |

### Configuration File (`aderyn.toml`)

For persistent config, create `contracts/aderyn.toml`:

```toml
# Point to framework config (auto-detected for standard layouts)
# framework_config = "hardhat.config.ts"

# Customize source path if non-standard
# src = "contracts/"
```

## Built-in Detector Categories

Aderyn ships 100+ detectors organized by severity:

### High Severity

| Detector | What It Catches |
|----------|----------------|
| Arbitrary `from` in `transferFrom` | Attacker drains tokens via arbitrary `from` |
| Delegate call in loop | Unbounded gas + context manipulation |
| Unprotected `selfdestruct` | Contract destruction by unauthorized party |
| Incorrect shift order | Bitwise shift operand swap |

### Medium Severity

| Detector | What It Catches |
|----------|----------------|
| `CentralizationRiskDetector` | Owner-privileged functions (admin can drain/pause) |
| Unsafe `ERC721::_mint()` | Recipient may not implement `onERC721Received` |
| Block timestamp manipulation | Miner-influenceable time checks |
| Solmate `SafeTransferLib` | No token existence check |

### Low Severity (partial list)

| Detector | What It Catches |
|----------|----------------|
| `UnsafeERC20FunctionsDetector` | Direct `.transfer()` / `.approve()` without SafeERC20 |
| `UnprotectedInitializerDetector` | `initialize()` callable by anyone |
| `ZeroAddressCheckDetector` | Missing zero-address validation |
| `UnindexedEventsDetector` | Events with unindexed parameters (hard to filter) |
| `EmptyBlockDetector` | Empty function bodies (forgotten implementation) |
| `NonReentrantBeforeOthersDetector` | `nonReentrant` not first modifier |
| `RequireWithStringDetector` | `require()` with string (use custom errors) |
| `ConstantsInsteadOfLiteralsDetector` | Magic numbers instead of named constants |
| `UselessPublicFunctionDetector` | Public functions never called internally |
| `UselessModifierDetector` | Modifiers with no meaningful checks |
| `LargeLiteralValueDetector` | Large numeric literals (readability) |
| `DeprecatedOZFunctionsDetector` | Deprecated OpenZeppelin function calls |
| `EcrecoverDetector` | `ecrecover` without signature malleability protection |
| `PushZeroOpcodeDetector` | Solidity version doesn't use PUSH0 optimization |
| `UnspecificSolidityPragmaDetector` | Floating pragma (e.g., `^0.8.0`) |

### NC / Gas

Non-critical and gas optimization findings (style, naming, inefficiencies).

## What Aderyn Finds That Slither Misses

| Category | Why Aderyn Catches It |
|----------|----------------------|
| **Centralization risk patterns** | Dedicated M-1 detector flags `onlyOwner` / access-controlled admin functions |
| **Missing event emissions** | Flags state changes without events |
| **Unsafe ERC20 operations** | Catches non-SafeERC20 calls including edge cases in low-level calls |
| **Weak randomness sources** | Detects `block.timestamp`, `blockhash` used as randomness |
| **Unprotected initializers** | Flags `initialize()` without `initializer` modifier |
| **Unindexed events** | Events that are hard to filter on-chain |
| **Deprecated OZ functions** | Catches outdated OpenZeppelin API usage |

## What Slither Finds That Aderyn Misses

| Category | Why Slither Catches It |
|----------|----------------------|
| **Complex reentrancy paths** | Slither's dataflow/taint analysis traces across multiple calls |
| **Storage layout conflicts** | Detects proxy upgrade storage collisions |
| **Taint analysis** | Tracks user input reaching dangerous operations |
| **Vyper contracts** | Aderyn is Solidity-only |
| **Deeper call-graph analysis** | Slither's SSA-based IR enables cross-function reasoning |
| **More detector breadth** | 80+ mature detectors vs Aderyn's growing set |

## CryptoDuels-Specific Usage

### Key Files to Analyze

```bash
# Focus scan on core contracts
cd contracts && aderyn . -i Vault.sol,GameResolver.sol -o security/aderyn-core.md

# Full scan excluding tests and OZ
cd contracts && aderyn . -e test,mocks,node_modules -o security/aderyn-full.md
```

### Centralization Checks (Critical for CryptoDuels)

Aderyn's centralization detector will flag owner/operator patterns. Verify:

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
| Weak randomness (`block.timestamp`) | CryptoDuels uses Ronin VRF, not block values |
| Centralization on `operator` role | By design — operator is the backend worker, not an admin |
| Unsafe ERC20 on USDC calls | If using SafeERC20 wrapper already, flag is stale |
| Floating pragma | Project pins `0.8.28` in `hardhat.config.ts` |

### Custom Detectors (Advanced)

Aderyn supports writing custom detectors in Rust against the Solidity AST.
Potential CryptoDuels-specific detectors:

- **Dual-duel guard**: verify `inDuel` mapping is checked before `createDuel`
- **VRF callback safety**: verify `duel.status == ACTIVE` check in `_fulfillRandomSeed`
- **Fee invariant**: verify `fee = (2 * entryAmount * feeBps) / 10000`

See: https://docs.cyfrin.io/aderyn-custom-detectors/detectors-quickstart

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

```
1. Slither    →  Deep reentrancy + taint analysis
2. Aderyn     →  Centralization + event + ERC20 safety
3. Cross-ref  →  Issues flagged by BOTH = highest priority
4. Fix        →  Address confirmed issues
5. Re-run     →  Both tools again to verify fixes
6. Document   →  Accepted risks with rationale
```

### CI Integration

Aderyn provides a GitHub Action ("Aderyn CI Assistant") and supports JSON/SARIF
output for automated pipelines:

```bash
# JSON for CI parsing
cd contracts && aderyn . -e test,node_modules -o aderyn-report.json

# SARIF for GitHub Code Scanning
cd contracts && aderyn . -e test,node_modules -o aderyn-report.sarif
```

## Anti-Patterns

| Anti-Pattern | Why It's Wrong |
|--------------|----------------|
| Running only Aderyn without Slither | Misses deep reentrancy and taint analysis |
| Running only Slither without Aderyn | Misses centralization patterns and event gaps |
| Ignoring NC findings blindly | Some "non-critical" patterns become critical under specific conditions (e.g., unindexed events make monitoring blind spots) |
| Suppressing centralization warnings without review | The whole point of running Aderyn — review each one |
| Not re-running after fixes | Fixes can introduce new issues |
| Treating tool output as audit replacement | Static analysis is necessary but not sufficient |

## Resources

- Aderyn GitHub: https://github.com/Cyfrin/aderyn
- Cyfrin Docs: https://docs.cyfrin.io
- Custom Detectors Guide: https://docs.cyfrin.io/aderyn-custom-detectors/detectors-quickstart
- Solodit (vulnerability patterns): https://solodit.xyz
- npm package: https://www.npmjs.com/package/@cyfrin/aderyn
