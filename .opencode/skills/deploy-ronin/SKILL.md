---
name: deploy-ronin
description: >-
  Deployment operations for Ronin blockchain — Saigon testnet and mainnet.
  Pre-deploy checklists, environment setup, post-deploy initialization (setTier, verify config),
  soft launch (TVL cap, tier activation), Proof of Distribution program,
  health checks, Sourcify verification, ownership transfer, upgrade deploys, post-L2-hardfork
  gas model, RPC migration (Skynet → third-party), TDS registration, and Ronin gold standard compliance.
  Use when deploying contracts, running post-deploy scripts, setting up .env for deploy,
  verifying on Sourcify, transferring ownership, planning mainnet launch, or registering on Proof of Distribution.
  Triggers on deploy, deployment, Saigon, mainnet, Ronin, hardhat deploy, rocketh, rocketh-verify,
  Sourcify, verify, allowlist, post-deploy, setTier, ownership, upgrade, L2, OP Stack, env,
  private key, faucet, gas price, health check, tier configuration, TVL cap, soft launch, TDS,
  verified domain, proof-of-distribution, gold-standard, dApp directory.
trigger: "cuando deploys contratos, configures .env, verifiques en Sourcify, hagas post-deploy init, o registres en Proof of Distribution / dApp directory"
scope: contracts
auto_invoke:
  - "deploy en Saigon/mainnet"
  - "verificar en Sourcify"
  - "configurar post-deploy (setTier, ownership)"
  - "rocketh-verify"
  - "registrar en dApp directory o TDS"
  - "registro Proof of Distribution"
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

> **Verificado: 2026-07-28** (refresh basado en docs.roninchain.com actualizado 2026-07-28).
> **Mainnet L2 hardfork: COMPLETADO** el 12 mayo 2026, block 55,577,490. Ronin ahora es Ethereum L2 (OP Stack + EigenDA). Chain ID **2020 sin cambios**.
> **Saigon ya es L2** desde 5 feb 2026 (block 45,528,550, chain ID 202601 — el chain ID L1 anterior 2021 quedó retired).
> **hardhat-deploy v2 / rocketh**: el proyecto usa rocketh ^0.19.x. Verificación con `pnpm rocketh-verify`. Deploy con `rocketh/deploy.ts`. Ver [Sourcify con hardhat-deploy v2](#sourcify-con-hardhat-deploy-v2) abajo.

## Current Deployments (Saigon — actualizar tras cada deploy)

| Contract | Address | Status |
|----------|---------|--------|
| `CryptoDuelsVault` (proxy) | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` | Deployed |
| `GameResolver` | `0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c` | Deployed |
| Mainnet Vault | TBD | Pending mainnet deploy |
| Mainnet GameResolver | TBD | Pending mainnet deploy |

> **Drift check obligatorio**: tras CADA deploy, sincronizar `packages/shared/src/constants/addresses.ts` (campos `vault`, `gameResolver`). El archivo es la fuente única que consume frontend + worker. Ver [Address Drift Sync](#address-drift-sync)abajo. **Estado**: verificar en cada sesión post-deploy.

## Deploy Pipeline Overview

```
Tests 100% → Slither clean → .env configured → Deployer funded →
→ Saigon deploy → Sourcify verify → Health check → Post-deploy init (tiers) →
→ [Mainnet] Allowlist approved → Mainnet deploy → Sourcify verify → Health check →
→ Post-deploy init → Ownership transfer to multisig → Proof of Distribution register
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

# Mainnet
RONIN_RPC_URL=https://api.roninchain.com/rpc
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778
```

**Key security rules:**
- `.env` MUST be in `.gitignore` — NEVER commit
- Mainnet production: use hardware wallet or KMS, not raw private key
- Triple-check fee addresses — `feeReceiverRON` and `feeReceiverTreasury` are **IMMUTABLE** after deploy

## RPC Providers (post-Skynet sunset)

Skynet RPC sunset consumado Q1 2025. Usar un provider externo para mainnet.

| Provider | Conduit (preferred) | Alchemy | Chainstack | dRPC | Moralis | Tatum | Tenderly |
|----------|-------------------|---------|------------|------|---------|-------|----------|
| Free tier | Trial | Trial | Free | Trial | Trial | Free | Trial |
| Archive node | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| WebSocket | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ |
| Testnet | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

**Ronin documentación oficial**: [docs.roninchain.com/developers/tools/node-providers](https://docs.roninchain.com/developers/tools/node-providers)

## Pre-Deploy Checklist

Run through this checklist before every deploy. Skip nothing.

| # | Item | Command / Verification |
|---|------|----------------------|
| 1 | Tests pass 100% | `cd contracts && npx hardhat test` |
| 2 | Coverage > 95% (Vault) | `npx hardhat coverage` |
| 3 | Gas within budget | `REPORT_GAS=true npx hardhat test` |
| 3a | Snapshot check (CI gate) | `npx hardhat test --snapshot-check` — read-only, falla si gas aumenta vs baseline ([Hardhat 3.9.1+](https://github.com/NomicFoundation/hardhat/pull/8391)) |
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
npx hardhat deploy --network saigon --gasprice 20000000000
```

**Gas post-L2 hardfork (mayo 2026)**: EIP-1559 ahora tiene dos componentes — `priority_fee` (mínimo 20 gwei, default que Hardhat usa) + `base_fee` dinámico (empieza en 1 gwei, sube con congestión). El `--gasprice` fuerza el `priority_fee`; no hardcodear un total que ignore la `base_fee`. Usar `provider.getFeeData()` o la [Gas Suggestion API](https://docs.roninchain.com/developers/tools/node-providers) para producción. Si ves `replacement transaction underpriced`, sube a `21000000000`.

### Step 3: Verify on Sourcify

**hardhat-deploy v2 / rocketh (current):**
```bash
pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server
```

**Foundry:**
```bash
forge verify-contract --verifier sourcify --verifier-url https://sourcify.roninchain.com/server/ --chain-id 202601 <ADDRESS> <CONTRACT>
```
Foundry requiere trailing slash en el URL del verificador.

**hardhat-deploy v1 legacy** (solo si aún usas la v1 en otro proyecto o rama):
```bash
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
```
V1 requiere trailing slash (`/server/`). V2/rocketh no lo necesita. La instancia Ronin tiene redirect en `/server` → `/server/`, así que ambas versiones funcionan en la práctica.

> **Nota**: `@rocketh/verifier` usa metadatos completos de cada deploy — puede re-verificar sin re-deployar.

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

## Address Drift Sync (CRÍTICO post-deploy)

Tras CADA deploy, sincroniza el archivo de constantes compartidas. **Sin este paso, frontend y worker apuntan a `0x0` y todo el flujo de duelos se rompe en runtime.**

```typescript
// packages/shared/src/constants/addresses.ts
export const ADDRESSES = Object.freeze({
  mainnet: Object.freeze({
    chainId: 2020,
    usdc: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc' as `0x${string}`,
    vrf: '0x16a62a921e7fec5bf867ff5c805b662db757b778' as `0x${string}`,
    vault: '<MAINNET_VAULT_PROXY>' as `0x${string}`,
    gameResolver: '<MAINNET_GAME_RESOLVER>' as `0x${string}`,
  }),
  saigon: Object.freeze({
    chainId: 202601,
    usdc: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77' as `0x${string}`,
    vrf: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312' as `0x${string}`,
    vault: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' as `0x${string}`,
    gameResolver: '0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c' as `0x${string}`,
  }),
} as const);
```

**Verificación obligatoria post-update**:
```bash
cd contracts
node -e "const d = require('./deployments/saigon/CryptoDuelsVault.json'); console.log('Vault proxy:', d.address);"
node -e "const d = require('./deployments/saigon/GameResolver.json'); console.log('GameResolver:', d.address);"

# Compara con packages/shared/src/constants/addresses.ts → DEBEN COINCIDIR
```

## VRF Native Pricing (Ronin)

> **Fuentes**: [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf) (updated 2026-05-12).

Ronin VRF cobra **service charge + fulfillment gas**. NO es subscription como Chainlink.

```
estimate_random_fee = service_charge + fulfillment_gas_fee
service_charge      = 0.01 USD (en RON)
fulfillment_gas_fee = gas_price × (callbackGasLimit + additional_gas)
additional_gas      = 500_000 (fijo para verificar proofs + generar seed)
gas_price           >= priority_fee (min 20 gwei) + base_fee dinámico
```

**Ejemplo oficial de docs.roninchain.com**:
- `callbackGasLimit` = 250,000 gas, `gas_price` = 22 GWEI
- `fulfillment_gas_fee` = 22 GWEI × 750,000 = 0.015 RON
- `service_charge` = 0.01 USD (ej: 0.0025 RON a $4/RON)
- `estimate_random_fee` = 0.0175 RON

**En `requestRandomSeed(...)`**: pasar `msg.value` >= `estimate_random_fee`. Si no alcanza, la tx revertirá. Operator paga el VRF fee en `createDuel()` — presupuestar **0.05 RON por duel** como margen.

**`gasPriceToFulFill` fórmula recomendada**: `block.basefee * 2 + 20` GWEI (ejemplo oficial docs). Default para producción: `basefee * 2 + 20`. El valor mínimo es 21 GWEI.

**Headroom en `callbackGasLimit`**: para `_fulfillRandomSeed` actual usar **300k**. Re-medir con `REPORT_GAS=true` al añadir nuevos game resolvers.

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
| RPC | Public OK | Dedicated provider recommended (100/s limit on public) |
| Ownership | Deployer keeps | Transfer to multisig (Gnosis Safe on Ronin) |
| Fee addresses | Test addresses | Production addresses — IMMUTABLE, triple-check |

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
# 1. Deploy — post-L2: priority_fee 20 gwei + base_fee dinámico; usar getFeeData() en producción
npx hardhat deploy --network ronin --gasprice 20000000000

# 2. Verify (rocketh v2 — current)
pnpm rocketh-verify -e ronin sourcify --endpoint https://sourcify.roninchain.com/server

# 3. Post-deploy init (same scripts, different network)
npx hardhat run scripts/post-deploy/001_set_tiers.ts --network ronin
npx hardhat run scripts/post-deploy/002_verify_config.ts --network ronin

# 4. Commit artifacts
git add deployments/ronin/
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

# 2. Verify new implementation (rocketh v2)
pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server

# 3. Verify storage preserved
npx hardhat run scripts/post-deploy/002_verify_config.ts --network saigon

# 4. Repeat on mainnet (multisig must execute upgrade via Gnosis Safe)
```

> **Upgrade script pattern**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the hardhat-deploy upgrade detection mechanism.

**Mainnet upgrades**: If ownership was transferred to multisig, the upgrade transaction must be proposed and executed through Gnosis Safe, not directly from deployer.

## Ronin-Specific Deploy Gotchas

| Gotcha | Solution |
|--------|----------|
| `--gasprice 20000000000` mandatory | priority_fee mínimo 20 gwei. Post-L2 hay también base_fee dinámico. CLI flag lo fuerza |
| Sourcify v1 (hardhat-deploy v1 CLI) | `.../server/` — con trailing slash. Sin `/` → 404 (CLI v1) |
| Sourcify v2 (rocketh-verify, current) | Sin trailing slash: `--endpoint https://sourcify.roninchain.com/server` |
| Sourcify Foundry verify | Requiere trailing slash en `--verifier-url` |
| Ronin Sourcify redirect | `/server` → `/server/` (redirect 301), ambas versiones funcionan en la práctica |
| `TransparentProxy` + OZ v5 broken | ProxyAdmin not whitelisted. Use UUPS only via `hardhat-deploy` |
| `@openzeppelin/hardhat-upgrades` breaks | Uses ProxyAdmin internally. Use `hardhat-deploy` para todos los deploys |
| CREATE2 factory blacklisted | `0x4e59b...` — restriction era pre-L2 permisionada; lift post-hardfork. Alternate at `0x47211409...` or deploy own factory |
| No `selfdestruct` | Prohibido por Ronin guidelines |
| No returnbomb | Do not return arbitrary data amounts to callers |
| Public RPC rate limited | HTTP: 100/s, 140k/day. Use Conduit/Alchemy/Chainstack for production |
| Saigon historical queries | `eth_getLogs` no puede span post block 45,528,550 (pre-L2 → L2 transition) |
| Mainnet historical queries | `eth_getLogs` no puede span post block 55,577,490 (pre-L2 → L2 transition) |
| Contract-creating contracts | May need manual review by Sky Mavis |
| `deployments/` must be committed | Required for upgrades and Sourcify re-verification |
| Mainnet requires allowlist | Deployer address must be whitelisted before first deploy |
| VRF gas estimation | VRF callback gas varies — leave headroom in `callbackGasLimit` |
| Block time post-L2 | **100-200ms** (15× más rápido). Re-medir polling intervals en worker/frontend |
| hardhat-deploy v2 / rocketh (current) | `from` → `account`, named accounts en `rocketh/config.ts`, ESM modules, deploy en `rocketh/deploy.ts` |

## Post-Hardfork — Estado Actual

**Categorías:** Ronin → OP Stack L2 completado el **12 mayo 2026** (block 55,577,490). ~10h downtime, migración exitosa. Ronin ahora es Ethereum L2 (Optimism stack + EigenDA + Conduit sequencer). **Deep dive en [references/l2-migration-prep.md](references/l2-migration-prep.md)**.

### Cambios post-hardfork

| Aspecto | Estado actual |
|---------|---------------|
| Gas model | EIP-1559: `priority_fee` (mín 20 gwei) + `base_fee` dinámico + L1 data fee (EigenDA) |
| Block time | **100-200ms** — re-medir todos los polling intervals en worker y frontend |
| VRF coordinator | Direcciones actualizadas: mainnet `0x16a62a92...`, Saigon `0xa60c1e07...` ([docs](https://docs.roninchain.com/developers/tools/vrf)) |
| Oracle infra | API3 feeds (Chainlink cesó soporte en Ronin) |
| Tokenomics | RON inflation < 1% (era 20%). "Proof of Distribution" rewards para builders activos |
| Historical queries | NO span blocks pre/hardfork en `eth_getLogs` (split obligatorio: mainnet 55,577,490 / Saigon 45,528,550) |

### Checklist post-hardfork (antes mainnet deploy)

1. RPC en `.env` apunta a provider externo (NO Skynet — sunset Q1 2025)
2. Worker: polling intervals ajustados a bloques de 100-200ms
3. Frontend: `query.refetchInterval >= 2000ms` para no saturar el RPC
4. Verificar Sourcify funciona post-hardfork en Saigon (endpoint sin cambios)
5. Re-test flujo completo en Saigon antes de mainnet

## Soft Launch Strategy & Ecosystem Onboarding

Plan de lanzamiento mainnet con TVL cap progresivo (10k → 50k → ilimitado), activación de tiers escalonada, y registro en ecosistema Ronin.

### Ronin Ecosystem Onboarding (3 pasos)

1. **dApp Directory**: PR a [ronin-chain/dapp-directory](https://github.com/ronin-chain/dapp-directory) — primer paso para ser visible al equipo de ecosistema de Ronin.
2. **Proof of Distribution**: [docs.roninchain.com/proof-of-distribution](https://docs.roninchain.com/proof-of-distribution/) — registra como builder, verifica ownership de contrato, activa on-chain. Reúne builder profile para visibilidad y grants.
3. **TDS (Trusted Domain System)**: PR a [ronin-chain/ronin-ecosystem-projects](https://github.com/ronin-chain/ronin-ecosystem-projects). Sin TDS, Ronin Wallet muestra **Unknown badge** (amarillo, disuade usuarios). Con TDS aprobado → **"Mavis' Friends" badge** (verde). Ronin Wallet usa **Blockaid dApp scanning** para detectar contratos maliciosos — CryptoDuels debe pasar este scan automáticamente. Tiempo de aprobación: **1–2 semanas**.

> **Carga [references/launch-strategy.md](references/launch-strategy.md) cuando estés en T-2/T-4 semanas pre-launch mainnet.** Para deploys regulares testnet/dev, NO es relevante.

## Rollback Strategy

UUPS proxies son **upgradeable, NO downgradeable instantáneamente**. Hay 3 niveles según severidad:

### Nivel 1 — Pause (Emergencia <5 min)

```bash
# Bug crítico detectado — pausar nuevas operaciones inmediatamente
npx hardhat run scripts/emergency/pause.ts --network ronin
```

`pause()` bloquea `deposit()`, `createDuel()`. **`withdraw()` y `cancelDuel()` NUNCA se pausan** (AGENTS.md). Players pueden retirar fondos siempre.

### Nivel 2 — Hotfix Upgrade (1-4 horas)

Deploy V2 con el fix; UUPS proxy mantiene state, solo cambia implementation. Multisig propone+ejecuta `upgradeToAndCall()` en mainnet (deployer-only en Saigon).

```bash
# 1. Implementación V2 desplegada (storage layout compatible)
npx hardhat deploy --network ronin --tags CryptoDuelsVaultV2 --gasprice 21000000000

# 2. Multisig ejecuta upgradeToAndCall(newImpl, "") via Gnosis Safe
# 3. Verify: vault.implementation() === newImpl

# 4. Re-verify Sourcify (proxy address sin cambios, implementación nueva)
pnpm rocketh-verify -e ronin sourcify --endpoint https://sourcify.roninchain.com/server
```

### Nivel 3 — Migración fondos (último recurso)

Si V2 hotfix NO es posible (storage incompatible, bug en initialize, etc.):

1. `pause()` el Vault original
2. Deploy NUEVO Vault con state limpio
3. Owner llama función custom `emergencyWithdrawAll(newVault)` que transfiere balances player-by-player al nuevo Vault
4. Update `addresses.ts` con nuevo address
5. Frontend/worker apunta al nuevo Vault

**Requiere**: función `emergencyWithdrawAll(address)` con `onlyOwner` + `whenPaused` + emit events. **Diseñarla DESDE V1**, no se puede agregar post-bug sin upgrade primero.

### Pre-deploy: simular rollback

Antes de mainnet, simular en Saigon:
```bash
# 1. Deploy V1
# 2. Simular bug → pause
# 3. Deploy V2 con fix → upgrade
# 4. Verify state preserved, balances intactos
# 5. Tests de upgrade en `solidity-testing` skill
```

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Deploy without running tests | Tests + coverage + Slither BEFORE every deploy |
| Commit `.env` to git | `.env` in `.gitignore`, use CI secrets for automation |
| Hardcode gas price in hardhat.config | Use `--gasprice` CLI flag or EIP-1559 dynamic |
| Set fee addresses without triple-checking | RON + Treasury are **IMMUTABLE** — verify 3 times minimum |
| Deploy mainnet without Saigon first | ALWAYS testnet deploy → verify → then mainnet |
| Store deployer key in plaintext (production) | Hardware wallet or KMS for mainnet |
| Skip committing `deployments/` | Artifacts are required for future upgrades |
| Ignorar post-hardfork checklist | VRF addresses, RPC, polling intervals — verificar TODO antes del mainnet deploy |
| Run post-deploy scripts on wrong network | Always verify `--network` flag matches intent |
| Transfer ownership before health check | Full health check + functional test BEFORE ownership transfer |
| Olvidar sync `addresses.ts` post-deploy | Frontend/worker rompen en runtime con `'0x'` address. Ver [Address Drift Sync](#address-drift-sync) |
| Hardcodear gas en 20 gwei post-L2 | Usar `provider.getFeeData()` o Gas Suggestion API — base_fee es dinámico |
| Seguir usando Skynet RPC en producción | **SUNSET** (consumado Q1 2025) — migrar a Conduit/Alchemy/Chainstack |
| `eth_getLogs` spanning hardfork blocks | Split historical queries (mainnet 55,577,490 / Saigon 45,528,550) |
| Skip Proof of Distribution / dApp directory | Sin registro: sin visibilidad en ecosistema Ronin, sin grants, sin builder profile |

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/env-setup.md](references/env-setup.md) | Complete .env structure, key management, RPC config | Initial setup |
| [references/l2-migration-prep.md](references/l2-migration-prep.md) | OP Stack timeline, gas changes, migration checklist | Pre/post 12mayo2026 mainnet hardfork |
| [references/launch-strategy.md](references/launch-strategy.md) | Soft launch (TVL cap, tier activation) | T-2/T-4 semanas pre-launch mainnet |
| `solidity-ronin/SKILL.md` | Deploy scripts, hardhat.config, contract patterns | Writing deploy scripts |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat-deploy UUPS pattern, upgrade scripts | Deploy and upgrade scripts |
| `solidity-testing/SKILL.md` | Pre-deploy tests, coverage, gas reporting | Before any deploy |
| `defi-security/SKILL.md` | Slither, audit checklist, security review | Before mainnet deploy |
| `docs/RONIN.md` | Addresses, RPCs, ecosystem info | General reference |
| `docs/ECONOMY.md` | Tier amounts, fee BPS, distribution | Configuring tiers |

## Deployment Log

Append-only log en `scripts/deployments.log` (formato: `TIMESTAMP | NETWORK | CONTRACT | ADDRESS | TX_HASH`). Pre-deploy: leer para evitar re-deploys. Post-deploy: registrar con `scripts/log-deployment.sh <network> <contract> <address> <txHash>`.