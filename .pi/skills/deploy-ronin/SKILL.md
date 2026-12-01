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
  Triggers on deploy, deployment, Saigon, mainnet, Ronin, hardhat deploy, rocketh, verify-sourcify,
  Sourcify, verify, allowlist, post-deploy, setTier, ownership, upgrade, L2, OP Stack, env,
  private key, faucet, gas price, EIP-1559, base fee, eth_feeHistory, Gas Suggestion API, flashblocks,
  preconfirmation, health check, tier configuration, TVL cap, soft launch, TDS, verified domain.
trigger: "cuando deploys contratos, configures .env, verifiques en Sourcify, o hagas post-deploy init"
scope: contracts
verified: 2026-12-01
auto_invoke:
  - "deploy en Saigon/mainnet"
  - "verificar en Sourcify"
  - "configurar post-deploy (setTier, ownership)"
  - "verify-sourcify"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/deploy/**"
    - "**/.env*"
    - "**/hardhat.config.*"
    - "**/deployments/**"
    - "**/rocketh/**"
  bashPattern:
    - "deploy:saigon"
    - "deploy:mainnet"
    - "verify-sourcify"
    - "hardhat deploy"
  priority: 85
---

## Context Economy

> **Lazy-load**: NO leas sub-files upfront. `references/env-setup.md` (configurando `.env`), `references/l2-migration-prep.md` (post-hardfork mainnet — completado 12mayo2026), `references/launch-strategy.md` (T-2/T-4 pre-launch mainnet). Reading all eagerly wastes context.

# Deploy Ronin — CryptoDuels Deployment Operations

> **Verificado: 2026-12-01** (refresh mensual). OZ v5.7.0. hardhat `^3.21.2` / hardhat-deploy `^2.3.0` / rocketh `^0.26.2` (pineados en `contracts/package.json`). Sourcify: instancia global v2 + endpoint Ronin. VRF: piso 21 gwei de `gasPrice`, recomendado `basefee * 2 + 20 gwei`. EIP-1559 activo en Saigon y mainnet.
> **Upstream actual (2026-11-18):** hardhat 3.22.0, hardhat-deploy 2.4.0, rocketh 0.26.3, `@rocketh/verifier` 0.19.34 (no instalado aquí) — ver [Version deltas](#version-deltas--upstream-vs-project-pin).
> **Mainnet L2 hardfork: COMPLETADO** el 12 mayo 2026, block 55,577,490. Ronin ahora es Ethereum L2 (OP Stack + EigenDA). Chain ID **2020 sin cambios**.
> **Saigon ya es L2** desde 5 feb 2026 (block 45,528,550, chain ID 202601 — el chain ID L1 anterior 2021 quedó retired).
> **hardhat-deploy v2 / rocketh**: el deploy real es `pnpm deploy:saigon` / `pnpm deploy:mainnet` → `preflight-deploy.ts` (red + chain ID + `DEPLOYER_PRIVATE_KEY` + `CONFIRM_MAINNET_DEPLOY`) → `hardhat deploy --network <net> --skip-prompts --no-compile`. Los fees de rocketh no heredan el `gasPrice` de `hardhat.config.ts`: viven en `contracts/rocketh/tx-fees.ts` (`RONIN_TX_FEES`). **NO existe `pnpm rocketh-verify`** en este repo (`@rocketh/verifier` no está instalado): la verificación real son los dos scripts de [Verify on Sourcify](#step-3-verify-on-sourcify).

> **Nota rocketh monorepo**: hardhat-deploy v2 migró al monorepo [wighawag/rocketh](https://github.com/wighawag/rocketh) con packages `@rocketh/core`, `@rocketh/viem`, `@rocketh/verifier`, `@rocketh/hardhat`. Named accounts migran de `hardhat.config.ts` a `rocketh/config.ts` (aquí `accounts.deployer` resuelve `privateKey:$DEPLOYER_PRIVATE_KEY` o el índice 0 del nodo local). **`fork run` rechaza `--reset`** ([ADR 014](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)) — previene borrado accidental de deployment records; usar `--is-fork`. Además `contracts/rocketh/deploy-guard.ts` rechaza en duro: runs fork, chain ID distinto de 202601/2020, y chain 2020 sin `CONFIRM_MAINNET_DEPLOY=true`.

## Current Deployments (Saigon — actualizar tras cada deploy)

| Contract | Address | Status |
|----------|---------|--------|
| `CryptoDuelsVault` (proxy) | `0x7779d43095d3eee830b77aee9914e340d4253f20` | Deployed (fuente: `contracts/deployments/saigon/CryptoDuelsVault.json` + `packages/shared`) |
| `GameResolver` | `0xced36bca3fcd83e8ac518726721f22a028a9e8d7` | Deployed |
| `VRFCoordinator` (propio, ADR-0034) | `0x68c8ff697d99317a2f62ef96c4d33a8ab39e5776` | Redeployed 2026-11-21 (guard ZeroRefundAddress); vault rebind v12, block 58012042. Fuente única: `packages/shared/src/constants/addresses.ts` |
| Mainnet Vault | `undefined` en `packages/shared` | Pending deploy (no `0x0`, no `''`) |
| Mainnet GameResolver | `undefined` en `packages/shared` | Pending deploy |

> **La fuente única es el repo, no esta tabla**: `packages/shared/src/constants/addresses.ts` y `contracts/deployments/<net>/`. Si esta tabla y el repo discrepan, gana el repo y esta tabla es el bug.

> **Drift check obligatorio**: tras CADA deploy, sincronizar `packages/shared/src/constants/addresses.ts` (campos `vault`, `gameResolver`, `vrf`) y correr `pnpm --filter contracts run ledger:check` — falla cuando `implementation-ledger.json` y la cadena no coinciden. El tipo es `Address | undefined` a propósito (política anti-lie): nunca `'' as 0x${string}`. Ver [Address Drift Sync](#address-drift-sync-crítico-post-deploy) abajo.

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
| 1 | All tests pass | `pnpm --filter contracts test` — zero failures |
| 2 | Coverage > 95% on Vault | `pnpm --filter contracts run test:coverage` |
| 3 | Gas budgets OK | `pnpm --filter contracts run test:gas` |
| 4 | Slither clean (no high/medium) — Aderyn retirado 2026-11-30 | `pnpm exec slither .` (local) o `slither.yml` (CI) |
| 4a | Storage layout intact (si tocas storage o ABI) | `pnpm --filter contracts run storage:check` · `pnpm check:abi-parity` |
| 4b | Reglas de deploy (`.env`, allowlist, gas) | `pnpm --filter contracts run test:guard` |
| 5 | Deployer address funded with RON | Saigon: faucet. Mainnet: buy RON |
| 6 | `.env` configured | See [Environment Setup](#environment-setup) |
| 7 | Mainnet only: `CONFIRM_MAINNET_DEPLOY=true` y deployer en allowlist | `preflight-deploy.ts` lo exige — see [Deploy Mainnet](#deploy-mainnet) |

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
SAIGON_VRF=0x68c8ff697d99317a2f62ef96c4d33a8ab39e5776  # coordinador propio (ADR-0034). El oficial 0xa60c1e07… no cumple

# Mainnet
MAINNET_RPC_URL=https://api.roninchain.com/rpc      # lo leen hardhat.config.ts y preflight-deploy.ts
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778

# === Overrides opcionales (deploy/002_deploy_vault.ts) ===
# USDC_ADDRESS=0x...                 # pisa el canonical por chainId
# VRF_ADDRESS=0x...                  # pisa el canonical por chainId
# ALLOW_IN_PLACE_UPGRADE=false       # true solo con layout probado compatible
# SOURCIFY_SERVER_URL=https://sourcify.roninchain.com/server
```

> **Nombres exactos**: `contracts/` lee **`MAINNET_RPC_URL`**; `RONIN_RPC_URL` es del worker y del web (`NEXT_PUBLIC_RONIN_RPC_URL` ahí). Copiar el nombre equivocado no falla — cae al default público y rate-limitea el deploy. Lista completa: `contracts/.env.example`.

**Key security rules:**
- `.env` MUST be in `.gitignore` — NEVER commit
- Mainnet production: use hardware wallet or KMS, not raw private key
- Triple-check fee addresses — `feeReceiverRON` and `feeReceiverTreasury` are **IMMUTABLE** after deploy

## Pre-Deploy Checklist

Run through this checklist before every deploy. Skip nothing.

| # | Item | Command / Verification |
|---|------|----------------------|
| 1 | Tests pass 100% | `pnpm --filter contracts test` |
| 2 | Coverage > 95% (Vault) | `pnpm --filter contracts run test:coverage` |
| 3 | Gas within budget | `pnpm --filter contracts run test:gas` |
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

## Gas model post-EIP-1559 (Ronin) — el método, no el número

**EIP-1559 está activo en Saigon y en mainnet.** Mainnet se activó en el bloque **43,447,600** (17-mar-2026) y el hardfork L2 del 12-may-2026 no lo revirtió. Fuente: [docs.roninchain.com/developers/network/eip-1559](https://docs.roninchain.com/developers/network/eip-1559/).

| Época | Precio mínimo válido |
|-------|----------------------|
| Pre-1559 | 20 gwei, fijos |
| **Post-1559 (hoy)** | **20 gwei de priority fee + base fee**; la base fee arranca en 1 gwei y sube con congestión |

Una tx por debajo del mínimo se **descarta** (no revierte: desaparece). Un total de 20 gwei ya no es un precio válido.

### Detectar el modelo antes de firmar

```bash
curl -s -X POST https://api.roninchain.com/rpc -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"eth_feeHistory","params":[1,"latest",[]],"id":1}'
# baseFeePerGas != "0x0" → EIP-1559 activo. "0x0" → todavía no.
```

Equivalente en cliente: `provider.getFeeData()` (ethers) / `publicClient.estimateFeesPerGas()` (viem).

### Fórmula (Gas Suggestion API, tier medium)

```
base_fee_per_gas = max(1 gwei, avg_20_base_fee) * 2
max_priority_fee = max(20 gwei, avg_20_tips)
max_fee_per_gas  = base_fee_per_gas + max_priority_fee
```

Tier high: tip medium × 1.2. Fuente: [Gas Suggestion API](https://docs.roninchain.com/developers/network/eip-1559/gas-suggestion).

### Dónde vive el gas en ESTE repo (no improvisar)

| Camino | Implementación | Regla vigente |
|--------|----------------|---------------|
| Deploy Saigon | `contracts/hardhat.config.ts` → `nets.saigon.gasPrice = 100 gwei` | Único valor fijo del repo, testnet only: Saigon rechaza 21 gwei como underpriced. Hardhat 3 ya **no** tiene flag `--gasprice`; el fee es configuración de red ([config reference](https://hardhat.org/docs/reference/configuration)) |
| Deploy mainnet | `contracts/hardhat.config.ts` → `nets.mainnet` sin `gasPrice` | `"auto"` es el default de Hardhat 3: usa `eth_feeHistory` para `maxFeePerGas`+`maxPriorityFeePerGas` en redes EIP-1559 |
| Txs de rocketh | `contracts/rocketh/tx-fees.ts` → `RONIN_TX_FEES` = 150 / 40 gwei | rocketh crea su propio client viem y **no hereda** `gasPrice` de `hardhat.config.ts`; sin esto Saigon responde `transaction underpriced` |
| Operator (createDuel, emergencyCancel) | `apps/worker/src/operator/nonce-queue.ts` → `publicClient.estimateFeesPerGas()`, caps en `rbf.ts` | Nunca hardcodear: el piso lo pone la red, el techo la política (100 gwei priority / 200 gwei max en RBF) |
| VRF fee | `apps/worker/src/duels/vrf-fee-estimator.ts` → `block.baseFeePerGas + vault.vrfGasPriceOffset()` | Piso **21 gwei** del coordinador; offset admin-tunable (default 30 gwei, bounds [1,500]) — leerlo en cada estimación, no cachearlo |

> **Reconciliación con AGENTS.md**: la regla «gas SIEMPRE `provider.getFeeData()`, floor de prioridad 20 gwei» sigue vigente y describe exactamente este modelo — `getFeeData()`/`estimateFeesPerGas()` es la única forma de obtener la base fee, y los 20 gwei son el **priority fee**, no el total. No hay contradicción: lo que la regla prohíbe es hardcodear el total.

## Flashblocks (pre-confirmaciones ~250 ms)

Ronin mainnet y Saigon emiten pre-confirmaciones del sequencer cada ~250 ms **sobre el RPC estándar**: no hay endpoint ni método nuevo ([docs](https://docs.roninchain.com/developers/network/flashblocks)).

- **Leer**: pasar `"pending"` como block tag en los métodos que lo soportan (`eth_getBalance`, `eth_getCode`, `eth_getStorageAt`, `eth_getTransactionCount`, `eth_getTransactionReceipt`, `eth_getLogs`, `eth_call`, `eth_estimateGas`, `eth_simulateV1`). En viem: `experimental_preconfirmationTime: 250` en `defineChain` hace que las acciones usen `"pending"` por defecto.
- **No es settlement**: si el sequencer reorganiza, lo que viste en `pending` puede cambiar o desaparecer. Señal rápida para UX; **settlement en bloque confirmado**.
- **En CryptoDuels**: el arte de leer en `pending` es lo que permite que frontend y worker pinten el duelo en ~250 ms sin esperar bloque; el estado que mueve dinero (`DuelResolved`, balances de escrow, retiros) se decide con el recibo en bloque confirmado. El WS notifica, la cadena manda. Con bloques de 100-200 ms, un `refetchInterval < 2000ms` satura el RPC.

## Deploy Saigon (Testnet)

### Step 1: Fund deployer

Get testnet RON from the faucet: `https://faucet.roninchain.com` (5 requests/day limit).

### Step 2: Deploy

```bash
pnpm --filter contracts deploy:saigon
# encadena: preflight-deploy.ts saigon → compile → clean:deploy →
# hardhat deploy --network saigon --skip-prompts --no-compile
```

**Gas**: no se pasa por CLI. `nets.saigon.gasPrice = 100 gwei` vive en `contracts/hardhat.config.ts` (valor fijo, testnet: Saigon rechaza 21 gwei como underpriced) y las txs de rocketh usan `RONIN_TX_FEES` de `contracts/rocketh/tx-fees.ts`. El modelo completo está en [Gas model post-EIP-1559](#gas-model-post-eip-1559-ronin--el-método-no-el-número) — **no añadas `--gasprice`**: Hardhat 3 no tiene ese flag, y un total hardcodeado ignora la base fee.

Si un script se invoca a mano (`hardhat deploy --network saigon`) el preflight no corre, pero `contracts/rocketh/deploy-guard.ts` sí: rechaza forks, chain IDs ajenos y chain 2020 sin `CONFIRM_MAINNET_DEPLOY=true`.

### Step 3: Verify on Sourcify

Sourcify server **4.4.1** (release 2026-11-30; también monitor 1.6.8 / database 2.16.1) — **API v1 eliminada**, solo v2 (`/v2/verify/metadata`) ([PR #2877](https://github.com/argotorg/sourcify/pull/2877), [releases](https://github.com/argotorg/sourcify/releases)). El repo canónico se movió a [argotorg/sourcify](https://github.com/argotorg/sourcify) (`ethereum/sourcify` redirige) y el paquete npm `@ethereum-sourcify/verification` está **deprecado** ([registry](https://registry.npmjs.org/@ethereum-sourcify/verification)): no lo instales — la verificación es la API REST v2 o el CLI, como abajo. Dos caminos reales en este repo:

```bash
# A) Instancia global de Sourcify v2 — el camino cableado y probado
cd contracts && npx tsx scripts/verify-sourcify.ts              # --address 0x… | --dry-run

# B) Verificación programática (integrable en CI o post-deploy)
cd contracts && npx hardhat run scripts/post-deploy/verify-programmatic.ts --network saigon
```

> **¿Por qué la global y no la de Ronin?** `scripts/verify-sourcify.ts` documenta el motivo medido: `sourcify.roninchain.com` responde a clientes máquina con un **challenge de Cloudflare (HTTP 403 + JS)**, así que un script no puede enviar ahí; la instancia global lista Ronin Saigon (`chainId 202601`) y responde la misma API sin challenge. Con `verify-programmatic.ts` puedes apuntar a la de Ronin con `SOURCIFY_SERVER_URL`.

> **Ruta de las docs oficiales** (para verificación manual, requiere el task `sourcify` de hardhat-deploy): `hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network ronin` — [docs](https://docs.roninchain.com/developers/smart-contracts/verify). Foundry: `forge verify-contract --verifier sourcify --verifier-url https://sourcify.roninchain.com/server/ --chain-id <CHAIN> <ADDRESS> <CONTRACT>`.

> **No existe `pnpm rocketh-verify` en este repo** (`@rocketh/verifier` no está instalado). Si se añade en el futuro, re-verifica sin re-deployar usando los metadatos de cada deploy.

### Step 4: Commit artifacts

```bash
git add contracts/deployments/saigon/
git commit -m "chore(deploy): add Saigon deployment artifacts"
```

The `contracts/deployments/` directory contains proxy addresses and implementation addresses needed for future upgrades. Always commit these (el `.gitignore` no los excluye; un artefacto de deploy no commiteado rompe el siguiente upgrade).

> **Deploy script details**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the full hardhat-deploy UUPS pattern. Do NOT write deploy scripts here.

## Post-Deploy Initialization

After deploy, the contract is live but has no tiers configured. Run these scripts in order.

### 1. Configure Tiers

```bash
cd contracts && npx hardhat run scripts/configure-tiers.ts --network saigon
```

El script no hardcodea importes: lee `TIERS` de `packages/shared/src/constants/tiers.ts` (fuente única) y llama `setTier(id, entryAmount, feeBps, true)` por cada tier — 6 tiers, 1/5/10/25/50/100 USDC con 1000/600/500/400/300/250 bps. El tope es `MAX_FEE_BPS = 1000` y `fee-cap-parity.test.ts` falla si shared y el contrato driftean. Requiere `DEFAULT_ADMIN_ROLE` sobre el vault.

> Los importes son USDC de **6 decimales**: `parseUnits(valor, 6)`. Nunca 18.

### 2. Verify Configuration

```bash
# Read-only: owner, operator/attestor roles, usdc, vrfCoordinator, gameResolver,
# tiers(1..6), fees, isSkillGameType — PASS/FAIL por campo
npx tsx scripts/verify-vault-config.ts

# Health check completo (proxy, tiers, fees, paused, invariante parcial de accounting)
npx hardhat run scripts/health-check.ts --network saigon
```

### 3. Roles y entorno (mainnet)

```bash
npx hardhat run scripts/post-deploy/validate-env.ts            # .env completo y sin placeholders
npx hardhat run scripts/post-deploy/separate-attestor-role.ts   # rol de attestor separado del deployer
```

> Los scripts `001_set_tiers.ts` / `002_verify_config.ts` / `003_transfer_ownership.ts` de versiones anteriores de esta skill **no existen**. Los reales son los de arriba.

## Address Drift Sync (CRÍTICO post-deploy)

Tras CADA deploy, sincroniza el archivo de constantes compartidas. **Sin este paso, frontend y worker siguen apuntando al contrato viejo y los duelos se rompen en runtime.**

```typescript
// packages/shared/src/constants/addresses.ts — forma real (tipo: Address | undefined)
export const ADDRESSES = Object.freeze({
  mainnet: Object.freeze<CanonicalChainAddresses>({
    chainId: 2020,
    usdc: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc',
    vrf: '0x16a62a921e7fec5bf867ff5c805b662db757b778',        // Ronin VRF oficial
    vault: undefined,          // pendiente de deploy — NUNCA '' as 0x${string}
    gameResolver: undefined,
  }),
  saigon: Object.freeze<CanonicalChainAddresses>({
    chainId: 202601,
    usdc: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77',
    vrf: '0x68c8ff697d99317a2f62ef96c4d33a8ab39e5776',          // coordinador propio, ADR-0034
    vault: '0x7779d43095d3eee830b77aee9914e340d4253f20',
    gameResolver: '0xced36bca3fcd83e8ac518726721f22a028a9e8d7',
  }),
} as const);
```

**Por qué `undefined` y no `''`**: `'' as 0x${string}` es una mentira del compilador — el tipo dice «address válida» y el runtime tiene vacío. Fue la causa raíz de un refactor completo; no la reintroduzcas.

**Verificación obligatoria post-update**:

```bash
cd contracts
# 1. Direcciones de los artefactos de deploy
node -e "const d = require('./deployments/saigon/CryptoDuelsVault.json'); console.log('Vault proxy:', d.address);"
node -e "const d = require('./deployments/saigon/GameResolver.json'); console.log('GameResolver:', d.address);"

# 2. Gate real: falla si implementation-ledger.json y la cadena no coinciden
pnpm --filter contracts run ledger:check
```

> **Trampa medida**: el proxy no cambia de dirección cuando cambia la implementación — un `CryptoDuelsVault_Implementation.json` viejo es invisible para cualquier comparación de direcciones (el record llegó a ir 5 semanas por detrás). Por eso manda `implementation-ledger.json` y su gate, no esta tabla.

## VRF Native Pricing (Ronin)

Ronin VRF cobra **service charge + fulfillment gas**. NO es subscription como Chainlink.
Fuente: [Ronin VRF Docs](https://docs.roninchain.com/developers/tools/vrf).

```
estimate_random_fee = service_charge (0.01 USD en RON) + (gas_price × (callbackGasLimit + 500_000))
gas_price           >= 21 gwei (mínimo que acepta el coordinador)
gas_price recomendado por Ronin = basefee * 2 + 20 gwei
additional_gas      = 500_000 (fixed para verificar proofs + generar seed)
```

**El `gas_price` de la petición se fija al pedir, no al cumplir** — una subida de gas entre ambos no rompe la cuenta. El oráculo cumple y **devuelve el sobrante** (el refund es menor que el `fulfillment_gas_fee`, no igual).

**En `requestRandomSeed(...)`**: pasar `msg.value` >= `estimate_random_fee`. Si no alcanza, la tx revierte. El operator paga el VRF fee en `createDuel()`.

**En este repo** (`apps/worker/src/duels/vrf-fee-estimator.ts`): no se inventa el fee — cascada `coordinator.estimateRequestRandomFee(callbackGasLimit, gasPrice)` → `vault.vrfFeeFallback()` → constante `0.5 RON` como último recurso, con buffer 150%. El `gasPrice` sale de `block.baseFeePerGas + vault.vrfGasPriceOffset()` (offset admin-tunable, default 30 gwei, bounds [1,500]) y se aplica un **piso de 21 gwei** antes de llamar. El `VRF_FEE_FALLBACK_CONST` solo entra si fallan las dos lecturas, y solo se toca con `setVrfFeeFallback` (sin redeploy del worker).

**Headroom en `callbackGasLimit`**: el estimador pide la cuota con `VRF_CALLBACK_GAS_LIMIT = 500_000n`. Si añades game resolvers, re-mide en vez de adivinar:

```bash
cd contracts && npx tsx scripts/measure-vrf-cost.ts   # lee RandomSeedRequested.fee vs Fulfilled.paymentAmount/refundAmount
```

> **Saigon no usa el oráculo de Ronin** (ADR-0034): `0xa60c1e…` recibió 5 peticiones en ~4,6 días y cumplió cero; la randomness la sirve nuestro `VRFCoordinator` (`0x68c8ff69…5776`). Medido el 2026-11-16 sobre Saigon: **0,002226 RON** de mediana por cumplimiento. Mainnet sigue con el coordinador oficial de Ronin (`0x16a62a…b778`, 123/123 cumplidas, p50 ~5 bloques ≈ 10 s). Detalle: `docs/runbooks/vrf-fee-calibration.md` y `docs/runbooks/vrf-coordinator-deploy.md`.

## Health Check Post-Deploy

| # | Check | How | Expected |
|---|-------|-----|----------|
| 1 | Proxy responds | Call `vault.owner()` | Returns deployer address |
| 2 | Implementation correct | `vault.getAddress()` matches `deployments/` artifact | Proxy address, not impl |
| 3 | Tiers configured | `vault.tiers(1)` … `.tiers(6)` | 6 tiers, amount + feeBps + active=true |
| 4 | VRF connected | `vault.vrfCoordinator()` | Mainnet: `0x16a62a…b778`. Saigon: `0x68c8ff69…5776` |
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
# 1. Deploy — el preflight exige CONFIRM_MAINNET_DEPLOY=true y RPC con el chain ID correcto
CONFIRM_MAINNET_DEPLOY=true pnpm --filter contracts deploy:mainnet

# 2. Verify (Sourcify v2 — ver Step 3 de Saigon)
cd contracts && npx hardhat run scripts/post-deploy/verify-programmatic.ts --network mainnet

# 3. Post-deploy init (mismos scripts, otra red)
npx hardhat run scripts/configure-tiers.ts --network mainnet
npx tsx scripts/verify-vault-config.ts
npx hardhat run scripts/health-check.ts --network mainnet

# 4. Commit artifacts
git add contracts/deployments/mainnet/
git commit -m "chore(deploy): add mainnet deployment artifacts"
```

> La key de red real en `contracts/hardhat.config.ts` es **`mainnet`** (no `ronin`). Algunos docstrings de scripts dicen `--network ronin`: es texto viejo, el CLI resolvería a la red por defecto.

### Ownership Transfer (Mainnet Only)

El vault es `AccessControl`, no `Ownable`: **no hay `transferOwnership`**. Se transfiere `DEFAULT_ADMIN_ROLE` al multisig.

```bash
# Dry-run primero (read-only), luego ejecución real
DRY_RUN=true npx hardhat run scripts/post-deploy/transfer-ownership.ts --network mainnet
npx hardhat run scripts/post-deploy/transfer-ownership.ts --network mainnet
```

El script exige `MULTISIG_ADDRESS` + `VAULT_ADDRESS` y termina con `grantRole(DEFAULT_ADMIN_ROLE, multisig)` + `revokeRole(DEFAULT_ADMIN_ROLE, deployer)`. Flujo Safe completo (propose/confirm/execute, UUPS upgrade vía multisig): skill `gnosis-safe-multisig`.

> **Irreversible**: transferir `DEFAULT_ADMIN_ROLE` a una dirección equivocada deja el proxy sin admin y sin ruta de upgrade. Confirmación humana explícita antes de ejecutar (AGENTS.md).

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
# 0. Storage layout compatible (obligatorio si tocas storage)
pnpm --filter contracts run storage:check

# 1. Upgrade por script versionado — el patrón del repo, no `hardhat deploy --tags`
#    (preflight → guard activeDuelCount == 0 → storage-layout check →
#     deploy impl → upgradeToAndCall(newImpl,'0x') → post-verify ERC-1967)
npx hardhat run scripts/upgrade-vault-v12-vrf-coordinator.ts --network saigon

# 2. Verificar la nueva implementación (Sourcify v2)
npx tsx scripts/verify-sourcify.ts --address <NEW_IMPL>

# 3. Config preservada + ledger al día
npx tsx scripts/verify-vault-config.ts
pnpm --filter contracts run ledger:check

# 4. Mainnet: el multisig ejecuta el upgrade vía Gnosis Safe
```

> Los scripts de upgrade se numeran por versión del contrato (`upgrade-vault-v7…v12`) y cada uno lleva sus guards dentro: idempotencia, `activeDuelCount == 0`, verificación del coordinador nuevo y post-verify del slot ERC-1967. Copia el último, no inventes el flujo.

> **Upgrade script pattern**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the hardhat-deploy upgrade detection mechanism.

**Mainnet upgrades**: If ownership was transferred to multisig, the upgrade transaction must be proposed and executed through Gnosis Safe, not directly from deployer.

## Ronin-Specific Deploy Gotchas

| Gotcha | Solution |
|--------|----------|
| `transaction underpriced` al deployar | El mínimo post-1559 es **20 gwei priority + base fee**. Saigon rechaza 21 gwei: por eso `nets.saigon.gasPrice = 100 gwei` y `RONIN_TX_FEES` (150/40) — ver [Gas model](#gas-model-post-eip-1559-ronin--el-método-no-el-número) |
| Gas en mainnet | `nets.mainnet` sin `gasPrice` → Hardhat usa `eth_feeHistory` ("auto"). No fijes un total: ignora la base fee. [docs EIP-1559](https://docs.roninchain.com/developers/network/eip-1559/) |
| Sourcify de Ronin con clientes máquina | `sourcify.roninchain.com` devuelve **403 + challenge de Cloudflare** a scripts. Verificar con `npx tsx scripts/verify-sourcify.ts` (instancia global v2) o apuntar `SOURCIFY_SERVER_URL` |
| Sourcify v2 (endpoint) | `https://sourcify.roninchain.com/server` para `verify-programmatic.ts`; las docs oficiales muestran `/server/` con trailing slash en los comandos de `hardhat sourcify` / `forge verify-contract`. API v1 eliminada en Sourcify 4.0.0 — solo v2 (`/v2/verify/metadata`) |
| `TransparentProxy` + OZ v5 roto | ProxyAdmin no está en la allowlist y el deploy rompe. Usar **UUPS o Beacon** — [docs](https://docs.roninchain.com/developers/smart-contracts/guidelines) |
| `@openzeppelin/hardhat-upgrades` rompe | Usa ProxyAdmin internamente (mismo problema). Usar `hardhat-deploy`/rocketh |
| CREATE2 `0x4e59b…C` blacklisted | Fábrica estándar blacklisted en la fase permissioned; usar la alterna `0x47211409ff98f42834203db289387c71e2275eae` — [guidelines](https://docs.roninchain.com/developers/smart-contracts/guidelines) |
| No `selfdestruct` | Prohibido por Ronin guidelines |
| No returnbomb | Do not return arbitrary data amounts to callers |
| Public RPC rate limited | HTTP: 100/s, 140k/day. Use dedicated provider for production |
| Skynet RPC **SUNSET** post-L2 | **Migrar a Conduit (core provider oficial de Ronin) + Alchemy/Chainstack/dRPC/Moralis/Tatum/Tenderly** — Skynet ya no disponible ([providers](https://docs.roninchain.com/developers/tools/node-providers)) |
| Saigon historical queries | `eth_getLogs` no puede abarcar pre/post block 45,528,550 en una sola llamada |
| Mainnet historical queries | `eth_getLogs` no puede abarcar pre/post block 55,577,490 (hardfork L2) en una sola llamada |
| Contract-creating contracts | May need manual review by Sky Mavis |
| `deployments/` must be committed | Required for upgrades and Sourcify re-verification |
| Mainnet requires allowlist | Deployer address must be whitelisted before first deploy |
| VRF gas estimation | VRF callback gas varies — leave headroom in `callbackGasLimit` |
| VRF address | Mainnet `0x16a62a…b778` (oficial, cumple). Saigon: **coordinador propio** `0x68c8ff69…5776` (ADR-0034), no el `0xa60c1e…` oficial que no cumple |
| hardhat-deploy v2 / rocketh | `from` → `account`, named accounts en `rocketh/config.ts`, ESM, deploy en `rocketh/deploy.ts`. Pin del repo: hardhat `^3.21.2`, hardhat-deploy `^2.3.0`, rocketh `^0.26.2` (upstream: 3.22.0 / 2.4.0 / 0.26.3). `--reset` RECHAZADO en fork runs (ADR 014) — usar `--is-fork`. `deploy-guard.ts` rechaza forks y chain IDs ajenos en runtime |
| Block time post-L2 | **100-200ms** + pre-confirmaciones Flashblocks ~250ms. Re-medir polling intervals en worker/frontend |

## L2 Migration — Estado Post-Hardfork

Ronin → OP Stack L2 completado el **12 mayo 2026** (block 55,577,490). ~10h downtime, migración exitosa. Ronin ahora es Ethereum L2 (Optimism stack + EigenDA + Conduit sequencer). **Deep dive en [references/l2-migration-prep.md](references/l2-migration-prep.md)**.

**Timeline completo**:
- Saigon → L2: **5 feb 2026, block 45,528,550** ✅ (chain ID L2 = **202601**)
- Mainnet → L2: **12 mayo 2026, block 55,577,490** ✅ Chain ID **2020 sin cambios**.

### Cambios vigentes post-hardfork para CryptoDuels

| Aspecto | Estado actual (post-L2) |
|---------|------------------------|
| Gas model | EIP-1559: **20 gwei de priority fee + base fee** dinámico (arranca en 1 gwei) |
| Block time | **100-200ms** + pre-confirmaciones Flashblocks ~250ms — re-medir todos los polling intervals en worker y frontend |
| Skynet RPC | **SUNSET** — usar Conduit (core provider de Ronin) + Alchemy/Chainstack/dRPC/Moralis/Tatum/Tenderly |
| VRF coordinator | Mainnet: oficial `0x16a62a…b778`. Saigon: coordinador propio `0x68c8ff69…5776` por ADR-0034 (el oficial no cumple desde feb 2026) |
| Oracle infra | API3 feeds (Chainlink cesó soporte en Ronin) |
| Tokenomics | RON inflation < 1% (era 20%). "Proof of Distribution" rewards para builders activos |
| Historical queries | NO span block 55,577,490 en `eth_getLogs` (split obligatorio) |

**No cambian**: chain ID 2020, RON gas token, USDC addresses, storage de contratos existentes.

### Checklist post-hardfork (obligatorio antes del primer mainnet deploy)

1. VRF coordinator: mainnet usa el oficial `0x16a62a921e7fec5bf867ff5c805b662db757b778`; en Saigon vamos con coordinador propio (ADR-0034) y su runbook `docs/runbooks/vrf-coordinator-deploy.md`
2. RPC en `.env` apunta a provider externo (NO Skynet)
3. Gas: ningún camino hardcodea el total; `getFeeData()`/`estimateFeesPerGas()` + base fee
4. Worker: polling intervals ajustados a bloques de 100-200ms (pre-confirmaciones ~250ms para lecturas de UX)
5. Frontend: `query.refetchInterval >= 2000ms` para no saturar el RPC
6. Re-test flujo completo en Saigon (testbed legítimo post-L2) antes de mainnet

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

> **En este repo** el gas de los tests lo reporta Foundry (`pnpm --filter contracts run test:gas` → `forge test --gas-report`), no Hardhat. Antes de cablear `--snapshot-check` en CI, confirma que el runner de Hardhat en uso lo soporta — no lo asumas.

### Gas cap configuration (Hardhat 3.11.0+)

Para tests de gas intensivos que causan OOM, configurar gas cap:

```json
// contracts/hardhat.config.ts — forma real del repo (ADR-0028: 0.8.38 + prague + viaIR)
export default defineConfig({
  solidity: {
    version: "0.8.38",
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

> **No instalado en este repo**: `@nomicfoundation/hardhat-verify` no está en `contracts/package.json`. La verificación se hace con `scripts/verify-sourcify.ts` / `scripts/post-deploy/verify-programmatic.ts` (sin dependencia extra). Si algún día se añade, esta es la API.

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
| `hardhat` | `^3.21.2` | **3.22.0** | 3.21-3.22 añade tooling Glamsterdam/EIP-8037 experimental (cheatcodes, `stateGasTracer`) — sin impacto en el deploy a Ronin ([CHANGELOG](https://github.com/NomicFoundation/hardhat/blob/main/packages/hardhat/CHANGELOG.md)). Test profiles (3.18+), `gasEstimationMode` (3.17+) y `--snapshot-check` read-only (3.11+) siguen aplicando |
| `hardhat-deploy` | `^2.3.0` | **2.4.0** | Chain ID validation en runs non-fork (rechaza, no advierte), private keys redactadas en errores — [releases](https://github.com/wighawag/rocketh/releases) |
| `rocketh` | `^0.26.2` | **0.26.3** | `legacy` transactionType para chains sin EIP-1559 (0.22.0), rechazo de chain ID mismatch en non-fork (0.23.0) — **Ronin sí tiene EIP-1559**, así que no uses `legacy` |
| `@rocketh/*` extensiones | `@rocketh/deploy ^0.22.5`, `@rocketh/read-execute 0.23.1`, `@rocketh/proxy ^0.21.6`, `@rocketh/viem ^0.20.5` | — | Versiones independientes por package; no asumas un número único de rocketh |
| `@rocketh/verifier` | **no instalado** | 0.19.34 | Si se instala, habilita `pnpm rocketh-verify`; hoy la verificación es `scripts/verify-sourcify.ts` |
| `@openzeppelin/contracts(-upgradeable)` | `^5.7.0` | 5.7.0 (tag `dev`; el tag `latest` de npm sigue en 5.6.1) | Sin cambios que afecten al patrón UUPS del repo |

> **Decision**: actualizar `package.json` es una decisión de producto separada. La skill documenta el estado actual del repo y las últimas versiones con sus cambios; el deployer puede elegir actualizar o no.

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/hardhat-3-13-0-aug-12-2026-no-breaking.md`](references/hardhat-3-13-0-aug-12-2026-no-breaking.md): Hardhat 3.13.0 (Aug 12, 2026) — No-Breaking, Hardhat 3.15.0 (Sep 7, 2026), Hardhat 3.16.0 (Sep 7, 2026), Hardhat 3.17.0 (Sep 17, 2026), Hardhat 3.18.x (Oct 2026), rocketh 0.21.0 / hardhat-deploy 2.0.26 (Ago 30, 2026), rocketh 0.22.0 / 0.23.x (Oct 2026), Soft Launch Strategy & TDS, Rollback Strategy, Anti-Patterns, Reference Map, Deployment Log.
