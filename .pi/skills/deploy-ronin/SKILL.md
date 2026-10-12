---
name: deploy-ronin
description: >-
  Deployment operations for Ronin blockchain — Saigon testnet and mainnet.
  Pre-deploy checklists, environment setup, post-deploy initialization (setTier, verify config),
  health checks, Sourcify verification, ownership transfer, upgrade deploys, post-L2-hardfork
  gas model, RPC migration (Skynet → third-party), soft launch strategy (TVL cap, tier activation),
  and Ronin Trusted Domain System (TDS) registration.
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

> **Verificado: 2026-10-06** (refresh mensual). Sourcify v4.0.0 (API v1 eliminada, solo v2) + monitor v1.6.1. VRF fee 21 gwei mínimo. OZ v5.7.0. hardhat-deploy 2.0.26 / rocketh 0.21.0 (fork --reset rejected, capturedTransactions, --is-fork). @rocketh/verifier 0.19.28. @nomicfoundation/hardhat-verify 3.1.0.
> **Upstream actual (2026-10-06):** hardhat 3.18.1, hardhat-deploy 2.0.30, rocketh 0.23.1, @rocketh/verifier 0.19.28 — ver [Version deltas](#version-deltas--upstream-vs-project-pin).
> **Mainnet L2 hardfork: COMPLETADO** el 12 mayo 2026, block 55,577,490. Ronin ahora es Ethereum L2 (OP Stack + EigenDA). Chain ID **2020 sin cambios**.
> **Saigon ya es L2** desde 5 feb 2026 (block 45,528,550, chain ID 202601 — el chain ID L1 anterior 2021 quedó retired).
> **hardhat-deploy v2 / rocketh**: el proyecto usa v2.0.26 + rocketh 0.21.0 (ver `@rocketh/verifier@0.19.28`). Verificación con `pnpm rocketh-verify`. Deploy con `rocketh/deploy.ts`. Ver [Sourcify con hardhat-deploy v2](#sourcify-con-hardhat-deploy-v2) abajo.

> **Nota rocketh monorepo**: hardhat-deploy v2 migró al monorepo [wighawag/rocketh](https://github.com/wighawag/rocketh) con packages `@rocketh/core`, `@rocketh/viem`, `@rocketh/verifier`, `@rocketh/hardhat`. `pnpm rocketh-verify` sigue siendo el CLI oficial. Named accounts migran de `hardhat.config.ts` a `rocketh/config.ts`. 2.0.26 / @rocketh/verifier 0.19.28 — ver [hardhat-deploy npm](https://www.npmjs.com/package/hardhat-deploy). **BREAKING en 2.0.26**: `fork run` ahora **RECHAZA `--reset`** ([ADR 014](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)) — previene borrado accidental de deployment records. Usar `--is-fork` en vez de `HARDHAT_FORK`. `env.capturedTransactions` guarda historial de txs por run (debug de deploys). unknown-signer prompt acepta hash re-paste.

## Current Deployments (Saigon — actualizar tras cada deploy)

| Contract | Address | Status |
|----------|---------|--------|
| `CryptoDuelsVault` (proxy) | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` | Deployed |
| `GameResolver` | `0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c` | Deployed |
| Mainnet Vault | TBD | Pending L2 hardfork |
| Mainnet GameResolver | TBD | Pending L2 hardfork |

> **Drift check obligatorio**: tras CADA deploy, sincronizar `packages/shared/src/constants/addresses.ts` (campos `vault`, `gameResolver`). El archivo es la fuente única que consume frontend + worker. Ver [Address Drift Sync](#address-drift-sync) abajo. **Estado actual: SINCRONIZADO** (saigon.vault = proxy `0xf46e56...`, gameResolver set — verificado 2026-11-26; el tipo usa `Address | undefined` con la política anti-lie de tipado).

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

# Mainnet
RONIN_RPC_URL=https://api.roninchain.com/rpc
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778
```

**Key security rules:**
- `.env` MUST be in `.gitignore` — NEVER commit
- Mainnet production: use hardware wallet or KMS, not raw private key
- Triple-check fee addresses — `feeReceiverRON` and `feeReceiverTreasury` are **IMMUTABLE** after deploy

## Pre-Deploy Checklist

Run through this checklist before every deploy. Skip nothing.

| # | Item | Command / Verification |
|---|------|----------------------|
| 1 | Tests pass 100% | `cd contracts && npx hardhat test` |
| 2 | Coverage > 95% (Vault) | `npx hardhat coverage` |
| 3 | Gas within budget | `REPORT_GAS=true npx hardhat test` |
| 3a | Snapshot check (CI gate) | `npx hardhat test --snapshot-check` — read-only, falla si gas aumenta vs baseline ([Hardhat 3.9.1+](https://github.com/NomicFoundation/hardhat/pull/8391)). Con `--tolerance 1` permite 1% drift para fluctuaciones menores — [Hardhat 3.13.0](https://github.com/NomicFoundation/hardhat/pull/8487) |
| 3b | grep-exclude CI filter | `npx hardhat test --grep-exclude "@slow"` — excluir tests lentos/problema en CI ([Hardhat 3.12.0](https://github.com/NomicFoundation/hardhat/pull/8442)) |
| 3c | Gas stats deploy | `npx hardhat deploy --gas-stats` — tracking post-L2 cost ([Hardhat 3.11.0](https://github.com/NomicFoundation/hardhat/pull/8234)) |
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
npx hardhat deploy --network saigon --gasprice 21000000000
```

**Gas post-L2 hardfork (mayo 2026)**: EIP-1559 ahora tiene dos componentes — `priority_fee` (mínimo 21 gwei según docs.roninchain.com/developers/tools/vrf) + `base_fee` dinámico (empieza en 1 gwei, sube con congestión). El `--gasprice` fuerza el `priority_fee`; no hardcodear un total que ignore la `base_fee`. Usar `provider.getFeeData()` o el Gas Suggestion API de Ronin para producción. Si ves `replacement transaction underpriced`, sube a `22000000000`.

### Step 3: Verify on Sourcify

Sourcify server v4.0.0 (2026-08-20) — **API v1 eliminada por completo** ([PR #2877](https://github.com/argotorg/sourcify/pull/2877)). Solo API v2 (`/v2/verify/metadata`) subsiste. Sourcify monitor v1.6.1 (2026-08-20) ([release](https://github.com/argotorg/sourcify/releases/tag/sourcify-monitor%401.6.1)).

**hardhat-deploy v2 / rocketh (current):**
```bash
pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server
```

> **Nota**: `@rocketh/verifier` usa metadatos completos de cada deploy — puede re-verificar sin re-deployar.

> **BREAKING**: el endpoint v1 (`/v1/verify`) ya no existe en Sourcify 4.0.0 — eliminado en [PR #2877](https://github.com/argotorg/sourcify/pull/2877). Cualquier referencia al trailing-slash v1 (`...server/`) es obsolete y devolverá 404.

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
# Lee el address del proxy desde deployments/<network>/CryptoDuelsVault.json
node -e "const d = require('./deployments/saigon/CryptoDuelsVault.json'); console.log('Vault proxy:', d.address);"
node -e "const d = require('./deployments/saigon/GameResolver.json'); console.log('GameResolver:', d.address);"

# Compara con packages/shared/src/constants/addresses.ts → DEBEN COINCIDIR
```

> **Estado actual del repo (2026-05-01)**: `addresses.ts` tiene `vault: ''` para Saigon a pesar de que el Vault está desplegado. **El frontend/worker fallarán al intentar leer `vault.balanceOf()` o `createDuel()` con address vacía.** Sincronizar en el próximo PR.

## VRF Native Pricing (Ronin)

Ronin VRF cobra **service charge + fulfillment gas**. NO es subscription como Chainlink.
Fuente: [Ronin VRF Docs](https://docs.roninchain.com/developers/tools/vrf).

```
estimate_random_fee = service_charge (0.01 USD en RON) + (gas_price × (callbackGasLimit + 500_000))
gas_price           >= 21 GWEI (mínimo recomendado por Ronin) + base_fee dinámico post-L2
additional_gas      = 500_000 (fixed para verificar proofs + generar seed)
```

**En `requestRandomSeed(...)`**: pasar `msg.value` >= `estimate_random_fee`. Si no alcanza, la tx revertirá. Operator paga el VRF fee en `createDuel()` — presupuestar **0.05 RON por duel** como margen.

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
# 1. Deploy — post-L2: priority_fee 21 gwei mínimo + base_fee dinámico; usar getFeeData() en producción
npx hardhat deploy --network ronin --gasprice 21000000000

# 2. Verify (hardhat-deploy v2 / rocketh — current)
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
| `--gasprice 21000000000` recommended | priority_fee mínimo 21 gwei. Post-L2 hay también base_fee dinámico. CLI flag lo fuerza [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf) |
| Sourcify trailing slash (v1 legacy) | ~~`https://sourcify.roninchain.com/server/`~~ — **eliminado en Sourcify 4.0.0**. Ya no existe API v1. |
| Sourcify v2 (rocketh-verify, current) | Sin trailing slash: `--endpoint https://sourcify.roninchain.com/server` |
| `TransparentProxy` + OZ v5 broken | ProxyAdmin not whitelisted. Use UUPS only via `hardhat-deploy` |
| `@openzeppelin/hardhat-upgrades` breaks | Uses ProxyAdmin internally. Use `hardhat-deploy` para todos los deploys |
| CREATE2 `0x4e59b...` blacklisted | Restricción estaba en fase permisionada pre-L2; verificar post-hardfork si fue levantada |
| No `selfdestruct` | Prohibido por Ronin guidelines |
| No returnbomb | Do not return arbitrary data amounts to callers |
| Public RPC rate limited | HTTP: 100/s, 140k/day. Use dedicated provider for production |
| Skynet RPC **SUNSET** post-L2 | **Migrar a Conduit (core provider oficial de Ronin) + dRPC/Moralis/Tatum/Tenderly/Alchemy/Chainstack/Dwellir** — Skynet ya no disponible |
| Saigon historical queries | `eth_getLogs` no puede abarcar pre/post block 45,528,550 en una sola llamada |
| Mainnet historical queries | `eth_getLogs` no puede abarcar pre/post block 55,577,490 (hardfork L2) en una sola llamada |
| Contract-creating contracts | May need manual review by Sky Mavis |
| `deployments/` must be committed | Required for upgrades and Sourcify re-verification |
| Mainnet requires allowlist | Deployer address must be whitelisted before first deploy |
| VRF gas estimation | VRF callback gas varies — leave headroom in `callbackGasLimit` |
| VRF address post-L2 hardfork | Verificar en docs.roninchain.com/developers/tools/vrf — confirmar addresses post-hardfork |
| hardhat-deploy v2 / rocketh | `from` → `account`, named accounts en `rocketh/config.ts`, ESM modules, deploy en `rocketh/deploy.ts`. Pin del proyecto: hardhat-deploy 2.0.26 / rocketh 0.21.0 (upstream disponible: 2.0.30 / 0.23.1 — ver [Version deltas](#version-deltas--upstream-vs-project-pin)). `--reset` RECHAZADO en fork runs (ADR 014) — usar `--is-fork`. Upstream 0.23.0: non-fork runs rechazan mismatch de chain ID (seguridad); 0.23.1: fix regresivo anvil `--fork-url` (restaurado). |
| Block time post-L2 | **100-200ms** (15× más rápido). Re-medir polling intervals en worker/frontend |

## L2 Migration — Estado Post-Hardfork

Ronin → OP Stack L2 completado el **12 mayo 2026** (block 55,577,490). ~10h downtime, migración exitosa. Ronin ahora es Ethereum L2 (Optimism stack + EigenDA + Conduit sequencer). **Deep dive en [references/l2-migration-prep.md](references/l2-migration-prep.md)**.

**Timeline completo**:
- Saigon → L2: **5 feb 2026, block 45,528,550** ✅ (chain ID L2 = **202601**)
- Mainnet → L2: **12 mayo 2026, block 55,577,490** ✅ Chain ID **2020 sin cambios**.

### Cambios vigentes post-hardfork para CryptoDuels

| Aspecto | Estado actual (post-L2) |
|---------|------------------------|
| Gas model | EIP-1559: `priority_fee` (mín 21 gwei) + `base_fee` dinámico (empieza 1 gwei) |
| Block time | **100-200ms** — re-medir todos los polling intervals en worker y frontend |
| Skynet RPC | **SUNSET** — usar Conduit (core provider de Ronin) + Alchemy/Chainstack/dRPC/Moralis/Tatum/Tenderly/Dwellir |
| VRF coordinator | Confirmar addresses en docs post-hardfork antes de próximo deploy |
| Oracle infra | API3 feeds (Chainlink cesó soporte en Ronin) |
| Tokenomics | RON inflation < 1% (era 20%). "Proof of Distribution" rewards para builders activos |
| Historical queries | NO span block 55,577,490 en `eth_getLogs` (split obligatorio) |

**No cambian**: chain ID 2020, RON gas token, USDC addresses, storage de contratos existentes.

### Checklist post-hardfork (obligatorio antes del primer mainnet deploy)

1. Confirmar VRF coordinator address en `docs.roninchain.com/developers/tools/vrf`
2. RPC en `.env` apunta a provider externo (NO Skynet)
3. Worker: polling intervals ajustados a bloques de 100-200ms
4. Frontend: `query.refetchInterval >= 2000ms` para no saturar el RPC
5. Re-test flujo completo en Saigon (testbed legítimo post-L2) antes de mainnet

> **Hardhat 3.12.0** (Ago 2026): `--grep-exclude` para tests — permite negar filtros de nombre, util para exclusión de tests en CI — [PR #8442](https://github.com/NomicFoundation/hardhat/pull/8442). chokidar actualizado a v5 — reduce warnings de instalación — [PR #8470](https://github.com/NomicFoundation/hardhat/pull/8470). EIP-7843 SLOTNUM experimental (Amsterdam hardfork) — no impacta Ronin pero util si deploy futuro EVM L2 — [PR #8472](https://github.com/NomicFoundation/hardhat/pull/8472).
> **Hardhat 3.11.1**: Removed Hardhat 2 option from `init` — projects now only create with Hardhat 3 — [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.11.1).
> **Hardhat 3.11.0** (Jul 2026): `--gas-stats` y `--snapshot` para deploy cost tracking post-L2. `--snapshot-check` ahora **read-only** (compara gas budgets sin reescribir `.gas-snapshot`), ideal como CI gate — [PR #8391](https://github.com/NomicFoundation/hardhat/pull/8391). Gas cap configurable para tests intensivos (evita OOM) — [PR #8234](https://github.com/NomicFoundation/hardhat/pull/8234). Lazy load dependencies → bootstrap más rápido — [PR #8367](https://github.com/NomicFoundation/hardhat/pull/8367).

### Gas budget snapshot (Hardhat 3.9.1+)

`--snapshot-check` es ahora **read-only**: no reescribe `.gas-snapshot`, solo compara contra el baseline y falla si alguna gas cost aumentó. Esto lo convierte en el CI gate ideal — nunca más se pierde el baseline por un deploy accidental.

```bash
# CI: falla si gas aumenta vs baseline
npx hardhat test --snapshot-check

# Local: generar baseline inicial (solo primera vez)
npx hardhat test --snapshot

# CI con tolerancia al drift (Hardhat 3.13.0+)
npx hardhat test --snapshot-check --tolerance 1
```

### Gas cap configuration (Hardhat 3.11.0+)

Para tests de gas intensivos que causan OOM, configurar gas cap:

```json
// hardhat.config.ts
export default defineConfig({
  solidity: {
    version: "0.8.28",
    settings: {
      // Gas cap para evitar OOM en tests intensivos
      gas: 50000000,
    },
  },
});
```

Ver [PR #8234](https://github.com/NomicFoundation/hardhat/pull/8234).

### `gasEstimationMode` — misleading gas results (Hardhat 3.17.0+)

Hardhat 3.17.0 introduce un nuevo modo por defecto para `eth_estimateGas` llamado `noInternalOutOfGas` ([PR #8501](https://github.com/NomicFoundation/hardhat/pull/8501)). **Previene resultados engañosos de gas cuando llamadas internas se quedan sin gas.**

En CryptoDuels, esto significa que `eth_estimateGas` ahora devolverá un error real en vez de un valor bajo que ignora fallos internos (como `require` dentro de llamadas anidadas). **No requiere cambio de configuración** — el nuevo modo es default. Si tienes tests que dependen de la old behavior (gas low), migra a validar revert directamente.

Configurable por network via EDR config:

```typescript
// hardhat.config.ts — solo si necesitas cambiar el default
export default defineConfig({
  networks: {
    hardhat: {
      // Opciones: "noInternalOutOfGas" (default HH 3.17+) | "allowInternalOutOfGas"
      gasEstimationMode: "noInternalOutOfGas",
    },
  },
});
```

Ver [PR #8501](https://github.com/NomicFoundation/hardhat/pull/8501).

## Hardhat 3.12.0 Features

### `--grep-exclude` for CI

```bash
# CI: run all tests EXCEPT slow or flaky ones
npx hardhat test --grep-exclude "@slow|@flaky|@skip"

# Combine with snapshot-check
npx hardhat test --grep-exclude "@slow" --snapshot-check
```

### hardhat-verify 3.1.0

`verifyContract()` programmatic API with `provider: "sourcify"` and build profiles support:

```typescript
import { verifyContract } from "@nomicfoundation/hardhat-verify";

// Programmatic Sourcify verification (CLI alternative)
await verifyContract({
  address: "0x...",
  contract: "contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
  constructorArguments: [owner, operator, feeRon, feeTreasury, feeOps],
  network: "ronin",
  provider: "sourcify",
});
```

Ver [hardhat-verify docs](https://www.npmjs.com/package/@nomicfoundation/hardhat-verify).

### Hardhat 3.17.0

- New gas estimation mode `noInternalOutOfGas` — more accurate gas estimation for transactions that have internal calls that might run out of gas — [PR #8501](https://github.com/NomicFoundation/hardhat/pull/8501)
- Improved Ethers test performance — faster test execution in Ethers-based tests (Keccak-256 via EDR native) — [PR #8580](https://github.com/NomicFoundation/hardhat/pull/8580)
- Cryptography dependencies update — security patch on underlying crypto libs — [PR #8210](https://github.com/NomicFoundation/hardhat/pull/8210)
- EDR bumped to v0.21.0 — [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0)

### Hardhat 3.18.0

- **Solidity test profiles** — test settings can now vary across environments (local vs CI). Useful for CryptoDuels CI where you may want different fuzz runs or timeouts. [PR #8590](https://github.com/NomicFoundation/hardhat/pull/8590), [test profiles guide](https://hardhat.org/docs/guides/testing/test-profiles)
- **Removed pre-Byzantium hardforks** — `chainstart`, `homestead`, `dao`, `tangerineWhistle`, `spuriousDragon` are no longer accepted in `hardfork`/`hardforkHistory` config. EDR cannot execute them. **No impact for CryptoDuels** (we target post-Byzantium EVM via L2) — [PR #8574](https://github.com/NomicFoundation/hardhat/pull/8574)
- **Ethers secp256k1 via EDR native** — faster `new Wallet()`, `Wallet.createRandom()`, HD derivation, `computeAddress` — [PR #8595](https://github.com/NomicFoundation/hardhat/pull/8595)
- `mocha` updated to `^12.0.0` in init templates only — no impact on our test runner

### Hardhat 3.18.1 (bugfix)

- Fixed `edr-simulated` networks with `forking.enabled: false` starting without L2 predeploys (OP's `GasPriceOracle`, `L1Block`, etc.) — [PR #8631](https://github.com/NomicFoundation/hardhat/pull/8631)
- Fixed Solidity test error formatting — [PR #8636](https://github.com/NomicFoundation/hardhat/pull/8636)

### Version deltas — upstream vs project pin

El proyecto fija las versiones en `contracts/package.json`. Estas son las últimas estables y sus cambios relevantes para CryptoDuels:

| Package | Proyecto (package.json) | Última estable | Cambios relevantes |
|---------|------------------------|----------------|-------------------|
| `hardhat` | `^3.17.0` | **3.18.1** | Test profiles (S), pre-Byzantium hardforks removidos (sin impacto), secp256k1 EDR native (perf) |
| `hardhat-deploy` | `^2.0.26` | **2.0.30** | Chain ID validation en runs non-fork (antes advertía → ahora rechaza, previene deploys a red equivocada). Private keys redactadas en error messages — [release](https://github.com/wighawag/rocketh/releases/tag/hardhat-deploy%402.0.30) |
| `rocketh` | `^0.21.0` | **0.23.1** | 0.22.0: `legacy` transactionType para chains sin EIP-1559. 0.23.0: non-fork runs **rechazan** mismatch de chain ID (seguridad). 0.23.1: fix regresivo de `anvil --fork-url` (restaurado). **BREAKING 0.23.0**: si configuras un `localhost` con `chain: 31337` y anvil reporta otro ID, se rechaza el inicio — [0.23.0 release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.23.0) |
| `@rocketh/verifier` | `0.19.25` → `0.19.28` | **0.19.28** | Patch only — ver [npm](https://www.npmjs.com/package/@rocketh/verifier) |

> **Decision**: actualizar `package.json` a las últimas versiones es una decisión de producto separada. La skill documenta el estado actual del repo (lo que fija `package.json`) y las últimas versiones con sus cambios. El deployer puede elegir actualizar o no; la skill cubre ambos escenarios.

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/hardhat-3-13-0-aug-12-2026-no-breaking.md`](references/hardhat-3-13-0-aug-12-2026-no-breaking.md): Hardhat 3.13.0 (Aug 12, 2026) — No-Breaking, Hardhat 3.15.0 (Sep 7, 2026), Hardhat 3.16.0 (Sep 7, 2026), Hardhat 3.17.0 (Sep 17, 2026), Hardhat 3.18.x (Oct 2026), rocketh 0.21.0 / hardhat-deploy 2.0.26 (Ago 30, 2026), rocketh 0.22.0 / 0.23.x (Oct 2026), Soft Launch Strategy & TDS, Rollback Strategy, Anti-Patterns, Reference Map, Deployment Log.
