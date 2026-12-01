---
name: aderyn-analysis
description: >-
  Aderyn está retirado (13 nov 2026). Esta skill documenta la retirada,
  captura lo que se pierde y cómo lo cubre el stack vigente:
  Slither 0.11.6 (primera opinion estática), Foundry/Echidna/Medusa
  para invariantes, y revisión manual para los patrones de dominio.
  Incluye la lista histórica de detectores, el comparison table
  con Slither y la configuración aderyn.toml histórica.
trigger: "aderyn, cyfrin, retired analyzer, second opinion security, static analysis coverage gap"
verified: 2026-11-17
version_tracked: "0.6.8 (RETIRED)"
scope: contracts
auto_invoke:
  - "check if Aderyn is still maintained before recommending"
---

# Aderyn — RETIRED (13 November 2026)

> **Status: RETIRED.** All distributions withdrawn. The tool is no longer maintained.
> This skill preserves the analysis of what Aderyn was and what replaces it in
> the CryptoDuels security stack.

## Retirement Notice (Primary Source)

From the [aderyn-v0.6.8 release page](https://github.com/Cyfrin/aderyn/releases):

> *"Aderyn retired — release downloads withdrawn on November 13, 2026. Aderyn is no longer maintained. Official binaries, updater binaries, npm archives, Homebrew formula assets, and distribution manifests have been withdrawn. Historical shell-installer URLs print a retirement notice and exit with status 1. Source archives, tags, checksums, and release history are retained for reference. Existing installations are not removed automatically."*

- **Last version:** 0.6.8 (January 22, 2026)
- **Source:** https://github.com/Cyfrin/aderyn/releases
- **License:** MIT (npm) / GPL-3.0 (source)
- **Stars:** ~790+
- **No successor announced.**

## Installation — ALL METHODS DEPRECATED

Every installation path is broken. Do NOT attempt to install Aderyn in a new
environment.

```bash
# ❌ npm — ARCHIVED, returns 404
npm install -g @cyfrin/aderyn

# ❌ cyfrinup installer — prints retirement notice, exits with status 1
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/cyfrin/aderyn/releases/latest/download/aderyn-installer.sh | bash

# ❌ Homebrew — assets withdrawn
brew install cyfrin/tap/aderyn

# ❌ GitHub Action — archived, CI will fail
# uses: Cyfrin/aderyn-ci@v0  → action no longer available
```

> **Existing local installations** (if any) will continue to run `aderyn .`
> locally, but the tool is frozen: no new detectors, no security patches,
> no bug fixes. It is NOT a viable installation path for CI or a new setup.
> Do not rely on it for production audits.

## What CryptoDuels Loses Without Aderyn

| Capability | What Aderyn Offered | What Replaces It |
|------------|-------------------|------------------|
| **Static analysis (2nd engine)** | Complementary Rust-based AST scanner | **Slither 0.11.6** (sole static analyzer now) |
| **Centralization-risk detector** | Dedicated detector for owner/operator patterns | **Manual code review** + Slither `call-graph` + `access-controls` |
| **Auditor mode** | `--auditor-mode` output only manual helpers | **Manual audit checklists** (see `defi-security` skill) |
| **Semantic state-variable ordering** | `semantically-sorted-state-variables` (viaIR) | **Slither storage layout** + manual review before upgrades |
| **CI gate (GitHub Action)** | `Cyfrin/aderyn-ci@v0` | **Slither in CI** (see `slither-analysis` skill) |
| **MCP server for AI triage** | `aderyn mcp stdio/http-stream` | **Slither MCP** (Serena integration, PR #2948) |
| **Custom Rust detectors** | Nyth framework | **Slither Python API** (more flexible, larger ecosystem) |

## How to Run Static Analysis Now (CryptoDuels Stack)

### Primary: Slither 0.11.6 (always sufficient alone)

```bash
cd contracts && slither .
```

See `slither-analysis` skill for full configuration, detectors, false positive
handling, and MCP integration. Slither covers:
- Reentrancy + taint analysis (Aderyn cannot)
- Storage layout conflicts (critical for UUPS upgrades)
- Access control patterns (`access-controls` detector)
- ERC20/ERC721 compliance (similar to Aderyn's detector)
- Event emission gaps (`no-events` detector)

### Secondary: Foundry / Echidna / Medusa (invariant + property testing)

For what Aderyn's detectors catch that static analysis may miss:

```bash
# Foundry fuzz + invariant tests
forge test --fork-url <ronin-rpc>

# Echidna property testing (contract invariants)
echidna-test . --contract CryptoDuelsVault

# Medusa fuzz testing
medusa fuzz
```

See `contract-invariant-testing` and `foundry-fuzz-testing` skills.

### Third: Manual review for domain-specific patterns

Aderyn's `centralization-risk` detector was the most valuable unique feature.
Without it, the CryptoDuels team must manually verify:
- **Operator scope:** operator can `createDuel`/`resolveDuel` but CANNOT
  withdraw funds or change fees unilaterally.
- **Pausable exemption:** `withdraw()` and `cancelDuel()` are NOT behind
  `whenNotPaused` (per GGA invariant).
- **Upgrade authority:** `_authorizeUpgrade` restricted to `onlyOwner`.
- **Fee bounds:** `setFeeBps()` has upper limits or timelock.

See `threat-model` skill for the STRIDE trust boundaries specific to CryptoDuels.

## Historical Reference: Aderyn Detectors

### High (Funds at Risk)
`arbitrary-transfer-from`, `unprotected-initializer`, `unchecked-low-level-call`,
`selfdestruct-identifier`, `contract-locks-ether`, `function-selector-collision`,
`incorrect-erc20-interface`, `incorrect-erc721-interface`, `weak-randomness`

### Low (Trust / Business Logic)
`centralization-risk` (essential), `state-variable-changes-without-events`,
`require-without-string` (custom errors), `deprecated-oz-functions`,
`unsafe-erc20-functions`, `unspecific-solidity-pragma`, `push-zero-opcode`

### v0.6.8 New: Semantic Ordering (viaIR)
`semantically-sorted-state-variables` — detected state variables compiled with
viaIR not in descending memory slot order. Critical for CryptoDuels UUPS proxy:
storage layout changes are the #1 cause of upgrade corruption. Replaced by
Slither's storage layout check + manual review before upgrades.

### Suppressed by Default (project pinned to Solidity 0.8.28)
`push-zero-opcode` (PUSH0 is valid), `unspecific-solidity-pragma` (project pins 0.8.28)

## Historical Comparison: Aderyn vs Slither

| Aspect | Aderyn (RETIRED) | Slither 0.11.6 (current) |
|--------|------------------|-------------------------|
| Language | Rust | Python |
| AST Engine | Custom Rust AST (Nyth) | Slither IR (SSA) |
| Detectors | 100+ (fewer mature) | 80+ (mature, actively developed) |
| Install | npm / brew / cyfrinup (ALL BROKEN) | pip (still works) |
| Output | .md, .json, .sarif | .md, .json, .sarif, .dot |
| Custom analysis | Rust + Nyth | Python API (larger ecosystem) |

### What Aderyn Found That Slither Missed
- `centralization-risk` — dedicated detector for admin function patterns
- `state-variable-changes-without-events` — comprehensive event detection
- `semantically-sorted-state-variables` — viaIR ordering (now manual)
- `auditor-mode` — structured manual audit helpers output

### What Slither Found That Aderyn Missed
- Complex reentrancy paths (taint/dataflow analysis)
- Storage layout conflicts in proxy upgrades
- User input taint tracking across functions
- Vyper contracts (Aderyn was Solidity-only)
- More customizable (Python API)

### Coverage Assessment
Per 2025 Kleros benchmark (cited in `references/comparison-slither.md`): both
tools scored 'D' on a 5-vulnerability test suite. Industry consensus unchanged:
static analysis alone is insufficient. The current practice — **Slither +
Foundry/Echidna + manual review** — provides equivalent coverage.

## Historical Configuration (Aderyn.toml)

The repo no longer contains `contracts/aderyn.toml`: the config was removed
together with the workflow, the `security:aderyn` script and the pre-commit gate
(skills review 2026-11-30). The block below is the historical record of what it
contained.

```toml
version = 1
root = "."
exclude = ["test/", "mocks/", "node_modules/"]

[detectors]
exclude = [
  "push-zero-opcode",
  "unspecific-solidity-pragma",
  # "selfdestruct-identifier",  # Ronin OP Stack — suppressed
]
```

## Anti-Patterns

| Anti-Pattern | Why Wrong |
|---|---|
| Trying to install Aderyn in a new environment | All methods return status 1 (retirement notice) |
| Using Aderyn CI Action in GitHub workflows | Action archived; CI will fail |
| Treating existing Aderyn as viable for production | Frozen tool — no security patches, no new detectors |
| Running only one static analysis tool | Slither + manual review is current minimum |
| Treating static analysis as audit | Catches ~30-40% of bugs; not sufficient alone |

## Resources

- **Retirement announcement:** https://github.com/Cyfrin/aderyn/releases (aderyn-v0.6.8)
- **Source archive (read-only):** https://github.com/Cyfrin/aderyn
- **Detector list (historical):** https://cyfrin.gitbook.io/cyfrin-docs/project-configuration/list-of-supported-detectors.md
- **Custom detectors (historical):** https://cyfrin.gitbook.io/cyfrin-docs/internals/detectors-quickstart.md
- **Slither analysis (current replacement):** `slither-analysis` skill
- **Invariant testing:** `contract-invariant-testing` skill, `foundry-fuzz-testing` skill
- **Threat model:** `threat-model` skill (CryptoDuels-specific manual review patterns)