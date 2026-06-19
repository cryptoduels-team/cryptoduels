---
name: slither-analysis
description: >-
  Run and interpret Slither 0.11.x static analysis on CryptoDuels Solidity contracts.
  Covers: detector configuration, false positive handling for UUPS proxies + OZ v5,
  Ronin-specific patterns, triage of findings by severity, slither-mcp integration,
  OWASP SC Top 10:2026 alignment.
triggers:
  - slither
  - static analysis
  - security scan solidity
  - vulnerability scan contracts
  - slither-mcp
verified: 2026-06-18
auto_invoke:
  - "run slither on contracts"
  - "static analysis solidity"
  - "security scan smart contracts"
  - "triage slither findings"
  - "slither mcp analysis"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
scope: contracts
---

# Slither Analysis for CryptoDuels

> Static analysis is the first line of defense. Run Slither early, run it often, but know what to trust and what to ignore.

> **Status (verified 2026-06-18):** Slither **0.11.5** (16 ene 2026) sigue siendo la última versión estable — no hay 0.12. Trail of Bits mantiene Slither y Medusa como herramientas **complementarias** (static analysis + coverage-guided fuzzing), NO sustitutivas. Siguen activas releases regulares. Python 3.10–3.14 soportado.

> **slither-mcp v2.3.2** (3 feb 2026) es la última versión del MCP server — añade `SlitherMCPClient` typed Python client con helpers para pydantic-ai, y opt-out metrics. También existe [remix-project-org/slither-mcp](https://github.com/remix-project-org/slither-mcp) (TypeScript, Docker) como alternativa para Remix IDE integration.

> **0.11.x highlights:** 0.11.0 — 7 detectores oracle + `entry-points`/`cheatcode` printers + transient storage. 0.11.4 — `unindexed-event-address`. 0.11.5 — source mapping Unicode + call-stack info en loops. `slither-action` v0.4.2 (ene 2026).

## Prerequisites

- **Python 3.10+** instalado (requerido desde Slither 0.11.5; soporte oficial hasta Python 3.14)
- **slither-analyzer 0.11.5+** instalado: `pip3 install slither-analyzer` (o `uv tool install slither-analyzer` — preferido)
- **solc 0.8.28** seleccionado: `solc-select install 0.8.28 && solc-select use 0.8.28`
- Contratos compilan limpios: `cd contracts && npx hardhat compile` debe pasar antes de Slither
- **Nota:** Solidity 0.8.28 tiene bug conocido (0.8.28–0.8.33) con el pipeline IR al limpiar variables persistentes y transient storage del mismo tipo — Slither 0.11.0+ soporta análisis de transient storage

---

## When to Run

| Trigger | Why |
|---------|-----|
| Before every PR that touches `.sol` files | Catch regressions before review |
| After UUPS upgrade implementation | Verify storage layout compatibility, no unprotected upgrade paths |
| Before testnet deploy (Saigon) | Last automated gate before on-chain code |
| Before mainnet deploy | Mandatory — no exceptions |
| After adding new game resolver | New VRF callback paths may introduce reentrancy |
| After modifying fee logic | Arithmetic issues, rounding, overflow |

---

## Running Slither

### Basic run (all detectors)

```bash
cd contracts && slither .
```

### With specific detectors (focused scan)

```bash
cd contracts && slither . --detect reentrancy-eth,reentrancy-no-eth,unprotected-upgrade,arbitrary-send-erc20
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

### JSON output for CI or structured review

```bash
cd contracts && slither . --json slither-output.json
```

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

Trail of Bits provides [slither-mcp](https://github.com/trailofbits/slither-mcp) (v2.3.2, feb 2026), an MCP server that wraps Slither for use with LLMs (Claude Code, Cursor, etc.).

**Alternative:** [remix-project-org/slither-mcp](https://github.com/remix-project-org/slither-mcp) — TypeScript/Docker version for Remix IDE integration. Also [mariano-aguero/solidity-audit-mcp](https://github.com/mariano-aguero/solidity-audit-mcp) unifies Slither + Aderyn + Slang in one MCP server.

### Why use it

- LLMs get structured contract metadata instead of raw `grep`/`read_file`
- Caches analysis to `artifacts/project_facts.json` — fast subsequent queries
- Query inheritance hierarchies, function callers, and detector results programmatically
- Reduces token usage and improves analysis accuracy
- **v2.3.2:** Typed Python client (`SlitherMCPClient`) with pydantic-ai agent integration helpers, opt-out metrics

### Setup

```json
// .claude/mcp.json or equivalent MCP config
{
  "mcpServers": {
    "slither": {
      "command": "uvx",
      "args": ["slither-mcp", "--project-path", "./contracts"]
    }
  }
}
```

### Key MCP tools exposed

| Tool | What it does |
|------|-------------|
| `get_contracts` | List all contracts with metadata (abstract, interface, library flags) |
| `get_function` | Source code + details of a specific function |
| `find_implementations` | Locate implementations by function signature |
| `run_detectors` | Run Slither detectors with severity/impact filtering |
| `get_inheritance` | Inheritance hierarchy for UUPS chain verification |
| `get_contract_info` | Detailed info about specific contracts |
| `list_functions` | List all functions in a contract |
| `function_callees` | Find callees of a function |

**License note:** slither-mcp is AGPLv3. Trail of Bits offers dual licensing for commercial use.

---

## Configuration File

Create `contracts/slither.config.json` for reproducible runs:

```json
{
  "filter_paths": [
    "node_modules",
    "lib",
    "@openzeppelin"
  ],
  "exclude_dependencies": true,
  "detectors_to_exclude": [
    "pragma",
    "solc-version"
  ],
  "solc_remaps": [
    "@openzeppelin/=node_modules/@openzeppelin/"
  ]
}
```

With config in place, simply run:

```bash
cd contracts && slither .
```

Slither auto-reads `slither.config.json` from the working directory.

> **Advanced config (0.11.x):** `triage_database`, `generate_patches`, `codex` flags, `include_paths`, `fail_on`, `show_ignored_findings`.

> **SARIF:** `slither . --sarif results.sarif` para GitHub Code Scanning. Patches: `--json results.json --generate-patches`.

> **Referencia:** OZ tiene su [`slither.config.json`](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/slither.config.json) — úsalo como base.

> **Hardhat 3 gotcha:** crytic-compile aún no soporta oficialmente Hardhat 3. Si Slither falla, fuerza con `crytic-compile . --compile-force-framework hardhat` o pasa `--hardhat-cache-directory cache --hardhat-artifacts-directory artifacts`. Issue: [crytic/crytic-compile](https://github.com/crytic/crytic-compile).

---

## Critical Detectors for CryptoDuels

### High Severity — Must Fix Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `reentrancy-eth` | Reentrancy on ETH/token transfers | `withdraw()`, `cancelDuel()` — external calls before state updates |
| `reentrancy-no-eth` | Reentrancy without ETH transfers | State changes in `_fulfillRandomSeed` VRF callback |
| `unprotected-upgrade` | UUPS upgrade callable by anyone | Our UUPS proxy pattern — `_authorizeUpgrade` must have `onlyOwner` |
| `arbitrary-send-erc20` | Unauthorized `transferFrom` calls | USDC handling — `msg.sender` must be validated as `from` |
| `unchecked-transfer` | Transfer return value not checked | SafeERC20 mitigates, but verify all USDC calls use it |
| `controlled-delegatecall` | User-controlled `delegatecall` target | UUPS proxy — OZ implementation is safe, custom code is not |
| `arbitrary-send-eth` | Unprotected ETH sends | VRF fee refunds, operator withdrawals |

### Medium Severity — Evaluate Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `reentrancy-benign` | Reentrancy with no harmful effect | May still indicate CEI pattern violations |
| `reentrancy-balance` | Reentrancy where balance is read before external call, then rechecked with stale value | USDC balance reads before/after transfers — verify CEI |
| `tx-origin` | `tx.origin` used for auth | Must never appear — use `msg.sender` only |
| `locked-ether` | ETH stuck in contract with no withdraw | VRF fee handling — contract receives ETH for VRF `msg.value` |
| `erc20-interface` | Non-standard ERC20 interface | USDC interaction — we depend on standard interface |
| `domain-separator-collision` | EIP-712 domain collision | Permit/approval flows if added later |
| `divide-before-multiply` | Precision loss from integer division | Fee calculation: `fee = (2 * entryAmount * feeBps) / 10000` — order matters |
| `unused-return` | Return value of external call ignored | All USDC transfer results must be captured |
| `costly-loop` | Expensive operations (storage writes) inside loops — may cause out-of-gas | Tier iteration, player lists — use cached length; 0.11.5 adds call-stack trace to output |

### Low / Informational — Review but Rarely Block

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `naming-convention` | Non-standard naming | `__gap` storage gaps are intentional — false positive |
| `missing-zero-check` | No zero-address validation on params | We use `initialize()` not constructor — different pattern |
| `reentrancy-events` | Events emitted after external calls | May indicate CEI violation, usually benign |
| `too-many-digits` | Large numeric literals | Tier amounts in wei — expected, not a bug |
| `dead-code` | Unreachable functions | May indicate unused game resolvers |
| `unindexed-event-address` | Address params in events not indexed (added 0.11.4) | All player/operator addresses in events should be indexed for efficient filtering |

### Oracle Detectors (0.11.0) — Not Applicable to Current Stack

CryptoDuels uses Ronin VRF — these do not fire. Monitor if Chainlink/Gelato added later.

| Detector | Severity | Context |
|----------|----------|---------|
| `pyth-deprecated-functions` | Medium | Pyth deprecated API usage |
| `pyth-unchecked-confidence` | Medium | Pyth price confidence not verified |
| `pyth-unchecked-publishtime` | Medium | Pyth `publishTime` not verified |
| `chronicle-unchecked-price` | Medium | Chronicle price returned unvalidated |
| `gelato-unprotected-randomness` | Medium | `_requestRandomness` in unprotected function |
| `chainlink-feed-registry` | Low | Registry only available on Ethereum mainnet |
| `optimism-deprecation` | Info | Deprecated Optimism predeploys — not on Ronin |

---

## False Positives to Expect

CryptoDuels uses UUPS proxies with OpenZeppelin v5, which triggers several known false positives. Full details → `references/false-positives-uups.md`.

**Summary of common false positives:**

| Finding | Why | Fix |
|---------|-----|-----|
| `unprotected-upgradeable-contract` on OZ internals | Slither detects "Proxy" in name, doesn't trace `onlyProxy` + `_authorizeUpgrade` | `--exclude-dependencies` |
| `controlled-delegatecall` on ERC1967 | Standard UUPS mechanism — target validated via `_authorizeUpgrade` | `--exclude-dependencies` |
| `pragma` version warnings | We pin `0.8.28` — Slither sometimes misreads fixed versions | `--exclude pragma` |
| `naming-convention` on `__gap` | OZ storage gap convention — intentional | `--exclude naming-convention` |
| `missing-zero-check` on initializer params | `initialize()` pattern differs from constructors | Evaluate case-by-case |

**Real risk (not false positive):** UUPS "bricking" — if an upgrade removes `upgradeTo`, proxy becomes permanently immutable. Only `slither-check-upgradeability` + manual review catches this. Full upgradeability check matrix → `references/false-positives-uups.md#upgradeability-checks`.

---

## Interpreting Results

### Severity Triage Matrix

| Slither Severity | Action | Timeline |
|------------------|--------|----------|
| **High** (red) | Fix immediately. Block deploy and PR merge. | Before next commit |
| **Medium** (orange) | Fix before merge. May be false positive for proxy patterns — verify manually. | Before PR approval |
| **Low** (yellow) | Review in triage. Usually false positives or style issues. | Same sprint |
| **Informational** (blue) | Acknowledge. Document if intentional. | Backlog |
| **Optimization** (green) | Consider if gas savings are significant. | Optional |

### Triage Workflow

1. Run Slither with `--exclude-dependencies` to filter OZ noise
2. Review HIGH findings first — these are almost always real for custom code
3. For MEDIUM: cross-reference with the false positives list above
4. For each finding: confirm whether it's in OUR code or inherited from OZ
5. Document suppressed findings with reason in PR description
6. If a HIGH finding is genuinely a false positive, add a `// slither-disable-next-line <detector>` comment with justification

### Inline Suppression (use sparingly)

```solidity
// slither-disable-next-line reentrancy-eth — CEI pattern verified, SafeERC20 used
function withdraw(uint256 amount) external nonReentrant {
    // ...
}
```

**Rule:** Every inline suppression MUST have a comment explaining why.

---

## CryptoDuels-Specific Checks

Beyond Slither's built-in detectors, manually verify these CryptoDuels invariants after each run:

### Duel Lifecycle

- [ ] `inDuel` mapping is checked in `createDuel()` — prevents double-duel
- [ ] `duel.status == ACTIVE` verified in `_fulfillRandomSeed` — handles late VRF callbacks
- [ ] `duel.status` transitions are monotonic: `PENDING → ACTIVE → RESOLVED` or `PENDING → CANCELLED`

### CEI Pattern in VRF Callback

- [ ] `_fulfillRandomSeed` updates state BEFORE any external calls
- [ ] No token transfers inside the VRF callback itself (credits only, withdraw separate)
- [ ] Winner credit is an internal balance update, not an external transfer

### Fee Calculation

- [ ] Formula matches spec: `fee = (2 * entryAmount * feeBps) / 10000`
- [ ] Multiplication happens BEFORE division (no precision loss)
- [ ] `feeBps` is bounded (e.g., max 1000 = 10%)
- [ ] Fee collected equals `pot - winnerPayout` (no rounding dust leaks)

### Access Control

- [ ] `withdraw()` has `nonReentrant` modifier
- [ ] `cancelDuel()` has `nonReentrant` modifier
- [ ] `withdraw()` and `cancelDuel()` are NEVER pausable (funds must always be recoverable)
- [ ] `_authorizeUpgrade` restricted to `onlyOwner`
- [ ] Operator role is separate from owner role

### USDC Safety

- [ ] ALL USDC interactions use `SafeERC20` (`safeTransfer`, `safeTransferFrom`)
- [ ] No raw `.transfer()` or `.transferFrom()` on USDC
- [ ] Approval amounts are exact (no unlimited approval from contract side)

### Ronin-Specific

- [ ] No `selfdestruct` anywhere in custom code
- [ ] VRF fee sent via `msg.value` (not subscription)
- [ ] `_fulfillRandomSeed(bytes32, uint256)` signature matches Ronin VRF interface (internal override)
- [ ] No hardcoded gas prices — EIP-1559 is active on Ronin

---

## Anti-Patterns

| Anti-Pattern | Why It's Bad | Do Instead |
|--------------|-------------|------------|
| Running without `--exclude-dependencies` | Floods output with 50+ OZ false positives, real issues get buried | Always use `--exclude-dependencies` for triage |
| Ignoring MEDIUM findings | They may be real for custom code even if common false positives for OZ | Evaluate each MEDIUM finding against your own contracts |
| Using `--exclude-informational --exclude-low` in dev | Hides issues that evolve into HIGH when code changes | Show all severities in dev, filter only in CI summary |
| Bulk `// slither-disable` without justification | Creates audit debt, hides real bugs | Every suppression needs a written reason |
| Running on dirty compilation cache | Stale artifacts cause phantom findings | `npx hardhat clean && npx hardhat compile` before Slither |
| Only running Slither before deploy | Late findings are expensive to fix | Run on every PR that touches `.sol` files |
| Trusting Slither alone for UUPS security | Slither misses storage collision, upgrade compatibility | Complement with `slither-check-upgradeability` and manual review |

---

## Custom Detectors (Advanced)

See `references/custom-detectors.md` for the full Python skeleton (MissingInDuelCheck detector) and registration instructions.

**When to write one:** Enforcing `inDuel` check, CEI in VRF callbacks, `nonReentrant` on USDC transfers, fee formula validation.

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

### SARIF upload for GitHub Code Scanning

```yaml
- name: Upload SARIF
  uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: ${{ steps.slither.outputs.sarif }}
  if: always()
```

**Note:** SARIF upload requires the repository to be public or have GitHub Advanced Security enabled. Auto-fix patches: `--json results.json --generate-patches`.

### Pin Slither version (recommended)

```yaml
- uses: crytic/slither-action@v0.4.2
  with:
    slither-version: "0.11.5"  # Pin for reproducibility
```

### Dependabot for action updates

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "daily"
```

---

## Printers (Supplementary Analysis)

| Printer | Command | Use Case |
|---------|---------|----------|
| `human-summary` | `slither . --print human-summary` | Quick overview of contract complexity |
| `inheritance-graph` | `slither . --print inheritance-graph` | Visualize UUPS inheritance chain |
| `function-summary` | `slither . --print function-summary` | List all functions with visibility/modifiers |
| `vars-and-auth` | `slither . --print vars-and-auth` | Map state variables to functions that modify them |
| `call-graph` | `slither . --print call-graph` | Trace execution flow through VRF callback |
| `entry-points` | `slither . --print entry-points` | List all externally accessible state-changing functions (added 0.11.0) — attack surface mapping before audit |
| `cheatcode` | `slither . --print cheatcode` | Locate Foundry cheatcodes in analyzed code (added 0.11.0) — verify no cheatcodes in production contracts |

---

## OWASP Smart Contract Top 10: 2026 Alignment

OWASP SC Top 10 2026 introduced **Proxy & Upgradeability Vulnerabilities (SC10)** — new category. CryptoDuels uses UUPS proxies.

### SC10 attack vectors to verify with Slither

| Attack Vector | Slither Coverage | Manual Check Needed |
|--------------|-----------------|-------------------|
| Unprotected `initialize()` | `unprotected-upgrade` detector | Verify `initializer` modifier present |
| Storage slot collisions | `slither-check-upgradeability` | Compare storage layouts between versions |
| Weak upgrade access control | `unprotected-upgrade` detector | Verify `_authorizeUpgrade` has `onlyOwner` |
| Reinitializable state | Partial (flags missing `initializer`) | Verify `_disableInitializers()` in constructor |

### Key OWASP SC 2026 shifts

- Reentrancy dropped from #2 to #8 — defenses well-understood
- Business Logic at #2 — Slither cannot catch these; manual review needed for duel lifecycle
- Proxy bugs now have their own category — driven by 2025 incidents

---

## Slither vs. Aderyn vs. Mythril (2026)

Use multiple tools — no single analyzer catches more than 20% of exploitable bugs (IEEE research).

| Dimension | Slither | Aderyn | Mythril |
|-----------|---------|--------|---------|
| Approach | Static analysis (Python) | Static AST traversal (Rust) | Symbolic execution (Python) |
| Speed | Fast (3× faster than Mythril) | Very fast | Slow (minutes per contract) |
| False positives | Low-medium | Higher (verbose) | Low |
| Integer overflow | Not detected | Not detected | Detected |
| Reentrancy | Excellent (6+ detectors) | Partial | Good |
| UUPS / proxy | `slither-check-upgradeability` | Limited | Limited |
| CI integration | Native (`slither-action`) | Manual | Complex setup |
| Bytecode analysis | No | No | Yes (deployed contracts) |
| CryptoDuels fit | **Primary tool** | Supplementary | Pre-audit on critical functions |

> **2026 landscape:** [mariano-aguero/solidity-audit-mcp](https://github.com/mariano-aguero/solidity-audit-mcp) unifies Slither + Aderyn + Slang Parser + Echidna + Halmos in a single MCP server. Consider for future CI integration. Slither remains the industry standard — if you run only one tool, run this one (RedVolt 2026 guide).

**Recommended stack for CryptoDuels:**
1. **Slither** on every PR (`slither-action` in CI)
2. **Aderyn** — supplementary scan; triage its higher FP rate before acting
3. **Mythril** — run on `CryptoDuelsVault` and `GameResolver` before Saigon/mainnet deploy

---

## Quick Reference

```bash
# Full analysis (dev)
cd contracts && slither . --exclude-dependencies

# Focused security scan
cd contracts && slither . --detect reentrancy-eth,reentrancy-no-eth,reentrancy-balance,unprotected-upgrade,arbitrary-send-erc20,unchecked-transfer,controlled-delegatecall,locked-ether,costly-loop,unindexed-event-address

# Pre-deploy check
cd contracts && npx hardhat clean && npx hardhat compile && slither . --exclude-dependencies --json slither-report-$(date +%Y%m%d).json

# UUPS upgrade safety
cd contracts && slither-check-upgradeability . CryptoDuelsVault

# Attack surface mapping (entry-points printer — added 0.11.0)
cd contracts && slither . --print entry-points

# Verify no Foundry cheatcodes in production contracts (cheatcode printer — added 0.11.0)
cd contracts && slither . --print cheatcode

# SARIF export for CI / VS Code
cd contracts && slither . --sarif slither.sarif

# List all available detectors (90+ as of 0.11.5)
slither --list-detectors

# List all available printers
slither --list-printers

# Install/update (prefer uv for speed)
uv pip install --upgrade slither-analyzer
# or: pip3 install --upgrade slither-analyzer
```
