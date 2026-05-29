# 2025-2026 Security Incidents & Developments — Deep Dive

> **Verificado**: 2026-05-29 — Patch 1: Ronin OP Stack post-migración risks (L2Beat); Verus-ETH bridge $11M may-18; AI exploit acceleration (a16z, OZ founder warning); OZ ReentrancyGuardTransient import correction.

Reference for `defi-security` skill. Load only when discussing recent hacks, EIP-7702, Ronin OP Stack security, or AI-assisted exploit acceleration.

## 0. Q1+Q2 2026 Megahacks (NEW)

### Drift Protocol — $285M (1 abril 2026, Solana)

**Atacante**: presunto DPRK (atribución Chainalysis pendiente formal).

**Mecánica del ataque (NO un bug de código)**:
1. **Mar-Apr 2026**: atacantes pasan meses construyendo relación profesional con miembros del Drift Security Council
2. **23-30 marzo**: usan **Solana durable nonces** — feature que permite firmar TXs offline para ejecución ulterior (incluso semanas después)
3. Crean varias "delayed transactions" que en superficie parecen rutinarias (gobierno, params updates) pero contienen instrucciones para **transferir control administrativo** a address attacker-controlled
4. Council members firman sin decodear el contenido completo
5. **1 abril**: atacante ejecuta las TXs pre-firmadas. Whitelist-an token CVT falso como collateral, depositan 500M CVT, retiran $285M en USDC/SOL/ETH reales

**Lessons CryptoDuels** (operator multisig Safe en Ronin):
- **Safe proposals MUST tener expiración corta** (`<24h` en código, propuesta auto-expira)
- **Decode obligatorio offline**: cada signer ejecuta `cast 4byte-decode` del calldata en device aislado, nunca solo confiar en Safe UI
- **Sentry alerta**: si propuesta Safe pendiente >12h sin firmas suficientes → alerta Critical
- **Two-eyes verbal**: antes de firmar, signer A llama a signer B y describe en voz alta qué espera ver en hardware. Si descripción ≠ display → ABORT
- **No "rutinarias"**: NO existe TX rutinaria. Cada upgrade Vault, cada cambio feeBps, cada rotación operator, decode + verbal verification

**Sources**: [Chainalysis lessons](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/) · [Drift post-mortem]

### Step Finance — $27.3M (enero 2026)

El mayor hack de Q1 DeFi-only. **Private key breach** — acceso a clave privada del protocolo. Vector off-chain puro (no bug de contrato). Refuerza que key management sigue siendo el #1 vector real.

**Lesson CryptoDuels**: operator key en hardware wallet + multisig para cualquier función admin. Rate-limit on-chain como segunda defensa si se compromete el operator.

### Truebit — $26.4M (8 enero 2026)

Drenaje de ETH. Causa raíz: acceso no autorizado a infraestructura. Primer hack significativo del año.

### Resolv Labs — $23M (21 marzo 2026)

Private key-targeted attack. $23M pérdidas confirmadas. Tercer incidente Q1 con vector de gestión de claves.

**Patrón Q1 2026**: los tres incidentes más grandes de DeFi-only en Q1 fueron private key / off-chain, NO bugs de smart contracts.

---

### Kelp DAO — $292M (19 abril 2026)

LayerZero bridge drained de rsETH. **Mayor exploit del año**. Demuestra que bridges custodiados siguen siendo el #1 vector de pérdidas DeFi.

**Lesson CryptoDuels**: si añadimos cross-chain deposits post-MVP, NO usar bridges custodiados. Evaluar intent-based bridges (Across, deBridge) con extrema cautela — ver sección Intent-Based Attacks abajo.

### Verus-Ethereum Bridge — ~$11M (18 mayo 2026)

**Causa raíz**: Validation flaw — el bridge liberó activos en Ethereum sin confirmar respaldo válido en el lado Verus. Atacante abusó de la falla para drenar ~$11M.

**Lesson CryptoDuels**: refuerza la decisión de single-chain Ronin. Todo bridge cross-chain tiene superficie de fallo en la verificación de mensajes. Post-MVP: si añadimos cross-chain, auditoría específica del bridge es obligatoria, no opcional.

**Source**: [CCN DeFi Hacks 2026](https://www.ccn.com/education/crypto/defi-hacks-exploits-causes-crypto-stolen-2026/)

---

### THORChain — $10M+ (mayo 2026, sospechado)

Cross-chain swap exploit sospechado. THORChain detuvo operaciones en mayo 2026 tras alerta de investigadores. Cifra definitiva pendiente de post-mortem. Vector probable: cross-chain routing.

**Lesson CryptoDuels**: single-chain Ronin elimina este vector. THORChain es el aviso mensual de que los cross-chain bridges/swaps siguen siendo de alto riesgo.

### Q1-Q2 2026 Stats (DefiLlama, Chainalysis)

> **Nota de scope**: las cifras varían según la fuente por diferencia de alcance (DeFi-only vs crypto total vs through-April).

- **$165M / 35 incidentes** (Q1 2026, DeFi-only — DefiLlama) — descenso vs 2025 por ausencia del mega-hack Bybit
- **$606M+ solo en abril** (30 incidentes — DefiLlama, beincrypto; mes más alto de la historia)
- **$840M+ en 5 meses (enero-mayo 2026)** (crypto total — livebitcoinnews)
- **$905.4M en pérdidas 2025** (smart-contract-involved, base de datos OWASP SC Top 10 2026)
- **$3.4B stolen 2025** (Chainalysis 2026 Crypto Crime Report, crypto total)
- **76% atribuido a North Korea-linked actors** en primeros 4 meses 2026 (up from 64% en 2025)
- **80.5% off-chain vectors** (compromised accounts, supply chain, social engineering)

---

## 0b. Intent-Based / Cross-Chain Attacks (NEW 2026)

### Liquidity Exhaustion Attacks (arXiv feb 2026)

Nueva clase de ataques contra **intent-based bridges** (ERC-7683): Mayan Swift, Across, deBridge, UniswapX, CoW Protocol, Eco.

**Mecánica**:
- Adversario submit secuencia de intents diseñados para **drenar liquidez de solvers temporalmente**
- Honest solvers no pueden participar hasta que se cierre el refund window
- En deBridge (mayor solver profitability): **210 instancias históricas analizadas, $286 mean profit, 80.5% rentables**

**Análisis**: 3.5M cross-chain intents, $9.24B en tokens, jun-nov 2025, 9 blockchains. **No existe single mitigation** que prevenga totalmente sin sacrificar UX intent-based.

**CryptoDuels impact**: NULA mientras single-chain Ronin. Re-evaluar si añadimos cross-chain USDC deposits post-MVP. ERC-7683 NO resuelve verification — depende de Hyperlane/LayerZero/CCIP/Wormhole que sí pueden ser hackeados.

### Cross-Chain Wallet Drain (early 2026)

Coordinated drain attack en múltiples EVM chains. **$107K stolen** en cientos de wallets. Causa probable: token permission abuse o supply-chain wallet/extension. **Lesson**: shared EVM wallet infra = single exploit propaga across chains.

---

## 1. Bybit Hack (February 21, 2025) — $1.4B

The largest cryptocurrency theft in history. Attributed to North Korea's Lazarus Group.

### Attack Flow

1. **Supply chain compromise**: Attackers infiltrated Safe{Wallet}'s development/cloud infrastructure
2. **Malicious JS injection**: Modified Safe UI code hosted on AWS S3 bucket
3. **Transaction manipulation**: When Bybit initiated a routine ETH cold-to-warm transfer via multisig, the malicious JS altered the transaction payload
4. **`delegatecall` exploit**: Replaced legitimate TX with a `delegatecall` to a pre-deployed attacker contract that introduced `sweepETH` and `sweepERC20` functions
5. **Blind signing**: Hardware wallets displayed only the TX hash, not the decoded payload — signers couldn't see the manipulation
6. **UI restoration**: After signing, the malicious JS restored original TX details to hide the attack
7. **Fund drain**: Attacker's contract drained 401,347 ETH (~$1.46B) without needing further multisig approval

### Root Causes

- **Single point of failure in infrastructure**: Safe UI on centralized AWS S3 = single compromise point
- **No independent TX verification**: Signers trusted the UI instead of verifying raw calldata
- **`delegatecall` in wallet contract**: Allowed arbitrary code execution within the wallet's storage context
- **Blind signing on hardware wallets**: Devices couldn't decode the full transaction for human review
- **Routine complacency**: Frequent cold-to-warm transfers became rubber-stamp approvals

### CryptoDuels Lessons

1. **No arbitrary `delegatecall`**: CryptoDuelsVault MUST NOT contain any user-controlled `delegatecall`. Our contracts don't have this — verify during audit.
2. **Multisig operational security**: When using Gnosis Safe for admin/upgrade operations:
   - Always verify raw TX data against expected calldata on a separate device
   - Never blind-sign upgrade or admin transactions
   - Use offline signing devices for cold wallet operations
3. **Monitor `delegatecall` events**: Set up on-chain monitoring for any unexpected `delegatecall` patterns targeting our proxy
4. **Minimize attack surface**: UUPS upgrade function only callable by DEFAULT_ADMIN_ROLE behind multisig + timelock

### Sources
- [Sygnia Investigation](https://www.sygnia.co/blog/sygnia-investigation-bybit-hack/)
- [NCC Group Analysis](https://www.nccgroup.com/research/in-depth-technical-analysis-of-the-bybit-hack/)
- [Certora: Multisig Security Lessons](https://www.certora.com/blog/bybit-hack-multisig-wallet-security)

---

## 2. EIP-7702 Security Implications (Pectra Fork, May 2025)

### What Changed

EIP-7702 allows EOAs (externally owned accounts) to temporarily execute smart contract code via delegation. This was part of the Pectra hard fork on May 21, 2025.

### Broken Assumptions

| Pattern | Status Post-7702 | Risk |
|---------|-----------------|------|
| `tx.origin == msg.sender` | **BROKEN** — EOAs can now trigger contract logic | Access control bypass |
| `isContract(addr)` / `extcodesize` | **BROKEN** — EOAs with delegation have code | Whitelist bypass |
| "EOAs are simple signers" | **FALSE** — EOAs can batch, delegate, execute | Reentrancy vectors |
| Flash loan protections via `tx.origin` | **BROKEN** — delegation allows same-tx execution | Flash loan amplification |

### Real-World Damage (actualizado may 2026)

- **$12M+ drained** via EIP-7702 phishing by Aug 2025
- **90%+ of observed delegations** linked to malicious sweeper contracts (Wintermute)
- $1.54M drained en una sola TX via fake Uniswap delegation (Aug 2025)
- 80-97% of EIP-7702 delegations son sweeper contracts reutilizados
- **2-3M delegations/día** observadas en major EVM chains (2026, arXiv 2512.12174)
- **150K+ authorization events analizadas, 26K addresses, hundreds delegator contracts** — altamente centralizados, dominados por familias criminales

### Attack Vectors Detallados 2026

#### 1. Phishing Tuple Signature (User-Driven)
Usuario interactúa con dApp aparentemente legítima → firma "autorización" que delega su EOA a contrato attacker-controlled → todas las llamadas a su EOA enrutan al sweeper → drena USDC, ERC-20s, NFTs en una TX devastadora.

#### 2. Init Front-Running
Si delegamos a un Smart Contract Account con `init()` no protegido, attacker puede front-run el `init()` y tomar control. **CRÍTICO**: cualquier wallet contract built before EIP-7702 es vulnerable. **Mitigación**: usar `initWithSig` (parámetros firmados por el user, init solo procede con explicit signature).

> "Adoptar un existing smart contract wallet y delegar a él es la acción más peligrosa y likely-to-be-exploited que se puede hacer con EIP-7702."

#### 3. Storage Collision Delegate
Usuario delega a contractA (storage var = `bool`), luego a contractB (storage var = `uint`). El `uint` se interpreta como `bool` → undefined behavior. No es nuestro problema directo (no operamos delegate contracts) pero documentar para usuarios.

#### 4. ERC-4337 Composite Attack
EIP-7702 + ERC-4337 = surface peligrosa. Una vez instalado malicious delegate, cualquier subsequent `UserOperation` que apunte al victim's address (incluso vía router, paymaster pre-verification callback, o batched op) hace que EntryPoint enrute control a attacker code. **Bundlers se transforman en activation carriers**. **Paymasters cubren el gas**, removing economic barrier — attacker puede issue trigger attempts ilimitados a costo casi cero.

#### 5. Chain-Agnostic Replay
EIP-7702 authorization mode permite **replay-like compromises across independent networks**. Una firma 7702 firmada para chain A puede ejecutarse en chain B.

#### 6. Whitelist Bypass
Demostrado: bypass de whitelist usando proxy que un whitelisted address delegó vía EIP-7702. **Devs ya NO pueden asumir** que `tx.origin != msg.sender` garantiza single-entity control.

### CryptoDuels Frontend Detection

```typescript
// apps/web/src/lib/wallet/detect-7702.ts
import { getCode } from 'viem/actions'
import { publicClient } from '@/lib/viem'

export async function detect7702Delegation(eoa: `0x${string}`) {
  const code = await getCode(publicClient, { address: eoa })
  // EIP-7702 stub format: 0xef0100 || delegate_address (23 bytes total)
  if (code?.startsWith('0xef0100')) {
    const delegateAddr = `0x${code.slice(8)}` as `0x${string}`
    return { hasDelegation: true, delegateAddress: delegateAddr }
  }
  return { hasDelegation: false, delegateAddress: null }
}

// Uso en useWallet hook al conectar
const { hasDelegation, delegateAddress } = await detect7702Delegation(address)
if (hasDelegation) {
  // WARNING UI prominente:
  // "Tu wallet tiene una delegación 7702 activa hacia {delegateAddress}.
  //  Si NO la reconoces, retira tus fondos AHORA y revoca la delegación
  //  firmando una nueva authorization a 0x000...000."
  showDelegationWarning(delegateAddress)
}
```

### Mitigaciones Generales

- Implement `initWithSig` en lugar de standard `init` — requiere user-signed init parameters
- Battle-tested contracts + smaller footprint, NO custom 7702 wallets early
- Wallet UX: clear human-readable explanation antes de firmar 7702 tuple
- Protocol-level defenses being proposed (hardfork dependent)

### CryptoDuels Impact Assessment: LOW

Our contracts do NOT use:
- `tx.origin` for access control
- `isContract()` for any security decision
- Any pattern that assumes EOAs cannot execute code

However, be aware when:
- Reviewing third-party libraries or integrations
- Writing frontend wallet interaction code (delegation abuse potential)
- Evaluating future features that might interact with EIP-7702 wallets

### Mitigations (General)

```solidity
// VULNERABLE post-7702:
require(tx.origin == msg.sender, "No contracts");

// SAFE: Use role-based access control instead
function createDuel(...) external onlyRole(OPERATOR_ROLE) { ... }
```

### Sources
- [Halborn: EIP-7702 Security](https://www.halborn.com/blog/post/eip-7702-security-considerations)
- [Fireblocks: Security First Approach](https://www.fireblocks.com/blog/security-first-approach-to-eip-7702)
- [OpenZeppelin: 2025 Rewind](https://www.openzeppelin.com/news/web3-security-auditors-2025-rewind)

---

## 3. Ronin OP Stack — Post-Migration Reality (mayo 2026)

### Estado actual (post 12-may-2026)

Migración completada. EIP-1153 (TSTORE/TLOAD) activo via Ecotone. Block time ~2s. Sin embargo, L2Beat identifica **5 riesgos residuales** que afectan las asunciones de seguridad de CryptoDuels:

### Riesgos Residuales Verificados (L2Beat, mayo 2026)

| Riesgo | Impacto CryptoDuels |
|--------|---------------------|
| **Puente OP Stack canónico vacío** — fondos siguen en Chainlink CCIP TokenPools (abr 2025) + legacy MainchainGateway. Sin plan de migración anunciado. | BAJO directo — nuestro contrato no usa el bridge. Relevante para USDC deposits cross-chain futuro. |
| **Sin proof system permisionless** — un único proposer puede finalizar estado inválido. | MEDIO — si el proposer es malicioso, un estado corrupto podría afectar lectura on-chain de balances. No afecta código del vault. |
| **EigenDA DA risk** — sequencer publica datos en EigenDA v2, pero data roots NO se verifican on-chain contra DACert Verifier. | MEDIO — estado del contrato derivable solo si el sequencer es honesto. Afecta disponibilidad de `withdraw()`/`deposit()` bajo ataque de sequencer. |
| **Upgradeability instantánea sin exit window** — contratos del rollup son actualizables al instante. Los usuarios no tienen ventana para salir antes de un upgrade malicioso. | BAJO en vault USDC (es nuestro contrato, bajo nuestro control), pero afecta confianza L2. |
| **Sequencer failure → 12h delay** — si el sequencer falla, los usuarios pueden forzar inclusión via L1 pero con hasta 12h de espera. | BAJO — `withdraw()` disponible pero con latencia elevada durante outage. |

### Security Model Changes (pre vs post)

| Aspecto | Antes (sidechain) | Después (OP Stack L2, verificado) |
|---------|-------------------|------------------------------------|
| Consenso | DPoS, 22 validadores | Ethereum L1 + optimistic rollup |
| Finalidad | ~3s, inmediata | Optimistic finality + 7-day challenge window |
| Bridge | Custom bridge (hackeado 2022) → Chainlink CCIP (abr 2025) | OP Stack bridge desplegado pero vacío |
| MEV | Mempool limitado | Sequencer-managed |
| Block time | ~3s | ~2s (OP Stack, Ecotone) |
| EIP-1153 | No disponible | **Activo** — `ReentrancyGuardTransient` disponible |

### Action Items Post-Migration (pendientes)

- [x] Verificar VRF coordinator address post-hardfork
- [x] Validar gas model con nuevo OP Stack (EIP-1559 params)
- [ ] Monitorizar si Sky Mavis anuncia migración de liquidez al bridge canónico
- [ ] Re-evaluar finality assumptions en lógica de confirmación de depósitos si TVL crece
- [ ] Comprobar cambios en Chainlink CCIP TokenPools que afecten a USDC disponible

### Sources
- [Ronin Blog: Homecoming](https://roninchain.com/blog/posts/ronins-homecoming-to-ethereum)
- [L2Beat: Ronin Network](https://l2beat.com/scaling/projects/ronin-network)
- [The Block: Ronin L2 Transition](https://www.theblock.co/post/400732/from-hack-to-op-stack-ronin-to-migrate-from-gaming-sidechain-to-ethereum-layer-2-four-years-after-lazarus-attack)
- [CryptoTimes: Migration Live](https://www.cryptotimes.io/2026/05/13/ronin-comes-full-circle-with-ethereum-layer-2-migration/)

---

## 4. 2025-2026 DeFi Threat Landscape

### Key Statistics

- **$137M** lost in DeFi exploits in 2026 (Q1, Ethereum ecosystem)
- **$1.42B** lost across 149 incidents in 2024
- **80.5%** of stolen funds came from off-chain vectors (2024-2025)
- **55.6%** of all incidents were compromised accounts (not smart contract bugs)
- Flash loan attacks: **83.3%** of eligible exploits in 2024

### Shift to Off-Chain Attacks

The biggest shift in 2025-2026: smart contract bugs are no longer the #1 vector. Off-chain attacks (compromised keys, supply chain, UI manipulation) now dominate. This means:

1. **Operational security** is as critical as code security
2. **Infrastructure hardening** (CI/CD, deployment pipeline, hosting)
3. **Key management** (multisig, hardware wallets, operational procedures)
4. **Dependency management** (pinned versions, SBOM, audit trail)

### AI in Security Tooling — 2026 Threat Escalation

**Dual-use**: la misma IA que ayuda a los defensores está acelerando los atacantes.

**Datos verificados (a16z + Cecuro + Mandiant, 2026)**:
- a16z: agentes AI detectan vulnerabilidades en **100% de 20 exploits reales** analizados (sin conocimiento previo de DeFi). Coste: **~$1.22 en tokens** por scan exhaustivo.
- >50% de exploits de 2025 (ejecutados por humanos) son replicables autónomamente por AI actual.
- Mandiant M-Trends 2026: **28.3% de CVEs explotados dentro de las 24h** tras disclosure.
- Google GTIG: detectado primer zero-day creado con AI por actor criminal.
- OpenZeppelin co-founder (may 2026): "todo DeFi es inseguro" — la asimetría defensores/atacantes favorece a atacantes cuando AI elimina el coste de búsqueda.
- Cecuro: domain-specific AI agents 2-3x más eficaces que generic code review en detección de vulnerabilidades DeFi.

**Implicación práctica para CryptoDuels**:
1. Auditoría puntual (snapshot) ya no es suficiente como única defensa
2. Añadir AI-assisted scanning continuo en CI/CD (Slither + Semgrep + herramientas AI como Mithril Security o Cecuro en CI nightly)
3. Proyectos pequeños/nuevos son ahora objetivo **prioritario** (más fáciles que blue-chips auditados)
4. Bug bounty Immunefi es más importante que nunca — whitehats con AI tienen ventaja de detección

**Fuentes**: [a16z research](https://cryptobriefing.com/a16z-ai-agents-defi-security/) · [OZ founder warning](https://www.cryptotimes.io/2026/05/27/all-of-defi-is-unsafe-openzeppelin-founder-sounds-alarm-on-ai-exploits/) · [Security Boulevard: 92% detection](https://securityboulevard.com/2026/03/purpose-built-ai-security-agent-detected-92-of-defi-contracts-vulnerabilities/)

- AI-assisted invariant discovery: automatically identifying protocol rules that must hold
- On-chain monitoring evolving into active defense (auto-pause within 1-2 blocks of attack)
- Formal verification (Certora, Halmos) becoming standard pre-audit requirement

### OpenZeppelin Advisories (2025-2026)

- **GHSA-9rcw-c2f9-2j55** (Jul 2025, Low): `Bytes.lastIndexOf` out-of-bound memory access on empty buffers
- No critical/high advisories affecting CryptoDuels' OZ v5 stack
- OZ completed 900+ audits since 2017; phasing out Defender in favor of open-source tools
- Bug bounty on Immunefi remains active

### Sources
- [Halborn: Top 100 DeFi Hacks 2025](https://www.halborn.com/reports/top-100-defi-hacks-2025)
- [OWASP Smart Contract Top 10](https://owasp.org/www-project-smart-contract-top-10/)
- [OZ Security Advisories](https://github.com/OpenZeppelin/openzeppelin-contracts/security/advisories)
- [OZ 2025 Rewind](https://www.openzeppelin.com/news/web3-security-auditors-2025-rewind)
