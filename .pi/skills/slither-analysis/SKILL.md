---
name: slither-analysis
description: >-
  Run and interpret Slither 0.11.x static analysis on CryptoDuels Solidity contracts.
  Covers: detector configuration, false positive handling for UUPS proxies + OZ v5,
  Ronin-specific patterns, triage of findings by severity, slither-mcp / Serena MCP
  integration, OWASP SC Top 10:2026 alignment, 0.11.6 new detectors and CLI flags.
trigger: "slither, static analysis, security scan solidity, vulnerability scan contracts, slither-mcp"
verified: 2026-11-10
auto_invoke:
  - "run slither on contracts"
  - "static analysis solidity"
  - "security scan smart contracts"
  - "triage slither findings"
  - "slither mcp analysis"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, Task
scope: contracts
---

# Slither Analysis for CryptoDuels

> Static analysis is the first line of defense. Run Slither early, run it often, but know what to trust and what to ignore.

> **Status (verified 2026-11-10):** Slither **0.11.6** (28 jul 2026) — última versión estable (confirmado en PyPI + GitHub releases, 2026-11-10). No releases posteriores. Cambios respecto a 0.11.5:
> - Nuevo detector: **`msg-value-in-nonpayable`** (PR #2923) — detecta `msg.value` en contratos no payable
> - **`unprotected-upgrade`** ahora acepta `onlyDelegateCall` como modifier protegido (PR #3014) — reduce FPs en delegatecall upgrade patterns
> - **C3-linearization** printer para inheritance analysis (PR #2917)
> - Nuevos flags CLI: `--timing` (performance breakdown, PR #2928), `--exclude-location` (oculta file locations, PR #2872), `--warn-unused-ignores` (detecta slither-disable innecesarios, PR #2921), `--fail-high` (devuelve non-zero exit si hay findings de severidad dada), `slither.conf.json` como config alternativa por defecto (PR #3011)
> - FP fixes: dead-code + virtual functions (PR #2951), unused-return + return statement (PR #2950), naming-convention + Yul params (PR #3038), incorrect-modifier + custom-error reverts (PR #3035), divide-before-multiply + variable reassigned (PR #3040)
> - Performance: transitive closure 17-27% más rápido (PR #2932), cache Literal.__str__ (PR #2934), cache Type.__eq__ (PR #2935), cache filename lookups (PR #2936), set for O(1) membership en _explore_functions (PR #2924), cache derived_contracts lookup (PR #2925)
> - JSON output incluye **reference URL** por finding (PR #2910) — útil para parsing de resultados
> - Docker migrado a Ubuntu Noble + uv (PR #2966)
> - Soporte Solidity 0.8.35 erc7201 comptime builtin (PR #3015)
> - Build env vars: `SOLCHT_SOURCE_MAP`, `NO_SOLC_SELECT` (PR #2942)
> - **Serena MCP Server** — config MCP integrado para AI coding tools (PR #2948, PR #2949)
> - Mejoras: `slither-read-storage` soporta constant + immutable (PR #2920), detector's name en upgradeability tool (PR #2942), output a stdout en vez de stderr (PR #2912), enum ranges en echidna printer (PR #2908), call-graph printer mejora sobreloads + top-level functions (PR #2909, PR #2904), `fix: raise exception for malformed disable comments` (PR #2897), `fix: len should gte 2` (PR #2969), fix super call resolution (PR #2958), register_printer multi-compilation-units (PR #3025), fix call classification Yul/Vyper (PR #2938), fix external call Yul/Vyper (PR #2938)
> 
> 0.11.5 (16 ene 2026): `reentrancy-balance` detector, build setuptools→hatchling+uv (rompe `pip install -e .`), removió `codex`, custom storage layout (PR #2863), Python 3.10+ requerido.
> 0.11.4: `unindexed-event-address`, CLZ EVM.
> 0.11.1: call-stack info para loop detectors.
> 0.11.0: 7 detectores oracle + `entry-points`/`cheatcode` printers.

>
> **OpenZeppelin Contracts v5.6.0 (13 jun 2026):** Breaking change relevante para Slither FP. `ERC1967Proxy` y `TransparentUpgradeableProxy` ahora **OBLIGATORIO** inicializar durante construcción — deployment revierte con `ERC1967ProxyUninitialized` si no hay `initialize()` — [OZ v5.6.0 release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.6.0). CryptoDuels usa UUPS (no afecta directamente), pero si se importan contratos que usan ERC1967Proxy directamente, Slither detectará `missing-calls` / `missing-init-modifier` como **reales**, no FPs.

> **slither-mcp v2.3.2** (3 feb 2026) — typed Python client con pydantic-ai helpers. Alternativa: [remix-project-org/slither-mcp](https://github.com/remix-project-org/slither-mcp) (TypeScript/Docker).
> **Serena MCP Server** (jul 2026, PR #2948) — Serena config integrado en Slither 0.11.6 para AI coding tools. [Serena PR #2948](https://github.com/crytic/slither/pull/2948), [PR #2949](https://github.com/crytic/slither/pull/2949).

## Prerequisites

- **Python 3.10+** (requerido desde Slither 0.11.5; soportado hasta 3.14)
- **slither-analyzer 0.11.6+**: `pip3 install slither-analyzer` o `uv tool install slither-analyzer`
- **solc 0.8.28**: `solc-select install 0.8.28 && solc-select use 0.8.28`
- Contratos deben compilar limpios antes de Slither
- Solidity 0.8.28 tiene bug conocido (0.8.28–0.8.33) con IR pipeline en transient storage
- Docker: Ubuntu Noble + uv (0.11.6, PR #2966)

---

## When to Run

| Trigger | Why |
|---------|-----|
| Before every PR touching `.sol` files | Catch regressions before review |
| After UUPS upgrade implementation | Storage layout compatibility, no unprotected upgrade paths |
| Before testnet deploy (Saigon) | Last automated gate before on-chain code |
| Before mainnet deploy | Mandatory — no exceptions |
| After modifying fee logic | Arithmetic issues, rounding, overflow |

---

## Running Slither

### Basic run (all detectors)

```bash
cd contracts && slither .
```

### Focused security scan

```bash
cd contracts && slither . --detect reentrancy-eth,reentrancy-no-eth,reentrancy-balance,msg-value-in-nonpayable,unprotected-upgrade,arbitrary-send-erc20,unchecked-transfer,controlled-delegatecall,locked-ether,costly-loop,unindexed-event-address
```

### Exclude OpenZeppelin false positives

```bash
cd contracts && slither . --exclude-dependencies
```

### Analyze specific paths only

```bash
cd contracts && slither . --include-paths "contracts/Vault.sol,contracts/GameResolver.sol"
```

### Human-readable summary

```bash
cd contracts && slither . --print human-summary
```

### JSON output for CI

```bash
cd contracts && slither . --json slither-output.json
```

> **0.11.6:** Cada finding en el JSON output incluye una campo `reference` con URL a la documentación del detector (PR #2910). Útil para parsing automático y cross-reference con docs.

### Upgradeability check (UUPS-specific)

```bash
cd contracts && slither-check-upgradeability . CryptoDuelsVault --proxy-filename contracts/CryptoDuelsVault.sol
```

### Recommended dev command (daily use)

```bash
cd contracts && slither . --exclude-dependencies --filter-paths "node_modules|lib" --json slither-output.json
```

---

## Slither-MCP Integration (AI-assisted analysis)

[slither-mcp](https://github.com/trailofbits/slither-mcp) wraps Slither for LLMs.

**Why:** Structured contract metadata instead of raw grep, caches analysis, reduces token usage.

### Setup

```json
{
  "mcpServers": {
    "slither": {
      "command": "uvx",
      "args": ["slither-mcp", "--project-path", "./contracts"]
    }
  }
}
```

### Key MCP tools

| Tool | What it does |
|------|-------------|
| `get_contracts` | List all contracts with metadata |
| `get_function` | Source code + details |
| `run_detectors` | Run detectors with severity filtering |
| `get_inheritance` | Inheritance hierarchy for UUPS chain |
| `function_callees` | Find callees of a function |

### Serena MCP Server (0.11.6+)

Slither 0.11.6 incluye **Serena MCP Server** configuration nativa (PR #2948, #2949).
Para usar Serena como servidor MCP:

```json
{
  "mcpServers": {
    "serena": {
      "command": "uvx",
      "args": ["serena", "--project-path", "./contracts"]
    }
  }
}
```

> Serena es la alternativa ligera a slither-mcp — configurado directamente en el repositorio Slither sin dependencias externas de pydantic-ai.

---

## Configuration File

Create `contracts/slither.config.json`:

```json
{
  "filter_paths": ["node_modules", "lib", "@openzeppelin"],
  "exclude_dependencies": true,
  "detectors_to_exclude": ["pragma", "solc-version"],
  "solc_remaps": ["@openzeppelin/=node_modules/@openzeppelin/"]
}
```

> **Advanced config (0.11.x):** `triage_database`, `generate_patches`, `fail_on`, `show_ignored_findings`.
> **Advanced config (0.11.6):** `--fail-high <severity>` para CI gates (PR #3011); `slither.conf.json` como config alternativa por defecto (PR #3011).
> **Note (0.11.5):** `codex` detector REMOVED (PR #2853) — ya no aparece en `--list-detectors`. No lo busques.
> **SARIF:** `slither . --sarif results.sarif` para GitHub Code Scanning.
> **Hardhat 3 support (crytic-compile 0.4.0+):** crytic-compile soporta Hardhat 3 oficialmente desde 0.4.0 (PR #631). Fuerza con `crytic-compile . --compile-force-framework hardhat` si no se auto-detecta.
> **Build migration (0.11.5):** Slither migró de setuptools→hatchling+uv (PR #2849). `pip install -e .` en dev mode rota. Usa `pip install slither-analyzer` o `uv tool install slither-analyzer` para producción.

---

## Critical Detectors for CryptoDuels

### High Severity — Must Fix Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `reentrancy-eth` | Reentrancy on ETH transfers | `withdraw()`, `cancelDuel()` — external calls before state updates |
| `reentrancy-no-eth` | Reentrancy without ETH | State changes in `_fulfillRandomSeed` VRF callback |
| `reentrancy-balance` | Stale balance read before external call (#2919) | USDC balance reads before/after transfers — verify CEI |
| `msg-value-in-nonpayable` | `msg.value` used in nonpayable function (0.11.6, PR #2923) | Detect accidental `msg.value` usage — CryptoDuels VRF fee uses `msg.value` in payable constructor only |
| `unprotected-upgrade` | UUPS upgrade callable by anyone | `_authorizeUpgrade` must have `onlyOwner`; 0.11.6 accepts `onlyDelegateCall` as protected modifier (PR #3014) |
| `arbitrary-send-erc20` | Unauthorized `transferFrom` calls | USDC handling — `msg.sender` must be validated as `from` |
| `unchecked-transfer` | Transfer return value not checked | Verify all USDC calls use SafeERC20 |
| `controlled-delegatecall` | User-controlled `delegatecall` | UUPS proxy — custom code is not safe |
| `custom-storage-layout` | Storage slot collisions on UUPS upgrade (0.11.5) | Compare layouts between upgrade versions — storage collision is BLOCKER |
| `arbitrary-send-eth` | Unprotected ETH sends | VRF fee refunds, operator withdrawals |

### Medium Severity — Evaluate Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `tx-origin` | `tx.origin` used for auth | Must never appear |
| `locked-ether` | ETH stuck with no withdraw | VRF fee handling — contract receives ETH for `msg.value` |
| `divide-before-multiply` | Precision loss from integer division | Fee calculation: `fee = (2 * entryAmount * feeBps) / 10000` |
| `costly-loop` | Expensive ops in loops — may cause out-of-gas | Tier iteration, player lists; 0.11.1+ adds call-stack trace |
| `unindexed-event-address` | Address params in events not indexed (0.11.4) | All player/operator addresses should be indexed |

### Low / Informational — Review but Rarely Block

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `naming-convention` | Non-standard naming | `__gap` storage gaps are intentional — FP |
| `missing-zero-check` | No zero-address validation | `initialize()` pattern differs from constructors |
| `too-many-digits` | Large numeric literals | Tier amounts in wei — expected |
| `dead-code` | Unreachable functions | May indicate unused game resolvers |

---

## False Positives

Full details → `references/false-positives-uups.md`.

| Finding | Why | Fix |
|---------|-----|-----|
| `unprotected-upgradeable-contract` on OZ internals | Slither detects "Proxy" in name, doesn't trace `onlyProxy` + `_authorizeUpgrade` | `--exclude-dependencies` |
| `controlled-delegatecall` on ERC1967 | Standard UUPS mechanism | `--exclude-dependencies` |
| `pragma` version warnings | We pin `0.8.28` — Slither sometimes misreads | `--exclude pragma` |
| `naming-convention` on `__gap` | OZ storage gap convention — intentional | `--exclude naming-convention` |
| `missing-zero-check` on initializer params | `initialize()` pattern differs from constructors | Evaluate case-by-case |

**OZ v5.6.0 — Ya no es FP:** `ERC1967ProxyUninitialized` revert si `initialize()` no se llama. Slither `missing-calls` / `missing-init-modifier` son **reales** para ERC1967Proxy/TransparentUpgradeableProxy, no FPs. CryptoDuels usa UUPS (no afecta), pero importa para cualquier contrato que use ERC1967Proxy directamente — [OZ v5.6.0 release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.6.0).

**Real risk (not FP):** UUPS "bricking" — if an upgrade removes `upgradeTo`, proxy becomes permanently immutable. Only `slither-check-upgradeability` + manual review catches this.

---

## Interpreting Results

### Severity Triage Matrix

| Severity | Action | Timeline |
|----------|--------|----------|
| **High** (red) | Fix immediately. Block deploy and PR merge. | Before next commit |
| **Medium** (orange) | Fix before merge. Verify manually for proxy patterns. | Before PR approval |
| **Low** (yellow) | Review in triage. Usually FPs or style. | Same sprint |
| **Informational** (blue) | Acknowledge. Document if intentional. | Backlog |
| **Optimization** (green) | Consider if gas savings significant. | Optional |

### Triage Workflow

1. Run with `--exclude-dependencies` to filter OZ noise
2. Review HIGH findings first — almost always real for custom code
3. For MEDIUM: cross-reference with false positives list
4. Confirm whether finding is in OUR code or inherited from OZ
5. Document suppressed findings with reason in PR description
6. If HIGH is genuine FP, add `// slither-disable-next-line <detector>` with justification

### Inline Suppression

```solidity
// slither-disable-next-line reentrancy-eth — CEI pattern verified, SafeERC20 used
function withdraw(uint256 amount) external nonReentrant {
    // ...
}
```

**Rule:** Every suppression MUST have a comment explaining why.

---

## CryptoDuels-Specific Checks

### Duel Lifecycle
- [ ] `inDuel` mapping checked in `createDuel()` — prevents double-duel
- [ ] `duel.status == ACTIVE` verified in `_fulfillRandomSeed` — handles late VRF callbacks
- [ ] Status transitions monotic: `PENDING → ACTIVE → RESOLVED` or `PENDING → CANCELLED`

### CEI Pattern in VRF Callback
- [ ] `_fulfillRandomSeed` updates state BEFORE external calls
- [ ] No token transfers inside VRF callback (credits only, withdraw separate)
- [ ] Winner credit is internal balance update, not external transfer

### Fee Calculation
- [ ] Formula: `fee = (2 * entryAmount * feeBps) / 10000`
- [ ] Multiplication BEFORE division (no precision loss)
- [ ] `feeBps` bounded (e.g., max 1000 = 10%)
- [ ] Fee collected equals `pot - winnerPayout`

### Access Control
- [ ] `withdraw()` and `cancelDuel()` have `nonReentrant`
- [ ] NEVER pausable (funds must always be recoverable)
- [ ] `_authorizeUpgrade` restricted to `onlyOwner`

### Ronin-Specific
- [ ] No `selfdestruct` in custom code
- [ ] VRF fee via `msg.value` (not subscription)
- [ ] `_fulfillRandomSeed(bytes32, uint256)` matches Ronin VRF interface
- [ ] No hardcoded gas prices — EIP-1559 active on Ronin

---

## Anti-Patterns

| Anti-Pattern | Why It's Bad | Do Instead |
|--------------|-------------|------------|
| Running without `--exclude-dependencies` | Floods with 50+ OZ FPs | Always use `--exclude-dependencies` |
| Ignoring MEDIUM findings | Real for custom code | Evaluate each against own contracts |
| Bulk `// slither-disable` without justification | Creates audit debt | Every suppression needs written reason |
| Running on dirty compilation cache | Phantom findings | `npx hardhat clean && compile` first |
| Trusting Slither alone for UUPS | Misses storage collision | Complement with `slither-check-upgradeability` |
| Using `pip install -e .` for Slither 0.11.6+ | Build migrated to hatchling+uv (PR #2849); Docker now Ubuntu Noble + uv (PR #2966) | Use `pip install slither-analyzer` or `uv tool install` |

---

## CI Integration (GitHub Actions)

```yaml
- name: Run Slither
  uses: crytic/slither-action@v0.4.2
  with:
    target: contracts/
    slither-args: --exclude-dependencies --json slither-output.json
    fail-on: high
    sarif: slither.sarif
```

> **0.11.6:** `slither-action` soporta `--fail-high` via `fail-on` param. Equivale a `slither . --fail-high high`.

### Pin Slither version

```yaml
- uses: crytic/slither-action@v0.4.2
  with:
    slither-version: "0.11.6"
```

---

## Printers

| Printer | Command | Use Case |
|---------|---------|----------|
| `human-summary` | `slither . --print human-summary` | Contract complexity overview |
| `entry-points` | `slither . --print entry-points` | Attack surface mapping (0.11.0+) |
| `cheatcode` | `slither . --print cheatcode` | Verify no cheatcodes in production (0.11.0+) |
| `c3-linearization` | `slither . --print c3-linearization` | Constructor call order / inheritance chain (0.11.6, PR #2917) |

### 0.11.6 New CLI Flags

| Flag | Purpose | Source |
|------|---------|--------|
| `--timing` | Performance breakdown per detector/phase | PR #2928 |
| `--exclude-location` | Omit file locations from output (compact) | PR #2872 |
| `--warn-unused-ignores` | Warn when `slither-disable` is unnecessary | PR #2921 |
| `--fail-high` | Non-zero exit if findings at or above given severity | PR #3011 |
| `slither.conf.json` | Alternative default config file (replaces slither.conf) | PR #3011 |

### Environment Variables (0.11.6+)

| Variable | Purpose | Source |
|----------|---------|--------|
| `SOLCHT_SOURCE_MAP` | Enable solc source maps output | PR #2942 |
| `NO_SOLC_SELECT` | Skip solc-select, use system solc | PR #2942 |

---

## OWASP SC Top 10:2026 Alignment

SC10 = Proxy & Upgradeability (new in 2026). CryptoDuels uses UUPS.

| Attack Vector | Slither Coverage | Manual Check |
|--------------|-----------------|--------------|
| Unprotected `initialize()` | `unprotected-upgrade` | Verify `initializer` modifier present |
| Storage slot collisions | `custom-storage-layout` + `slither-check-upgradeability` | Compare layouts between versions |
| Weak upgrade access control | `unprotected-upgrade` | Verify `_authorizeUpgrade` has `onlyOwner` |
| Reinitializable state | Partial | Verify `_disableInitializers()` in constructor |

---

## Slither vs. Aderyn vs. Mythril

| Dimension | Slither | Aderyn | Mythril |
|-----------|---------|--------|---------|
| Approach | Static analysis (Python) | Static AST (Rust) | Symbolic execution (Python) |
| Speed | Fast | Very fast | Slow |
| False positives | Low-medium | Higher | Low |
| Reentrancy | Excellent (6+ detectors) | Partial | Good |
| UUPS / proxy | `slither-check-upgradeability` | Limited | Limited |
| CryptoDuels fit | **Primary tool** | Supplementary | Pre-audit critical functions |

**Recommended stack:** 1) Slither on every PR, 2) Aderyn supplementary, 3) Mythril on `CryptoDuelsVault` + `GameResolver` before deploy.

---

## Quick Reference

```bash
# Full analysis (dev)
cd contracts && slither . --exclude-dependencies

# Pre-deploy check
cd contracts && npx hardhat clean && npx hardhat compile && slither . --exclude-dependencies --json slither-report.json

# UUPS upgrade safety
cd contracts && slither-check-upgradeability . CryptoDuelsVault

# SARIF export for CI
cd contracts && slither . --sarif slither.sarif

# List all detectors (codex removed in 0.11.5, multiple new detectors added since 0.11.0)
slither --list-detectors

# Install/update
uv pip install --upgrade slither-analyzer
```

---

## References

- `references/false-positives-uups.md` — Detailed false positive patterns + upgradeability check matrix (17 checks + custom storage layout note)
- `references/custom-detectors.md` — Custom detector skeleton (MissingInDuelCheck) + registration
- `references/rules.yaml` — Verifiable rules consumed by verify-skills
- [Slither releases](https://github.com/crytic/slither/releases) — Version history
- [Slither detector docs](https://github.com/crytic/slither/wiki/Detector-Documentation) — Full detector catalog
- [slither-mcp](https://github.com/trailofbits/slither-mcp) — MCP server for LLM integration
- [OZ slither.config.json](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/slither.config.json) — Reference config
- [Slither 0.11.6 release](https://github.com/crytic/slither/releases/tag/0.11.6) — msg-value-in-nonpayable, C3-linearization printer, --timing/--exclude-location/--warn-unused-ignores, FP fixes, transitive closure perf, Ubuntu Noble Docker, SOLCHT_SOURCE_MAP env vars, Solidity 0.8.35 erc7201 builtin
- [Slither 0.11.5 release](https://github.com/crytic/slither/releases/tag/0.11.5) — Python 3.10+, hatchling build, codex removal, reentrancy-balance, custom storage layout
- [Slither PR #2923](https://github.com/crytic/slither/pull/2923) — msg-value-in-nonpayable detector
- [Slither PR #2917](https://github.com/crytic/slither/pull/2917) — C3-linearization printer
- [Slither PR #3014](https://github.com/crytic/slither/pull/3014) — unprotected-upgrade accepts onlyDelegateCall modifier
- [Slither PR #2928](https://github.com/crytic/slither/pull/2928) — --timing performance breakdown flag
- [Slither PR #2872](https://github.com/crytic/slither/pull/2872) — --exclude-location flag
- [Slither PR #2921](https://github.com/crytic/slither/pull/2921) — --warn-unused-ignores flag
- [Slither PR #2932](https://github.com/crytic/slither/pull/2932) — transitive closure 17-27% performance improvement
- [Slither PR #2966](https://github.com/crytic/slither/pull/2966) — Docker migration: Ubuntu Noble + uv
- [Slither PR #3015](https://github.com/crytic/slither/pull/3015) — Solidity 0.8.35 erc7201 comptime builtin support
- [Slither PR #2942](https://github.com/crytic/slither/pull/2942) — SOLCHT_SOURCE_MAP, NO_SOLC_SELECT env vars
- [Slither PR #2849](https://github.com/crytic/slither/pull/2849) — Build migration setuptools→hatchling+uv (breaks pip install -e .)
- [Slither PR #2853](https://github.com/crytic/slither/pull/2853) — Codex detector removed
- [Slither PR #2863](https://github.com/crytic/slither/pull/2863) — Custom storage layout support (custom-storage-layout detector)
- [Slither PR #2919](https://github.com/crytic/slither/pull/2919) — Reentrancy-balance detector
- [Slither PR #2866](https://github.com/crytic/slither/pull/2866) — Unindexed-event-address detector
- [Slither PR #2950](https://github.com/crytic/slither/pull/2950) — unused-return FP fix + return statement
- [Slither PR #2951](https://github.com/crytic/slither/pull/2951) — dead-code FP fix + virtual functions
- [Slither PR #3038](https://github.com/crytic/slither/pull/3038) — naming-convention FP fix + Yul params
- [Slither PR #3035](https://github.com/crytic/slither/pull/3035) — incorrect-modifier FP fix + custom-error reverts
- [Slither PR #3040](https://github.com/crytic/slither/pull/3040) — divide-before-multiply FP fix + variable reassigned
- [Slither PR #2949](https://github.com/crytic/slither/pull/2949) — Serena MCP optimization
- [Slither PR #2910](https://github.com/crytic/slither/pull/2910) — Reference URL in JSON output
- [Slither PR #2920](https://github.com/crytic/slither/pull/2920) — slither-read-storage constant + immutable support
- [crytic-compile 0.4.0](https://github.com/crytic/crytic-compile/releases/tag/0.4.0) — Hardhat 3 support (PR #631), Sourcify, API changes
- [crytic-compile 0.4.2](https://github.com/crytic/crytic-compile/releases/tag/0.4.2) — Foundry dynamic test linking fix, DevDoc export fix
- [Slither PR #2934](https://github.com/crytic/slither/pull/2934) — Cache Literal.__str__ conversion
- [Slither PR #2935](https://github.com/crytic/slither/pull/2935) — Cache Type.__eq__ methods
- [Slither PR #2936](https://github.com/crytic/slither/pull/2936) — Cache filename lookups in _convert_source_mapping
- [Slither PR #2924](https://github.com/crytic/slither/pull/2924) — O(1) membership en _explore_functions
- [Slither PR #2925](https://github.com/crytic/slither/pull/2925) — Cache derived_contracts lookup
- [Slither PR #2942](https://github.com/crytic/slither/pull/2942) — detector name en upgradeability tool
- [Slither PR #2909](https://github.com/crytic/slither/pull/2909) — call-graph printer overloaded functions
- [Slither PR #2904](https://github.com/crytic/slither/pull/2904) — call-graph printer top-level functions
- [Slither PR #2969](https://github.com/crytic/slither/pull/2969) — fix len gte 2
- [Slither PR #2958](https://github.com/crytic/slither/pull/2958) — super call resolution fix
- [Slither PR #3025](https://github.com/crytic/slither/pull/3025) — register_printer multi compilation units
- [Slither PR #2938](https://github.com/crytic/slither/pull/2938) — external call classification Yul/Vyper
- [Slither PR #2897](https://github.com/crytic/slither/pull/2897) — malformed disable comments exception
- [OZ v5.6.0 release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.6.0) — ERC1967Proxy require initialize() (no longer a FP for Slither)
