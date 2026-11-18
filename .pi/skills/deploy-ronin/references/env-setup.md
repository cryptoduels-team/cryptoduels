# Environment Setup for Ronin Deploys

## .env File Structure

Create a `.env` file in the `contracts/` directory. NEVER commit this file.

```env
# ============================================================
# DEPLOYER & ROLES
# ============================================================

# Private key of the deployer EOA (with 0x prefix)
# For testnet: any funded EOA is fine
# For mainnet: use hardware wallet or KMS — see "Production Key Management" below
DEPLOYER_PRIVATE_KEY=0xabc123...

# Operator address — the EOA that calls createDuel() on behalf of players
# Can be changed post-deploy via setOperator()
OPERATOR_ADDRESS=0x...

# ============================================================
# FEE RECEIVERS — CRITICAL: RON + TREASURY ARE IMMUTABLE
# ============================================================

# 20% of fees → RON ecosystem (staking, buyback, etc.)
# SET ONCE. CANNOT BE CHANGED AFTER DEPLOY.
FEE_RON_ADDRESS=0x...

# 20% of fees → project treasury
# SET ONCE. CANNOT BE CHANGED AFTER DEPLOY.
FEE_TREASURY_ADDRESS=0x...

# 60% of fees → operations (server costs, development)
# Can be changed post-deploy via setFeeReceiverOps()
FEE_OPS_ADDRESS=0x...

# ============================================================
# SAIGON TESTNET (Chain ID: 202601)
# ============================================================
SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc
SAIGON_USDC=0x067FBFf8990c58Ab90BaE3c97241C5d736053F77
# Coordinador propio (ADR-0034). El oficial de Ronin 0xa60c1e07… no cumple en Saigon.
SAIGON_VRF=0x997021d723f3d91fa6491e34c1f980c6352d144b

# ============================================================
# RONIN MAINNET (Chain ID: 2020)
# ============================================================
# Public RPC — OK for deploy, but rate-limited (100 req/s, 140k/day)
# For production operations: use dedicated provider (Conduit, Alchemy, Chainstack, dRPC…)
# NOTE: contracts/ reads MAINNET_RPC_URL (hardhat.config.ts + preflight-deploy.ts).
# RONIN_RPC_URL is the worker/web name — using it here silently falls back to the
# public default and rate-limits your deploy.
MAINNET_RPC_URL=https://api.roninchain.com/rpc
# RONIN_RPC_URL=https://api.roninchain.com/rpc   # solo scripts sueltos que la leen explícitamente
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778

# ============================================================
# OPTIONAL — Overrides de deploy
# ============================================================
# USDC_ADDRESS / VRF_ADDRESS pisan el canonical por chainId en deploy/002_deploy_vault.ts
# ALLOW_IN_PLACE_UPGRADE=true solo si el layout está probado compatible
# SOURCIFY_SERVER_URL=https://sourcify.roninchain.com/server   (sin trailing slash)
# Gnosis Safe multisig for ownership transfer (mainnet only)
MULTISIG_ADDRESS=0x...
```

## .gitignore Entry

Ensure `contracts/.gitignore` (or root `.gitignore`) includes:

```gitignore
# Environment files — NEVER commit
.env
.env.local
.env.*.local
```

## Using .env in hardhat.config.ts

The deploy scripts in `solidity-ronin/references/uups-hardhat-deploy.md` already reference `process.env.*` via `dotenv`:

```typescript
import "dotenv/config";
// process.env.DEPLOYER_PRIVATE_KEY is now available
```

Hardhat config reads these in the `networks` section — see `solidity-ronin` skill for the full config.

## Production Key Management

### Testnet (Saigon)

Raw private key in `.env` is acceptable for testnet. Fund from faucet.

### Mainnet — Options by Security Level

| Level | Method | Setup |
|-------|--------|-------|
| Minimum | `.env` with restricted file permissions | `chmod 600 .env`, single-machine access |
| Recommended | Hardware wallet (Ledger/Trezor) | Use `@nomicfoundation/hardhat-ledger` plugin |
| Enterprise | Cloud KMS (AWS/GCP) | Custom signer via ethers.js `AbstractSigner` |

**After ownership transfer to multisig**, the deployer key is only needed for future implementation deploys (upgrade). Store it offline.

### Key Rotation

The deployer key cannot be "rotated" — it's the EOA that deployed. But after ownership transfer:
1. The deployer has no special privileges on the contract
2. Only the multisig (new owner) can call admin functions
3. For upgrades: multisig proposes + executes, or a new deployer with allowlist deploys the implementation

## RPC Configuration

### Saigon Testnet

Public RPC is sufficient for all testnet operations:
- URL: `https://saigon-testnet.roninchain.com/rpc`
- Rate limits: same as mainnet but enforcement is lighter
- WebSocket: `wss://saigon-testnet.roninchain.com/ws` (requires API key for production use)

### Ronin Mainnet

| Use Case | RPC | Notes |
|----------|-----|-------|
| One-off deploy | Public RPC | 100 req/s, 140k/day — enough for deploy |
| Backend worker (production) | Dedicated provider | Contact Ronin for dedicated endpoint |
| WebSocket events | `wss://api.roninchain.com/ws` | Requires `X-API-Key` header |

**Dedicated provider request**: Through Ronin's partner program or paid RPC providers that support Ronin.

### Third-party RPC Alternatives (post-Skynet sunset)

Skynet RPC is deprecated post-L2. Recommended alternatives:

| Provider | Type | URL | Notes |
|----------|------|-----|-------|
| Ankr | Público gratuito | `https://www.ankr.com/rpc/ronin/` | Sin API key, rate limit razonable |
| QuickNode | Pago | `https://www.quicknode.com/chains/ronin` | High-throughput, dedicated endpoint |
| GetBlock | Pago | `https://getblock.io/chains/ronin/` | Free tier disponible, multi-chain |
| Conduit | Oficial Ronin | Contacto via Ronin partner program | Core provider oficial, mejor performance |
| Alchemy/Chainstack/dRPC | Pago | Ver sitio web | Soporte Ronin varía — verificar compatibilidad |

Para producción del worker backend, se recomienda un endpoint dedicado (QuickNode o Conduit). El RPC público es suficiente para deploys puntuales (100 req/s, 140k/día).

## Verification Checklist

Before running deploy, verify your `.env`:

```bash
# Quick sanity check (does NOT print secrets)
cd contracts
node -e "
  require('dotenv').config();
  const required = ['DEPLOYER_PRIVATE_KEY', 'OPERATOR_ADDRESS', 'FEE_RON_ADDRESS', 'FEE_TREASURY_ADDRESS', 'FEE_OPS_ADDRESS'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) { console.error('MISSING:', missing.join(', ')); process.exit(1); }
  console.log('All required vars present.');
  console.log('Deployer:', new (require('ethers')).Wallet(process.env.DEPLOYER_PRIVATE_KEY).address);
"
```
