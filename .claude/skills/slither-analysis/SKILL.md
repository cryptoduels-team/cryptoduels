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
verified: 2026-05-29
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

> **Status (verified 2026-05-29):** Slither **0.11.5** (16 ene 2026) sigue siendo la última versión estable — no hay 0.12. Trail of Bits mantiene Slither y Medusa como herramientas **complementarias** (static analysis + coverage-guided fuzzing), NO sustitutivas. Siguen activas releases regulares. Python 3.10–3.14 soportado. Solidity **0.8.35** (29 abr 2026) es la última estable (introduce builtin ERC-7201 para base slot de namespaces); 0.8.36 está en nightly builds. CryptoDuels permanece en 0.8.28 — reevaluar al hacer el próximo upgrade de proxy. **OZ v5.5.0 (2026):** `Initializable` y `UUPSUpgradeable` ya no se transpilas en el paquete upgradeable — los aliases actuales serán eliminados en la próxima major. Actualizar imports a `@openzeppelin/contracts/proxy/utils/` directamente.

> **0.11.x highlights:** 0.11.0 (feb 2025) añadió 7 detectores oracle (Pyth, Chronicle, Gelato, Chainlink) + 2 printers (`entry-points`, `cheatcode`) + soporte de transient storage y custom errors en `require`. 0.11.4 (ene 2026) añadió `unindexed-event-address`. 0.11.5 (ene 2026) corrige source mapping Unicode y añade call-stack info a `calls-loop`, `costly-loop`, `delegatecall-loop`, `msg-value-loop`. `slither-action` v0.4.2 (ene 2026) es la versión estable del GitHub Action.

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

# Scope reducido (solo tus contratos)
cd contracts && slither . --exclude-dependencies --include-paths "contracts/" --json slither-output.json

# Auto-fix patches (solo con --json; genera sugerencias de corrección)
cd contracts && slither . --exclude-dependencies --json slither-output.json --generate-patches

# Forzar un detector concreto aunque --exclude-low esté activo
cd contracts && slither . --exclude-low --include-detectors costly-loop
```

---

## Slither-MCP Integration (AI-assisted analysis)

Trail of Bits provides [slither-mcp](https://github.com/trailofbits/slither-mcp), an MCP server that wraps Slither for use with LLMs (Claude Code, Cursor, etc.).

LLMs reciben metadata estructurada del contrato en lugar de depender de `grep`/`read_file`. Cachea en `artifacts/project_facts.json` — consultas posteriores son instantáneas. Reduce token usage y mejora precisión de análisis.

### Setup

```bash
# Claude Code (recomendado)
claude mcp add --transport stdio --scope user slither -- uvx --from git+https://github.com/trailofbits/slither-mcp slither-mcp

# Manual (mcp.json / Cursor)
# { "mcpServers": { "slither": { "command": "uvx", "args": ["slither-mcp", "--project-path", "./contracts"] } } }
```

### Key MCP tools exposed (13 total)

| Tool | What it does |
|------|-------------|
| `list_contracts` | Filtra contratos por tipo (concrete, abstract, interface, library) o patrón de ruta |
| `get_contract` | Metadata completa: funciones, herencia, flags |
| `get_contract_source` | Código fuente completo del archivo `.sol` del contrato |
| `get_function_source` | Código fuente de una función específica con números de línea |
| `get_inherited_contracts` | Árbol de contratos base (ancestros) |
| `get_derived_contracts` | Árbol recursivo de contratos que heredan de un contrato |
| `find_function_implementations` | Localiza implementaciones por firma de función |
| `get_callers` | Quién llama a una función — trazado de call graph sin `grep` |
| `get_called_functions` | Qué funciones llama una función (análisis outbound) |
| `list_detectors` | Metadata de detectores: nombre, descripción, impacto, confianza |
| `run_detectors` | Resultados cacheados; filtra por nombre, impacto o confianza |
| *(+2 adicionales)* | Cobertura de state variables y metadata extra — ver repo |

**License note:** slither-mcp es AGPLv3. Trail of Bits ofrece dual licensing para uso comercial (apps web/SaaS sin publicar el código fuente). Activamente mantenido (último commit: may 2026).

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

> **Referencia oficial:** OpenZeppelin mantiene su propio [`slither.config.json`](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/slither.config.json) — úsalo como base para suprimir falsos positivos conocidos en sus contracts upgradeable.

> **Hardhat 3 gotcha (verificado 2026-05-01):** crytic-compile aún no anuncia soporte oficial para Hardhat 3. Si Slither falla la auto-detección del framework, fuerza con `crytic-compile . --compile-force-framework hardhat` o pasa `--hardhat-cache-directory cache --hardhat-artifacts-directory artifacts` en la config. Issue tracker: [crytic/crytic-compile](https://github.com/crytic/crytic-compile).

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
| `suicidal` | Unprotected `selfdestruct` | Not applicable on Ronin (disabled), but flag anyway |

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
| `unused-import` | Solidity imports declared but never used (added 0.10.2) — **nota:** ignora `filter_paths`, puede fallar en `lib/` aunque esté excluido ([#2415](https://github.com/crytic/slither/issues/2415)) | Limpiar imports en resolvers y vault antes de audit |
| `dead-code` | Unreachable functions | May indicate unused game resolvers |
| `costly-loop` | Expensive operations in loops (informational) | Tier iteration, player lists — use cached length |
| `unindexed-event-address` | Address params in events not indexed (added 0.11.4) | All player/operator addresses in events should be indexed for efficient filtering |

### Oracle Detectors (0.11.0) — Not Applicable to Current Stack

CryptoDuels usa Ronin VRF — los 7 detectores de Pyth, Chronicle, Gelato, Chainlink y Optimism no se activan. Monitorizar si se añade integración externa de oracle. Los detectores son: `pyth-deprecated-functions`, `pyth-unchecked-confidence`, `pyth-unchecked-publishtime`, `chronicle-unchecked-price`, `gelato-unprotected-randomness`, `chainlink-feed-registry`, `optimism-deprecation`.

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
| `shadowing-state` on `__gap` (OZ v5.x) | `OwnableUpgradeable.__gap` shadows `ContextUpgradeable.__gap` — falso positivo conocido del paquete upgradeable | `--exclude-dependencies` |

**Real risk (not false positive):** UUPS "bricking" — if an upgrade removes `upgradeTo`, proxy becomes permanently immutable. Only `slither-check-upgradeability` + manual review catches this.

**OZ v5.5.0 import change:** `Initializable` y `UUPSUpgradeable` ya no se transpilas. Si importas desde `@openzeppelin/contracts-upgradeable/proxy/utils/`, los aliases actualmente funcionan pero serán eliminados en la próxima major. Migrar a `@openzeppelin/contracts/proxy/utils/`. Slither puede reportar paths duplicados si ambos aliases coexisten en `node_modules` — usar `--exclude-dependencies` resuelve el ruido.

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

### Versioned Initializers (lección del Ronin Bridge hack — ago 2024)

Patrón de riesgo: un upgrade define `initializeV3` e `initializeV4` pero solo llama a `initializeV4`. El estado crítico de `initializeV3` queda a cero. **Coste real: $12M en el bridge de Ronin (ago 2024).**

```bash
cd contracts && slither-check-upgradeability . CryptoDuelsVault --new-contract-name CryptoDuelsVaultV2
```

Detecta: `became-constant`, `function-id-collision`, `order-vars-contracts`, `variables-initialized`, `check-initialization`. Ver detalles completos → `references/upgrade-security.md`.

**Regla**: si defines `initializeVN()`, verifica manualmente que es llamada en el script de deploy. Slither detecta que existe pero no que sea llamada en el tx de upgrade.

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

### Basic workflow step (slither-action v0.4.2 — stable, ene 2026)

`slither-action` v0.4.2 is the latest stable release (2026-01-16). Key change: requires Python 3.10+ (aligned with Slither 0.11.5).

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

**Note:** SARIF upload requires the repository to be public or have GitHub Advanced Security enabled.

### Opciones adicionales de slither-action

```yaml
# Pin de versión + plugins externos (v0.4.2+)
- uses: crytic/slither-action@v0.4.2
  with:
    target: contracts/
    slither-version: "0.11.5"           # pin para reproducibilidad
    slither-args: --exclude-dependencies --json slither-output.json
    fail-on: high
    slither-plugins: .github/slither-plugins.txt  # requirements file con plugins
```

Añade `github-actions` a Dependabot para recibir updates de la action automáticamente.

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

OWASP SC Top 10 2026 introduced **Proxy & Upgradeability Vulnerabilities (SC10)** as a brand-new category. CryptoDuels uses UUPS proxies, making this directly relevant.

### SC10 attack vectors to verify with Slither

| Attack Vector | Slither Coverage | Manual Check Needed |
|--------------|-----------------|-------------------|
| Unprotected `initialize()` | `unprotected-upgrade` detector | Verify `initializer` modifier present |
| Storage slot collisions | `slither-check-upgradeability` | Compare storage layouts between versions |
| Weak upgrade access control | `unprotected-upgrade` detector | Verify `_authorizeUpgrade` has `onlyOwner` |
| Reinitializable state | Partial (flags missing `initializer`) | Verify `_disableInitializers()` in constructor |

### Key OWASP SC 2026 shifts

- Reentrancy dropped from #2 to #8 — still important but defenses (CEI, ReentrancyGuard) are well-understood
- Business Logic Vulnerabilities at #2 — Slither cannot catch these; manual review required for duel lifecycle
- Proxy bugs now have their own category — driven by 2025 incidents where upgrade mechanism was the attack vector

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

# List all available detectors (90+ as of 0.11.5)
slither --list-detectors

# List all available printers
slither --list-printers

# Install/update (prefer uv for speed)
uv pip install --upgrade slither-analyzer
# or: pip3 install --upgrade slither-analyzer
```
