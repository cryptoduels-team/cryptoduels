# Aderyn vs Slither Comparison

> **NOTE:** Aderyn has been **RETIRED** (2026-11-13). This document is preserved
> as historical reference. See `SKILL.md` for the current recommended workflow.

## Tool Profiles

| Aspect | Aderyn | Slither |
|---|---|---|
| Language | Rust | Python |
| AST Engine | Custom Rust AST (Nyth) | Slither IR (SSA) |
| License | GPL-3.0 | AGPL-3.0 |
| Stars | ~790 (Aug 2026) — **RETIRED** | ~10,000+ |
| Detectors | 100+ (fewer mature) | 80+ (mature) |
| Install | **ALL METHODS BROKEN** — retirement notice + exit 1 | pip (still works) |
| Output | .md, .json, .sarif | .md, .json, .sarif |

## Complementary Coverage

### Aderyn Catches Best
- Centralization risk patterns (dedicated detector)
- Missing event emissions (`state-change-without-event`)
- Weak randomness (comprehensive detection)
- Unprotected initializers (UUPS proxy safety)
- ERC20/ERC721 interface compliance
- SARIF output (native, for GitHub Code Scanning)
- MCP server for AI-assisted triage

### Slither Catches Best
- Complex reentrancy paths (taint analysis)
- Storage layout conflicts in proxy upgrades
- User input taint tracking
- Deeper call-graph / cross-function reasoning
- Vyper contracts (Aderyn is Solidity-only)
- More customizable (Python API)

## When to Use Each

> Aderyn is retired. Use Slither alone or with Foundry/Echidna.

```
Pre-commit check:          slither --filter high (fast)
Full security review:      Slither + Foundry fuzzing
Before audit:              Slither + Echidna/Medusa + manual review
Quick dependency check:    Slither (pip install, no build needed)
AI-assisted triage:        Slither MCP (Serena integration)
CI/CD integration:         Slither in CI (see slither-analysis skill)
```

## Honest Assessment (2026-11-17)

Aderyn was retired on 2026-11-13 by Cyfrin. The tool is frozen — no new
validators, no security patches. CryptoDuels' current static analysis workflow
is **Slither 0.11.6 alone** (primary) + **Foundry/Echidna/Medusa** (invariants)
+ **manual review** (centralization/domain patterns).

A 2025 Kleros benchmark gave both tools a 'D' grade on a 5-vulnerability
test suite: Slither found 2/5, Aderyn found 1/5. Industry consensus:
neither tool alone is sufficient. Running 2+ engines was the old standard;
the new standard is **Slither + property/invariant testing + manual review**.

## Coverage Gap Analysis

| Capability | Aderyn (was) | Current Coverage | Gap? |
|---|---|---|---|
| Centralization-risk detector | ✅ Dedicated | ⚠️ Manual review only | Partial |
| Semantic state-var ordering | ✅ viaIR-aware | ⚠️ Slither storage layout only | Partial |
| Auditor mode output | ✅ Structured helpers | ⚠️ Manual audit checklists | Partial |
| Reentrancy analysis | ❌ | ✅ Slither taint analysis | None |
| Storage layout check | ❌ | ✅ Slither proxy tools | None |
| ERC compliance | ✅ | ✅ Slither detector | None |
| Event detection | ✅ | ✅ Slither `no-events` | None |
| Custom detectors | ✅ Rust Nyth | ✅ Slither Python API | None |

The centralization-risk detector was Aderyn's unique value. Without it,
the team must manually verify operator scope, pausable exemptions, and
upgrade authority — patterns documented in the `threat-model` skill.

## Configuration Comparison

| Feature | Aderyn | Slither |
|---|---|---|
| Config file | `aderyn.toml` (schema v1) | `slither.config.json` |
| Exclude detectors | `[detectors] exclude = [...]` | `--detector-exclusions` |
| Include paths | `-i path/to/` | `--exclude-low` + path args |
| Exclude paths | `-x test,mocks/` | `--exclude-*` flags |
| Custom detectors | Rust + Nyth framework | Python API |
| Report formats | .md, .json, .sarif | .md, .json, .sarif, .dot |
