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

> **Verificado: 2026-09-08** (refresh mensual). Sourcify v4.1.0 (metadata una vez por compilación, `blocksScanApi` eliminado). VRF fee 21 gwei mínimo. Hardhat 3.16.0 (`hardhat-slang-solx` plugin 5× más rápido). hardhat-deploy 2.0.26 (rocketh 0.21.0, fork runs rechazan `--reset`). @rocketh/verifier 0.19.25 (diagnóstico linking). hardhat-verify 3.1.0 (apiKey opcional en blockscout).
> **Mainnet L2 hardfork: COMPLETADO** el 12 mayo 2026, block 55,577,490. Ronin ahora es Ethereum L2 (OP Stack + EigenDA). Chain ID **2020 sin cambios**.
> **Saigon ya es L2** desde 5 feb 2026 (block 45,528,550, chain ID 202601 — el chain ID L1 anterior 2021 quedó retired).
> **hardhat-deploy v2 / rocketh**: el proyecto usa v2.0.26 + rocketh 0.21.0 (ver `@rocketh/verifier@0.19.25`). Verificación con `pnpm rocketh-verify`. Deploy con `rocketh/deploy.ts`. Ver [Sourcify con hardhat-deploy v2](#sourcify-con-hardhat-deploy-v2) abajo.
> **rocketh 0.21.0 (Ago 2026)**: `env.capturedTransactions` para tracking de txs. Fork runs ahora rechazan `--reset` — protección de deployment records en environments de fork ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)). Si necesitas reset en fork, usar `--reset --force` o borrar el directorio de artifacts manualmente.

> **Nota rocketh monorepo**: hardhat-deploy v2 migró al monorepo [wighawag/rocketh](https://github.com/wighawag/rocketh) con packages `@rocketh/core`, `@rocketh/viem`, `@rocketh/verifier`, `@rocketh/hardhat`. `pnpm rocketh-verify` sigue siendo el CLI oficial. Named accounts migran de `hardhat.config.ts` a `rocketh/config.ts`. Patch-level desde 2.0.20 → 2.0.26 sin breaking changes — ver [hardhat-deploy npm](https://www.npmjs.com/package/hardhat-deploy). rocketh 0.21.0 añade `env.capturedTransactions` y rechaza `--reset` en forks ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)).

## Current Deployments (Saigon — actualizar tras cada deploy)

| Contract | Address | Status |
|----------|---------|--------|
| `CryptoDuelsVault` (proxy) | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` | Deployed |
| `GameResolver` | `0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c` | Deployed |
| Mainnet Vault | TBD | Pending L2 hardfork |
| Mainnet GameResolver | TBD | Pending L2 hardfork |

> **Drift check obligatorio**: tras CADA deploy, sincronizar `packages/shared/src/constants/addresses.ts` (campos `vault`, `gameResolver`). El archivo es la fuente única que consume frontend + worker. Ver [Address Drift Sync](#address-drift-sync) abajo. **Estado actual: DRIFT ACTIVO — el archivo tiene `vault: ''` cuando ya hay Vault desplegado en Saigon.**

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

Sourcify server v4.1.0 (2026-09-01) — metadata una vez por compilación, elimina `blocksScanApi` creation-tx fetcher backend-only, sin breaking para clientes rocketh-verify ([release](https://github.com/argotorg/sourcify/releases/tag/sourcify-server%404.1.0)). API v1 eliminada en v4.0.0 ([PR #2877](https://github.com/argotorg/sourcify/pull/2877)). Solo API v2 (`/v2/verify/metadata`) subsiste.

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
| Sourcify v2 (rocketh-verify, current) | Sin trailing slash: `--endpoint https://sourcify.roninchain.com/server` (Sourcify 4.1.0: metadata una vez por compilación) |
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
| hardhat-deploy v2 / rocketh (current) | `from` → `account`, named accounts en `rocketh/config.ts`, ESM modules, deploy en `rocketh/deploy.ts`. rocketh 0.21.0 + @rocketh/verifier 0.19.25 + hardhat-deploy 2.0.26 |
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

---

## Hardhat 3.14.0 (20 ago 2026) — No-Breaking

EDR usa optionalDependencies por plataforma — install size menor en CI. Fixes: fuzz counterexamples hex, stack traces setUp(), gas snapshot BigInt diffs. **Elimina Holesky (chain 17000)** como chain soportada — irrelevante para Ronin pero evita confusiones en `hardhat.config.ts` si copias configs de otros proyectos.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.14.0).

## Hardhat 3.15.0 (27 ago 2026) — No-Breaking

Compilación de Solidity tests más rápida (parsing en Rust). Templates actualizados: Solidity 0.8.34 + forge-std v1.16.2. Util para contratos CryptoDuels — mejora tiempos de CI en `contracts/`.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0).

## Hardhat 3.16.0 (7 sep 2026, latest) — No-Breaking

Nuevo plugin opt-in `hardhat-slang-solx` — compilador hasta 5× más rápido (no reemplaza solc default). Instalar solo si CI de contracts es bottleneck:

```bash
cd contracts
pnpm add -D @nomicfoundation/hardhat-slang-solx
```

```typescript
// hardhat.config.ts — opt-in
import "@nomicfoundation/hardhat-slang-solx";
```

> **Drift note**: CryptoDuels repo está en Hardhat 3.14.0. Upgrade a 3.16.0 recomendado para CI speedup. Sin breaking changes — `pnpm update hardhat` debería ser suficiente.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0) y [blog announcement](https://blog.nomic.foundation/announcing-slang-solx-a-solidity-compiler-thats-up-to-5x-faster/).

## hardhat-verify 3.1.0

`apiKey` ahora opcional en config `verify.blockscout` — útil para Sourcify-only verification sin configurar blockscout credentials:

```typescript
// hardhat.config.ts
export default defineConfig({
  verify: {
    blockscout: {
      // apiKey is now optional — omit for Sourcify-only
    },
  },
});
```

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/%40nomicfoundation%2Fhardhat-verify%403.1.0).

### Gas budget snapshot (Hardhat 3.9.1+)

`--snapshot-check` es ahora **read-only**: no reescribe `.gas-snapshot`, solo compara contra el baseline y falla si alguna gas cost aumentó. Esto lo convierte en el CI gate ideal — nunca más se pierde el baseline por un deploy accidental.

```bash
# CI: falla si gas aumenta vs baseline
npx hardhat test --snapshot-check

# Local: generar baseline inicial (solo primera vez)
npx hardhat test --snapshot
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

## Hardhat 3.12.0 Features

### `--grep-exclude` for CI

```bash
# CI: run all tests EXCEPT slow or flaky ones
npx hardhat test --grep-exclude "@slow|@flaky|@skip"

# Combine with snapshot-check
npx hardhat test --grep-exclude "@slow" --snapshot-check
```

### hardhat-verify 3.0.22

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

---

## Hardhat 3.13.0 (Aug 12, 2026) — No-Breaking

### `--tolerance` for `--snapshot-check`

Permite drift porcentual entre gas snapshots. Útil cuando gas budgets fluctúan levemente por optimizaciones incrementales o cambios de compiler — el snapshot no falla si el drift está dentro del % configurado.

```bash
# Permitir hasta 2% de drift sobre el baseline
npx hardhat test --snapshot-check --tolerance 2

# CI: solo warning visual, no break
npx hardhat test --snapshot-check --tolerance 1
```

Ver [PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487).

### `configVariable` fallback values

Ahora se puede definir valor por defecto para variables de configuracion que no esten en `.env`:

```typescript
// hardhat.config.ts — si HARDHAT_NETWORK no está definida, usa "saigon"
export default defineConfig({
  networks: {
    [process.env.HARDHAT_NETWORK || "saigon"]: { ... },
  },
});
```

Ver [PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453) y [config docs](https://hardhat.org/docs/guides/configuration-variables#providing-a-default-value).

### EDR mining.interval:0 fix

`mining.interval: 0` ya no es rejected por validation EDR — value válido que deshabilita interval mining ([PR #8486](https://github.com/NomicFoundation/hardhat/pull/8486)).

### Stack traces reducidos

Stack traces de Solidity tests ahora se recogen solo a `-vvvvv`+ (antes `-vvv`+ consumía memoria excesiva en suites grandes) — [PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454).

### HHE27 — Native binding load failure

Nuevo error code `HHE27` para detección de failed native binding loads en `@nomicfoundation/edr` o `@nomicfoundation/solidity-analyzer` — útil para debug de instalaciones corruptas — [PR #8490](https://github.com/NomicFoundation/hardhat/pull/8490).

---

## Hardhat 3.14.0 (20 ago 2026) — No-Breaking

EDR usa optionalDependencies por plataforma — install size menor en CI. Fixes: fuzz counterexamples hex, stack traces setUp(), gas snapshot BigInt diffs. **Elimina Holesky (chain 17000)** como chain soportada — irrelevante para Ronin pero evita confusiones en `hardhat.config.ts` si copias configs de otros proyectos.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.14.0).

## Hardhat 3.15.0 (27 ago 2026) — No-Breaking

Compilación de Solidity tests más rápida (parsing en Rust). Templates actualizados: Solidity 0.8.34 + forge-std v1.16.2. Util para contratos CryptoDuels — mejora tiempos de CI en `contracts/`.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0).

## Hardhat 3.16.0 (7 sep 2026, latest) — No-Breaking

Nuevo plugin opt-in `hardhat-slang-solx` — compilador hasta 5× más rápido (no reemplaza solc default). Instalar solo si CI de contracts es bottleneck:

```bash
cd contracts
pnpm add -D @nomicfoundation/hardhat-slang-solx
```

```typescript
// hardhat.config.ts — opt-in
import "@nomicfoundation/hardhat-slang-solx";
```

> **Drift note**: CryptoDuels repo está en Hardhat 3.14.0. Upgrade a 3.16.0 recomendado para CI speedup. Sin breaking changes — `pnpm update hardhat` debería ser suficiente.

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0) y [blog announcement](https://blog.nomic.foundation/announcing-slang-solx-a-solidity-compiler-thats-up-to-5x-faster/).

## hardhat-verify 3.1.0

`apiKey` ahora opcional en config `verify.blockscout` — útil para Sourcify-only verification sin configurar blockscout credentials:

```typescript
// hardhat.config.ts
export default defineConfig({
  verify: {
    blockscout: {
      // apiKey is now optional — omit for Sourcify-only
    },
  },
});
```

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/%40nomicfoundation%2Fhardhat-verify%403.1.0).

---

## Soft Launch Strategy & TDS

Plan de lanzamiento mainnet con TVL cap progresivo (10k → 50k → ilimitado), activación de tiers escalonada, y registro Trusted Domain System.

**TDS resumen**: submit PR a [axieinfinity/ronin-ecosystem-projects](https://github.com/axieinfinity/ronin-ecosystem-projects). Sin TDS, Ronin Wallet muestra **Unknown badge** (amarillo, disuade usuarios). Con TDS aprobado → **"Mavis' Friends" badge** (verde). Adicionalmente, Ronin Wallet usa **Blockaid dApp scanning** para detectar contratos maliciosos — CryptoDuels debe pasar este scan automáticamente. Tiempo de aprobación: **1–2 semanas**.

> **Proof of Distribution** (nuevo en Ronin post-L2): Sky Mavis lanzo el sistema Proof of Distribution para registar builders y proyectos directamente en Ronin, sin intermediarios. Ver [Proof of Distribution docs](https://docs.roninchain.com/proof-of-distribution/). Complementa el TDS — puedes activar tu perfil de builder on-chain mientras el TDS se aprueba.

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
# 3. Verificar: vault.implementation() === newImpl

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

**Esto requiere**: función `emergencyWithdrawAll(address)` con `onlyOwner` + `whenPaused` + emit eventos. **Diseñarla DESDE V1**, no se puede agregar post-bug sin upgrade primero.

### Pre-deploy: simular rollback

Antes de mainnet, simular en Saigon:
```bash
# 1. Deploy V1
# 2. Simular bug → pause
# 3. Deploy V2 con fix → upgrade
# 4. Verificar state preservado, balances intactos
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
| Ignorar post-hardfork checklist | VRF addresses, RPC, polling intervals — verificar TODO antes del primer mainnet deploy |
| Run post-deploy scripts on wrong network | Always verify `--network` flag matches intent |
| Transfer ownership before health check | Full health check + functional test BEFORE ownership transfer |
| Olvidar sync `addresses.ts` post-deploy | Frontend/worker rompen en runtime con `'0x'` address. Ver [Address Drift Sync](#address-drift-sync) |
| Hardcodear gas en 21 gwei post-L2 | Usar `provider.getFeeData()` o Gas Suggestion API — base_fee es dinámico |
| Seguir usando Skynet RPC en producción | **SUNSET** — migrar a provider externo antes del primer mainnet deploy |
| `eth_getLogs` spanning block 55,577,490 | Split historical queries en mainnet (igual que Saigon en 45,528,550) |

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/env-setup.md](references/env-setup.md) | Complete .env structure, key management, RPC config | Initial setup |
| [references/l2-migration-prep.md](references/l2-migration-prep.md) | OP Stack timeline, gas changes, migration checklist | Pre/post 12mayo2026 mainnet hardfork |
| [references/launch-strategy.md](references/launch-strategy.md) | Soft launch (TVL cap, tier activation), TDS registration, post-L2 considerations | T-2/T-4 semanas pre-launch mainnet |
| `solidity-ronin/SKILL.md` | Deploy scripts, hardhat.config, contract patterns | Writing deploy scripts |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat-deploy UUPS pattern, upgrade scripts | Deploy and upgrade scripts |
| `solidity-testing/SKILL.md` | Pre-deploy tests, coverage, gas reporting | Before any deploy |
| `defi-security/SKILL.md` | Slither, audit checklist, security review | Before mainnet deploy |
| `docs/RONIN.md` | Addresses, RPCs, ecosystem info | General reference |
| `docs/ECONOMY.md` | Tier amounts, fee BPS, distribution | Configuring tiers |

## Deployment Log

Append-only log en `scripts/deployments.log` (formato: `TIMESTAMP | NETWORK | CONTRACT | ADDRESS | TX_HASH`). Pre-deploy: leer para evitar re-deploys. Post-deploy: registrar con `scripts/log-deployment.sh <network> <contract> <address> <txHash>`.
