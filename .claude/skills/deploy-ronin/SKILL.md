---
name: deploy-ronin
description: >-
  Deployment operations for Ronin blockchain — Saigon testnet and mainnet.
  Pre-deploy checklists, environment setup, post-deploy initialization (setTier, verify config),
  health checks, Sourcify verification, ownership transfer, upgrade deploys, post-L2-hardfork
  gas model, RPC migration (Skynet → third-party/dedicado, límites 100 req/min público),
  soft launch strategy (TVL cap, tier activation), and Ronin Trusted Domain System (TDS) registration.
  Use when deploying contracts, running post-deploy scripts, setting up .env for deploy,
  verifying on Sourcify, transferring ownership, or planning mainnet launch.
  Triggers on deploy, deployment, Saigon, mainnet, Ronin, hardhat deploy, rocketh, rocketh-verify,
  Sourcify, verify, allowlist, post-deploy, setTier, ownership, upgrade, L2, OP Stack, env,
  private key, faucet, gas price, health check, tier configuration, TVL cap, soft launch, TDS, verified domain.
trigger: "cuando deploys contratos, configures .env, verifiques en Sourcify, o hagas post-deploy init"
scope: contracts
auto_invoke:
  - "deploy en Saigon/mainnet"
  - "verificar en Sourcify"
  - "configurar post-deploy (setTier, ownership)"
  - "rocketh-verify"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/deploy/**"
    - "**/.env*"
    - "**/hardhat.config.*"
    - "**/deployments/**"
    - "**/rocketh/**"
  bashPattern:
    - "hardhat deploy"
    - "rocketh-verify"
    - "hardhat sourcify"
  priority: 85
---

## Context Economy

> **Lazy-load**: NO leas sub-files upfront. `references/env-setup.md` (configurando `.env`), `references/l2-migration-prep.md` (post-hardfork mainnet — completado 12mayo2026), `references/launch-strategy.md` (T-2/T-4 pre-launch mainnet). Reading all eagerly wastes context.

# Deploy Ronin — CryptoDuels Deployment Operations

> **Verificado: 2026-05-29** (refresh `blockchain` --deep).
> **Mainnet L2 hardfork: COMPLETADO** el 12 mayo 2026, block 55,577,490. Ronin ahora es Ethereum L2 (OP Stack + EigenDA). Chain ID **2020 sin cambios**.
> **Saigon ya es L2** desde 5 feb 2026 (block 45,528,550, chain ID 202601).
> **Stack actual**: `hardhat@^3.4.5` + `hardhat-deploy@^2.0.8` + `rocketh@^0.19.7`. Los comandos de deploy y verify usan rocketh v2 como default.

## Current Deployments (Saigon — actualizar tras cada deploy)

| Contract | Address | Status |
|----------|---------|--------|
| `CryptoDuelsVault` (proxy) | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` | Deployed |
| `GameResolver` | `0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c` | Deployed |
| Mainnet Vault | TBD | Pre-launch |
| Mainnet GameResolver | TBD | Pre-launch |

> **Post-deploy**: sincronizar `packages/shared/src/constants/addresses.ts` (campos `vault`, `gameResolver`) — es la fuente única de frontend + worker. **Estado actual: DRIFT ACTIVO — `vault: ''` en Saigon.** Full guide → `references/env-setup.md`.

## Deploy Pipeline Overview

```
Tests 100% → Slither clean → .env configured → Deployer funded →
→ Saigon deploy → Sourcify verify → Health check → Post-deploy init (tiers) →
→ [Mainnet] Allowlist approved → Mainnet deploy → Sourcify verify → Health check →
→ Post-deploy init → Ownership transfer to multisig
```

> **Deploy scripts and hardhat.config**: See `solidity-ronin/SKILL.md` and `solidity-ronin/references/uups-hardhat-deploy.md`. This skill covers the **operational process**, not the script code.

## Prerequisites

| # | Requirement | How to verify |
|---|-------------|---------------|
| 1 | All tests pass | `cd contracts && npx hardhat test` — zero failures |
| 2 | Coverage > 95% on Vault | `npx hardhat coverage` |
| 3 | Gas budgets OK | `REPORT_GAS=true npx hardhat test` |
| 4 | Slither clean (no high/medium) | `slither .` — see `defi-security` skill |
| 5 | Deployer address funded with RON | Saigon: faucet. Mainnet: buy RON |
| 6 | `.env` configured | See [Environment Setup](#environment-setup) |
| 7 | Mainnet only: deployer in allowlist | Contact Sky Mavis — see [Mainnet Deploy](#deploy-mainnet) |

## Environment Setup

Quick reference — full details in [references/env-setup.md](references/env-setup.md).

```env
# === Required for ALL deploys ===
DEPLOYER_PRIVATE_KEY=0x...           # EOA that deploys. NEVER commit.
OPERATOR_ADDRESS=0x...               # Operator EOA (sends createDuel txs)
FEE_RON_ADDRESS=0x...                # 20% fees → RON staking. IMMUTABLE post-deploy.
FEE_TREASURY_ADDRESS=0x...           # 20% fees → treasury. IMMUTABLE post-deploy.
FEE_OPS_ADDRESS=0x...                # 60% fees → operations. Changeable post-deploy.

# === Network-specific (set ONE per deploy) ===
# Saigon testnet
SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc
SAIGON_USDC=0x067FBFf8990c58Ab90BaE3c97241C5d736053F77
SAIGON_VRF=0xa60c1e07fa030e4b49eb54950adb298ab94dd312

# Mainnet (nota: hardhat.config.ts usa MAINNET_RPC_URL — mantener en sync con esta var)
MAINNET_RPC_URL=https://api.roninchain.com/rpc
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778
```

**Key security rules:**
- `.env` MUST be in `.gitignore` — NEVER commit
- Mainnet production: use hardware wallet or KMS, not raw private key
- Triple-check fee addresses — `feeReceiverRON` and `feeReceiverTreasury` are **IMMUTABLE** after deploy

## Pre-Deploy Checklist

| # | Item | Command / Verification |
|---|------|----------------------|
| 1 | Tests pass 100% | `cd contracts && npx hardhat test` |
| 2 | Coverage > 95% (Vault) | `npx hardhat coverage` |
| 3 | Gas within budget | `REPORT_GAS=true npx hardhat test` |
| 4 | Slither no high/medium | `slither .` (see `defi-security` skill) |
| 5 | `.env` complete | All vars present, no placeholders |
| 6 | Deployer has RON | Check balance on explorer |
| 7 | Fee addresses correct | Triple-check: RON + Treasury are **IMMUTABLE** |
| 8 | Operator address correct | Can be changed later but verify |
| 9 | USDC address matches network | Saigon ≠ Mainnet — see table above |
| 10 | VRF coordinator matches network | Saigon ≠ Mainnet — see table above |
| 11 | `deployments/` clean or backed up | Old artifacts won't conflict |

## Deploy Saigon (Testnet)

### Step 1: Fund deployer

Get testnet RON from the faucet: `https://faucet.roninchain.com` (5 requests/day limit).

### Step 2: Deploy

```bash
cd contracts
npx hardhat deploy --network saigon
```

**Gas post-L2 (mayo 2026 — OP Stack, EIP-1559)**: dos floors distintos, no los confundas:
- `maxPriorityFeePerGas`: floor **20 gwei** — SE MANTIENE post-L2. Hardhat lo incluye por defecto.
- `base_fee`: dinámico, empieza en ~1 gwei. NO tiene piso fijo. Sube con congestión.
- NEVER hardcodear gas total. Usar `provider.getFeeData()` o la **Gas Suggestion API** (tiers `medium`/`high`, [docs.roninchain.com/developers/network/eip-1559/gas-suggestion](https://docs.roninchain.com/developers/network/eip-1559/gas-suggestion)).
- Si ves `replacement transaction underpriced`, sube el priority fee a 21 gwei.

### Step 3: Verify on Sourcify

**Comando estándar (rocketh v2 — actual del proyecto):**
```bash
pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server/
```
**Trailing slash OBLIGATORIA** en ambos v1 y v2 — sin ella devuelve 404 ([github.com/ethereum/sourcify/issues/226](https://github.com/ethereum/sourcify/issues/226)).

> **Sourcify v2 API (mayo 2026)**: Sourcify.dev ha entrado en brownouts de la v1 API (`/verify`, `/repository` devuelven 503 periódicamente). El endpoint Ronin (`sourcify.roninchain.com`) no se ve afectado directamente — es una instancia propia. Pero si usas la API de sourcify.dev directamente, migrar a v2 (`/v2/verify/{chainId}/{address}`).

### Step 4: Commit artifacts

```bash
git add deployments/saigon/
git commit -m "chore(deploy): add Saigon deployment artifacts"
```

The `deployments/` directory contains proxy addresses and implementation addresses needed for future upgrades. Always commit these.

> **Deploy script details**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the full hardhat-deploy UUPS pattern. Do NOT write deploy scripts here.

## Post-Deploy Initialization

After deploy, the contract is live but has no tiers configured. Run these scripts:

### 1. Configure Tiers

```typescript
// scripts/post-deploy/001_set_tiers.ts — key logic:
const vault = await ethers.getContract("CryptoDuelsVault");
await (await vault.setTier(1, ethers.parseUnits("5", 6), 400, true)).wait();   // 5 USDC, 4%
await (await vault.setTier(2, ethers.parseUnits("25", 6), 300, true)).wait();  // 25 USDC, 3%
await (await vault.setTier(3, ethers.parseUnits("100", 6), 200, true)).wait(); // 100 USDC, 2%
```

Run: `npx hardhat run scripts/post-deploy/001_set_tiers.ts --network saigon`

### 2. Verify Configuration

```typescript
// scripts/post-deploy/002_verify_config.ts — reads and logs:
// owner, operator, usdc, vrfCoordinator, feeReceiverRON/Treasury/Ops,
// and tiers(1..3) { amount, feeBps, active }
```

Run: `npx hardhat run scripts/post-deploy/002_verify_config.ts --network saigon`

## VRF Gas Formula (post-L2, V2)

Ronin VRF cobra **service charge + fulfillment gas**. NO es subscription como Chainlink.

```
estimate_random_fee = 0.01 USD (en RON) + gas_price × (gas_callback + 500_000)
```

**V2 del Vault** usa `gasPriceToFulfill = block.basefee + vrfGasPriceOffset` para calcular el gas enviado al VRF. `vrfGasPriceOffset` es storage-tunable (default **30 gwei**, bound `[1, 500]`), ajustable via `setVrfGasPriceOffset()` sin necesidad de upgrade. La fórmula anterior (`basefee*2 + 20 gwei`) daba ~22 gwei en L2 — por debajo del priority floor 20 gwei → callbacks atascados.

**`callbackGasLimit`**: **500k** (confirmado en V2). Re-medir con `REPORT_GAS=true` al añadir nuevos game resolvers.

**Presupuesto operacional**: **0.05 RON por duel** como margen.

VRF coordinator addresses (**sin cambios post-hardfork** — confirmado en [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf)):
- Mainnet: `0x16a62a921e7fec5bf867ff5c805b662db757b778`
- Saigon: `0xa60c1e07fa030e4b49eb54950adb298ab94dd312`

## Health Check Post-Deploy

| # | Check | How | Expected |
|---|-------|-----|----------|
| 1 | Proxy responds | Call `vault.owner()` | Returns deployer address |
| 2 | Implementation correct | `vault.getAddress()` matches `deployments/` artifact | Proxy address, not impl |
| 3 | Tiers configured | `vault.tiers(1)`, `.tiers(2)`, `.tiers(3)` | Amount + feeBps + active=true |
| 4 | VRF connected | `vault.vrfCoordinator()` | Matches network VRF address |
| 5 | USDC correct | `vault.usdc()` | Matches network USDC address |
| 6 | Sourcify green | Check contract on Saigon/mainnet explorer | "Verified" badge visible |
| 7 | Functional test | Deposit 1 USDC → withdraw → check balance | Balance restored (minus no fee) |
| 8 | Invariant check | `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` | Must hold true |

## Deploy Mainnet

### Differences from Saigon

| Aspect | Saigon | Mainnet |
|--------|--------|---------|
| Funding | Faucet (free) | Buy RON |
| Allowlist | Not required | **REQUIRED** — contact Sky Mavis |
| RPC | Public OK | Dedicated provider required (100 req/s limit on public) |
| Ownership | Deployer keeps | Transfer to multisig (Gnosis Safe on Ronin) |
| Fee addresses | Test addresses | Production addresses — IMMUTABLE, triple-check |

**RPC providers para producción** (Skynet SUNSET — confirmado): Chainstack, dRPC, Dwellir, Moralis, Alchemy ([docs.roninchain.com/developers/tools/node-providers](https://docs.roninchain.com/developers/tools/node-providers)). Public RPC OK solo para el deploy puntual (no para worker/frontend).

### Mainnet Allowlist

Before deploying to mainnet, the deployer address must be whitelisted by Sky Mavis:

1. Prepare deployer EOA address
2. Contact Sky Mavis through official channels (Discord / partner program)
3. Provide: deployer address, contract description, audit report
4. Wait for confirmation before attempting deploy

Deploying without allowlist will fail with a revert.

### Mainnet Deploy Steps

```bash
cd contracts
# 1. Deploy — priority_fee 20 gwei min + base_fee dinámico; usar getFeeData() en producción
npx hardhat deploy --network mainnet

# 2. Verify (rocketh v2 — estándar del proyecto)
# Nota: rocketh usa -e ronin (info.name en rocketh/config.ts), hardhat usa --network mainnet (hardhat.config.ts) — namespaces distintos
pnpm rocketh-verify -e ronin sourcify --endpoint https://sourcify.roninchain.com/server/

# 3. Post-deploy init (same scripts, different network)
npx hardhat run scripts/post-deploy/001_set_tiers.ts --network mainnet
npx hardhat run scripts/post-deploy/002_verify_config.ts --network mainnet

# 4. Commit artifacts
git add deployments/mainnet/
git commit -m "chore(deploy): add mainnet deployment artifacts"
```

### Ownership Transfer (Mainnet Only)

After verifying everything works, transfer ownership to a multisig:

```typescript
// scripts/post-deploy/003_transfer_ownership.ts — key logic:
const vault = await ethers.getContract("CryptoDuelsVault");
const MULTISIG = process.env.MULTISIG_ADDRESS!;
await (await vault.transferOwnership(MULTISIG)).wait();
// Verify: await vault.owner() === MULTISIG
```

## Upgrade Deploy

Process for deploying CryptoDuelsVaultV2 (or any upgrade):

### Pre-upgrade checklist

| Item | Detalles |
|------|---------|
| Storage layout: append only | NEVER reorder, remove, or change types of existing storage variables |
| No new `initialize()` needed | Or add `reinitializer(2)` if new init logic required |
| Upgrade tests pass | See `solidity-testing` skill for upgrade test patterns |
| `deployments/` artifacts present | From original deploy — needed to detect existing proxy |

### Steps

```bash
# 1. Deploy V2 implementation (hardhat-deploy detects existing proxy)
npx hardhat deploy --network saigon --tags CryptoDuelsVaultV2

# 2. Verify new implementation
pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server/

# 3. Verify storage preserved
npx hardhat run scripts/post-deploy/002_verify_config.ts --network saigon

# 4. Repeat on mainnet (multisig must execute upgrade via Gnosis Safe)
```

> **Upgrade script pattern**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the hardhat-deploy upgrade detection mechanism.

**Mainnet upgrades**: If ownership was transferred to multisig, the upgrade transaction must be proposed and executed through Gnosis Safe, not directly from deployer.

## Ronin-Specific Deploy Gotchas

| Gotcha | Solution |
|--------|----------|
| Gas floors post-L2 | `maxPriorityFeePerGas` floor 20 gwei STAYS. `base_fee` dinámico sin piso fijo. NEVER hardcodear total. |
| Gas Suggestion API | Tiers: `medium` / `high`. No hay slow/standard/fast. ([docs](https://docs.roninchain.com/developers/network/eip-1559/gas-suggestion)) |
| Sourcify trailing slash (obligatoria) | `https://sourcify.roninchain.com/server/` — sin `/` → 404 (rocketh v2 también) |
| `TransparentProxy` + OZ v5 broken | ProxyAdmin not whitelisted. Use UUPS only via `hardhat-deploy` |
| `@openzeppelin/hardhat-upgrades` breaks | Uses ProxyAdmin internally. Use `hardhat-deploy` para todos los deploys |
| CREATE2 `0x4e59b...` disponible | Blacklist LEVANTADO en el hardfork — ya usable. Alt: `0x47211409ff98f42834203db289387c71e2275eae` |
| No `selfdestruct` | Prohibido por Ronin guidelines |
| No returnbomb | Do not return arbitrary data amounts to callers |
| Public RPC rate limited | HTTP: 100 req/s, 140k/day. Use Chainstack/dRPC/Dwellir/Moralis para producción |
| Skynet RPC **SUNSET** | Migrar a Chainstack/dRPC — Skynet no disponible |
| Saigon historical queries | `eth_getLogs` no puede abarcar pre/post block 45,528,550 en una sola llamada |
| Mainnet historical queries | `eth_getLogs` no puede abarcar pre/post block 55,577,490 (hardfork L2) en una sola llamada |
| Contract-creating contracts | May need manual review by Sky Mavis |
| `deployments/` must be committed | Required for upgrades and Sourcify re-verification |
| Mainnet requires allowlist | Deployer address must be whitelisted before first deploy |
| VRF gas estimation | `vrfGasPriceOffset` default 30 gwei. Ajustar via `setVrfGasPriceOffset()` si VRF atascado |
| Block time post-L2 | **~2s** (~1.5× más rápido que los ~3s pre-L2; 100-200ms era el target de marketing). Ajustar polling intervals en worker/frontend |
| MAINNET_RPC_URL drift | `hardhat.config.ts` usa `MAINNET_RPC_URL`; mantener en sync con `.env` |

## L2 Migration — Invariantes Post-Hardfork

Mainnet L2 completado el **12 mayo 2026** (block 55,577,490). **Deep dive → [references/l2-migration-prep.md](references/l2-migration-prep.md).**

**Lo que NO cambia**: chain ID 2020, RON gas token, USDC addresses, storage de contratos existentes.

**Checklist antes del primer mainnet deploy:**

| # | Acción | Estado |
|---|--------|--------|
| 1 | VRF coordinator mainnet confirmado en [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf) | ✅ Sin cambios post-hardfork |
| 2 | `.env` usa `MAINNET_RPC_URL` con provider externo (NO Skynet) | Pendiente |
| 3 | Worker: polling intervals ajustados (~2s bloques post-L2) | Pendiente |
| 4 | Frontend: `query.refetchInterval >= 2000ms` | Pendiente |
| 5 | Test flujo completo en Saigon (post-L2) antes de mainnet | Pendiente |
| 6 | `eth_getLogs` no abarcan block 55,577,490 (split obligatorio) | Pendiente |

## Soft Launch Strategy & TDS

Plan de lanzamiento mainnet con TVL cap progresivo (10k → 50k → ilimitado), activación de tiers escalonada, y registro Trusted Domain System.

**TDS resumen**: submit PR a [ronin-chain/dapp-directory](https://github.com/ronin-chain/dapp-directory) (antiguo `axieinfinity/ronin-ecosystem-projects` — URL vieja inactiva). Sin TDS, Ronin Wallet muestra **Unknown badge** (amarillo, disuade usuarios). Con TDS aprobado → **"Mavis' Friends" badge** (verde). Tiempo de aprobación: **1–2 semanas**. Ronin Wallet también usa **Blockaid dApp scanning** — CryptoDuels debe pasar este scan automáticamente.

> **Carga [references/launch-strategy.md](references/launch-strategy.md) cuando estés en T-2/T-4 semanas pre-launch mainnet.** Para deploys regulares testnet/dev, NO es relevante.

## Rollback Strategy

UUPS proxies son **upgradeable, NO downgradeable instantáneamente**. Tres niveles según severidad:

| Nivel | Acción | Tiempo |
|-------|--------|--------|
| 1 — Pause | `npx hardhat run scripts/emergency/pause.ts --network mainnet` | <5 min |
| 2 — Hotfix Upgrade | Deploy V2 con fix; multisig ejecuta `upgradeToAndCall()`. `withdraw()` y `cancelDuel()` NEVER se pausan | 1–4 h |
| 3 — Migración fondos | Pause → nuevo Vault → `emergencyWithdrawAll(newVault)` → update `addresses.ts` | Último recurso |

**Pre-mainnet**: simular rollback en Saigon (V1 → pause → V2 upgrade → verificar state preservado). Diseñar `emergencyWithdrawAll(address)` con `onlyOwner + whenPaused` desde V1.

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Deploy without running tests | Tests + coverage + Slither BEFORE every deploy |
| Commit `.env` to git | `.env` in `.gitignore`, use CI secrets for automation |
| Hardcodear gas (total o priority_fee) | Usar Gas Suggestion API (`medium`/`high`) o `provider.getFeeData()` |
| Set fee addresses without triple-checking | RON + Treasury are **IMMUTABLE** — verify 3 times minimum |
| Deploy mainnet without Saigon first | ALWAYS testnet deploy → verify → then mainnet |
| Store deployer key in plaintext (production) | Hardware wallet or KMS for mainnet |
| Skip committing `deployments/` | Artifacts are required for future upgrades |
| Run post-deploy scripts on wrong network | Always verify `--network` flag matches intent |
| Transfer ownership before health check | Full health check + functional test BEFORE ownership transfer |
| Olvidar sync `addresses.ts` post-deploy | Frontend/worker rompen en runtime con `'0x'` address |
| Seguir usando Skynet RPC | **SUNSET** — migrar a Chainstack/dRPC |
| `eth_getLogs` spanning hardfork blocks | Split queries: mainnet 55,577,490 / Saigon 45,528,550 |
| VRF callbacks atascados en L2 | Ajustar `vrfGasPriceOffset` via `setVrfGasPriceOffset()` — default 30 gwei |

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/env-setup.md](references/env-setup.md) | Complete .env structure, key management, RPC config | Initial setup |
| [references/l2-migration-prep.md](references/l2-migration-prep.md) | OP Stack timeline, gas changes, migration checklist | Pre/post 12mayo2026 mainnet hardfork |
| [references/launch-strategy.md](references/launch-strategy.md) | Soft launch (TVL cap, tier activation), TDS registration | T-2/T-4 semanas pre-launch mainnet |
| `solidity-ronin/SKILL.md` | Deploy scripts, hardhat.config, contract patterns | Writing deploy scripts |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat-deploy UUPS pattern, upgrade scripts | Deploy and upgrade scripts |
| `solidity-testing/SKILL.md` | Pre-deploy tests, coverage, gas reporting | Before any deploy |
| `defi-security/SKILL.md` | Slither, audit checklist, security review | Before mainnet deploy |
| `docs/RONIN.md` | Addresses, RPCs, ecosystem info | General reference |
| `docs/ECONOMY.md` | Tier amounts, fee BPS, distribution | Configuring tiers |

## Deployment Log

Append-only log en `scripts/deployments.log` (formato: `TIMESTAMP | NETWORK | CONTRACT | ADDRESS | TX_HASH`). Pre-deploy: leer para evitar re-deploys. Post-deploy: registrar con `scripts/log-deployment.sh <network> <contract> <address> <txHash>`.
