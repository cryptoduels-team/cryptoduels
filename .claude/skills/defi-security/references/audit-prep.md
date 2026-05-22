# Audit Preparation — Deep Dive Reference

Full engagement process, NatSpec templates, audit-ready repo structure, pre-audit self-check tools.
Load this file only when actively preparing for an external audit engagement.

## Audit-Ready Repo Structure

```
contracts/
  src/
    Vault.sol              — production only, no test helpers
    GameResolver.sol
    interfaces/
      IVault.sol
      IGameResolver.sol
  test/
    Vault.test.ts
    GameResolver.test.ts
    invariants/            — Echidna/Foundry invariant tests
  deploy/
    001_deploy_vault.ts
    002_deploy_resolver.ts
  docs/
    SECURITY.md            — invariants, threat model, known risks
    ARCHITECTURE.md        — component diagram, trust boundaries
    THREAT-MODEL.md        — actors, capabilities, attack vectors
  .slither.json            — Slither config (filter false positives)
  hardhat.config.ts
  coverage/                — lcov report generated before engagement
```

Do not include test helpers, mock contracts, or migration scripts in the audit scope.

---

## Pre-Audit Self-Check Tool List

Run these tools and **fix all findings** before contacting audit firms. Auditors who find issues that automated tools would have caught interpret this as low code quality.

| Tool | Type | Command | What it catches |
|---|---|---|---|
| Slither | Static analysis | `slither . --config-file .slither.json` | 80+ vuln classes, reentrancy, access control |
| Mythril | Symbolic execution | `myth analyze src/Vault.sol --solv 0.8.28` | Deep path analysis, integer issues |
| Aderyn | Static analysis (Rust) | `aderyn .` | Low false-positive static analysis |
| solidity-coverage | Coverage | `npx hardhat coverage` | Line/branch coverage report |
| hardhat gas-reporter | Gas | `REPORT_GAS=true npx hardhat test` | Gas baseline for auditors |
| slither-check-upgradeability | UUPS check | `slither-check-upgradeability src/Vault.sol Vault` | Storage collisions, initialize safety |

Install:
```bash
pip install slither-analyzer mythril
cargo install aderyn
```

Count nSLOC:
```bash
find src -name '*.sol' | xargs grep -v '^\s*//' | grep -v '^\s*$' | wc -l
```

---

## Engagement Process (12 steps)

1. **Initial contact** — Send repo link, brief description, scope document, estimated nSLOC
2. **NDA** — Sign NDA before sharing unpublished code
3. **Scope review** — Auditors review docs, estimate time, confirm in/out-of-scope
4. **Quote** — Receive pricing and timeline; negotiate if needed
5. **Letter of Engagement** — Sign LoE, pay deposit (typically 50% upfront)
6. **Code freeze** — Tag the commit hash; no changes to in-scope contracts during audit
7. **Kickoff call** — Walk auditors through architecture, known risks, areas of concern
8. **Weekly syncs** — Answer questions, clarify design intent
9. **Draft report** — Receive preliminary findings (confidential)
10. **Remediation** — Fix findings; see remediation workflow below
11. **Re-review** — Auditors verify fixes; issue final report
12. **Publish** — Share report publicly; required for exchange listings

---

## Per-Finding Remediation Workflow

1. Reproduce using auditor's PoC (or write one)
2. Fix in a dedicated branch — one fix per PR for auditor review clarity
3. Add or update test that covers the fixed path
4. Link PR to finding in the response document
5. Submit fixes to auditors for re-review

Do not batch-fix multiple critical findings in one commit — introduces regression risk.

---

## Manual Review Checklist (17 items)

- [ ] 1. Todos los external/public tienen access control apropiado
- [ ] 2. CEI pattern en todas las funciones con external calls
- [ ] 3. `nonReentrant` en `withdraw()`, `cancelDuel()`, VRF callback
- [ ] 4. `_disableInitializers()` en constructor de implementation
- [ ] 5. `__gap` arrays en todos los contratos base
- [ ] 6. `SafeERC20` para todas las operaciones de token
- [ ] 7. No arithmetic sin checked (o `unchecked` justificado)
- [ ] 8. Custom errors (no require strings)
- [ ] 9. Events emitidos para todos los cambios de estado
- [ ] 10. No hardcoded addresses (excepto USDC y VRF en deploy)
- [ ] 11. `withdraw()` y `cancelDuel()` no pausables
- [ ] 12. Fee wallets inmutables verificadas en `initialize()`
- [ ] 13. Invariante contable: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`
- [ ] 14. VRF callback verifica `duel.status == ACTIVE`
- [ ] 15. Upgrade test: deploy v1, upgrade to v2, verify state preserved
- [ ] 16. No `delegatecall` a direcciones controladas por usuarios (Bybit lesson)
- [ ] 17. No dependencia en `tx.origin == msg.sender` ni `isContract()` (EIP-7702)

---

## CryptoDuels Critical Audit Areas

| Area | Key risks | Location |
|---|---|---|
| USDC escrow accounting | `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` | `Vault.sol` |
| `inDuel` mapping | Double-entry prevention | `Vault.sol` |
| Fee calculation | `fee = (2 × entryAmount × feeBps) / 10000` — rounding, precision | `Vault.sol` |
| VRF callback | Late callback after duel cancelled | `GameResolver.sol` |
| UUPS `_authorizeUpgrade` | Only multisig can upgrade | `Vault.sol` |
| Operator permissions | Operator submits duels but cannot touch balances | `Vault.sol` |
| `withdraw()` pausability | MUST remain callable even when paused | `Vault.sol` |
| `cancelDuel()` pausability | MUST remain callable even when paused | `Vault.sol` |
| `initialize()` race condition | `_disableInitializers()` in constructor | Both contracts |

---

## NatSpec Templates

**Function-level:**
```solidity
/// @notice Deposit USDC into the vault. Caller's balance is credited.
/// @dev Uses exact approval pattern — caller must approve this contract
///      for exactly `amount` before calling. Emits Deposited event.
/// @param amount Amount of USDC (6 decimals) to deposit.
/// @custom:security No reentrancy risk — state updated before transfer.
function deposit(uint256 amount) external nonReentrant whenNotPaused {
```

**Contract-level:**
```solidity
/// @title CryptoDuels Vault
/// @author CryptoDuels Team
/// @notice Escrow contract for USDC deposits, duel entries, and withdrawals.
/// @dev UUPS upgradeable proxy. Operator role submits duel creation and
///      resolution. VRF callback resolves randomness. Only USDC (6 dec).
/// @custom:security See docs/SECURITY.md for invariants and threat model.
contract Vault is UUPSUpgradeable, AccessControlUpgradeable, ReentrancyGuardUpgradeable {
```

Tags: `@notice` (end-user), `@dev` (developer detail), `@param`, `@return`, `@inheritdoc`, `@custom:security`

---

## Anti-Patterns

| Anti-pattern | Why it's a problem |
|---|---|
| No NatSpec on public functions | Auditors cannot distinguish intent from implementation |
| Auditing unfinished code | Findings become stale before they're fixed |
| No test suite | Auditors spend time validating basics |
| `require` strings instead of custom errors | Signals outdated codebase |
| Deploying before remediation | Critical/High findings = users still at risk |
| Ignoring Informational findings | Often signal architectural weaknesses |
| Publishing partial audit (cherry-picked) | Destroys trust; auditors often prohibit this |
| Single EOA as upgrade admin | Key compromise = instant contract takeover |
| Skipping re-review after fixes | Fixes can introduce new bugs |
| No code freeze during audit | Changes invalidate findings |

---

## Audit Firms Pricing 2026 (verificado may 2026)

Pricing actualizado para scope ~520 nSLOC (Vault + GameResolver):

| Firm | Modelo | Pricing 2026 | Best for | Notas |
|---|---|---|---|---|
| **Cyfrin** | Private | $20K–$40K | EVM standard patterns | Dev education incluida; clientes: ZKsync, Chainlink, Wormhole, Securitize, Lido, Starknet, Ethena |
| **Sherlock** | Contest | $25K–$60K prize pool | Breadth coverage | 2-3 weeks duration |
| **Code4rena Arenas** | Contest | $20K–$50K prize | Alternativa Sherlock | Rebrand 2025-2026 del modelo C4 contest |
| **Cantina** | Contest/Spear | $15K–$50K | Alternativa nueva 2026 | Spear Audit (manual) o Marketplace contests |
| **Hats Finance** | Continuous bounty | TVL-based | Continuous coverage | Modelo bug bounty + audit competition combinado |
| **OpenZeppelin** | Private | $80K–$180K | Institutional DeFi blue-chips | Solo si raise serio; 700+ Critical/High findings históricos |
| **Trail of Bits** | Private | $2K–$5K/researcher/día (~$30K–$80K) | ZK, cryptographic, research-heavy | Caro para nuestro scope |
| **ChainSecurity** | Private | $40K–$100K | Governance complejo, central banks | Buen second-opinion para high-TVL |
| **Hacken** | Private | $10K–$30K | Budget option | Calidad menor |

### Recomendación CryptoDuels MVP (dual-audit standard 2026)

**Cyfrin private + Sherlock/Code4rena Arenas contest** = ~$45K–$90K total.
- Cyfrin **antes** (deep dive, 2-4 weeks)
- Contest **después** (breadth, 1-2 weeks)
- Bug bounty Immunefi **continuo** post-audit pre-mainnet

Para post-MVP con TVL >$1M: añadir ChainSecurity como second-opinion.

### Industry Trends 2026

- **AI-assisted auditing** estándar — AI flagga business logic patterns que rule-based scanners miss
- **Formal verification** (Certora, Halmos) ahora pre-audit requirement para DeFi protocols
- **Property-based testing + invariants** — Trail of Bits / Cyfrin methodology, ahora estándar
- **$3.35B stolen 2025 / 630+ incidents**, average hack $5.3M (+66% YoY)
- **75% of exploits 2024-2025 = access control flaws** — security debe ser continuo, no checkpoint único
- **Auditor salary 2026**: Trail of Bits/OZ/Halborn senior $200K-$280K, lead/principal $200K-$350K+ (FYI: contexto industria)

---

## Bug Bounty Platform Setup (Post-Audit, Pre-Mainnet)

### Immunefi (Estándar DeFi 2026)

Tier sugerido CryptoDuels (alineado con Immunefi standards 2026):

| Severity | Reward | Trigger Examples |
|---|---|---|
| **Critical** | 10% TVL (cap $50K) | Drain de fondos, bypass auth role-based, congelar `withdraw()`/`cancelDuel()`, bypass invariante contable |
| **High** | $5K–$15K | Acceso indebido a OPERATOR_ROLE, manipulation de fee calculation, escalation de privilegios temporal |
| **Medium** | $1K–$5K | DoS sostenido (rate-limit bypass), griefing duels (1 player bloquea otros), gas griefing significativo |
| **Low** | $250–$1K | Information disclosure, gas griefing menor, race conditions sin impacto financiero |
| **Info** | Swag/recognition | Best practices suggestions, NatSpec issues, gas optimizations |

### Reglas (publicar en SECURITY.md)

- **Scope**: solo `Vault.sol`, `GameResolver.sol`, `interfaces/`. Frontend/backend NO en bug bounty smart-contract — usar bug bounty separado web2 (HackerOne).
- **Out of scope**: OZ contracts (report a OZ), Ronin VRF coordinator (report a Sky Mavis), known issues documentados en SECURITY.md, theoretical findings sin PoC ejecutable en Saigon fork.
- **KYC** obligatorio para payouts > $10K (compliance, OFAC sanctions).
- **Disclosure**: 90 días coordinated disclosure default, payout solo tras patch deployed mainnet.
- **No DoS testing en mainnet** — solo Saigon fork con `anvil --fork-url`.

### Plataformas Alternativas 2026

| Platform | Modelo | Notas |
|---|---|---|
| **Code4rena Arenas** | Contest pre-launch | Buena para "encontrar bugs antes de mainnet"; complementa Immunefi continuo |
| **Cantina** | Spear audits + Marketplace | Más nuevo, growing; flexibilidad escala con TVL |
| **Hats Finance** | Continuous bounty + competitions | Modelo híbrido, atractivo para protocolos sin auditoría tradicional |
| **HackenProof** | Private + public bounties | Alternativa Immunefi para Eastern Europe whitehats |

**No reemplaza Immunefi** — Immunefi sigue siendo el "Schelling point" donde whitehats top buscan first.

### Operational Setup

1. Sign up Immunefi → publicar bug bounty antes de mainnet launch
2. Fundear escrow: $50K USDC en multisig dedicated (separar de Vault funds)
3. Designar triage team: 1 dev senior + 1 security advisor externo
4. SLA respuesta: <48h initial, <7 días triage decision, <30 días patch+payout para Critical
5. Post-mortem público para Critical/High patched (build trust)
