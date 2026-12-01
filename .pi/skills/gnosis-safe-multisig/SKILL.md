---
name: gnosis-safe-multisig
description: >-
  Gnosis Safe (Safe{Wallet}) multisig deployment and management on Ronin.
  Covers Safe v1.3.0 contract addresses, protocol-kit SDK setup with
  contractNetworks for Ronin, creating new Safes, proposing/confirming/executing
  multisig transactions, UUPS upgrade execution via Safe, and
  multisig.roninchain.com UI workflow.
  Triggers on Safe, multisig, Gnosis, owner, threshold, _authorizeUpgrade,
  transferOwnership, multisig.roninchain.com, governance.
trigger: "cuando se configura ownership multisig o se ejecutan upgrades via Safe"
scope: contracts
auto_invoke:
  - "Deploying or configuring Gnosis Safe on Ronin"
  - "Transferring contract ownership to multisig"
  - "Executing UUPS upgrades via Safe"
  - "Setting up multisig governance for contracts"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*Safe*"
    - "**/*multisig*"
    - "**/*upgrade*"
    - "**/deploy/**"
  bashPattern:
    - "safe"
    - "multisig"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/sdk-examples.md` — load only when implementing Safe SDK code (proposing/confirming/executing transactions programmatically) or wiring TimelockController as a Safe Guard
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Verificado: 2026-12-01** — protocol-kit `8.0.12` (npm `latest`, [NPM](https://registry.npmjs.org/@safe-global/protocol-kit); 8.0.9 añadió GenLayer, 8.0.10 republicó workspace deps, 8.0.12 añade GenLayer Testnet + bump de safe-deployments — patch sin breaking) / api-kit `5.0.4` (latest, sin cambios) / types-kit `4.0.1` (latest) / relay-kit `6.1.6` (npm `latest`, [NPM](https://registry.npmjs.org/@safe-global/relay-kit); 6.1.3 GenLayer + bump de deployments) / safe-deployments `1.37.67` (2026-11-05) / testing-kit `0.4.1` / sdk-starter-kit `4.1.1` (sin changelog público documentado). Safe v1.5.0 released (Module Guards, repo rename a `safe-fndn/safe-smart-account`); v1.4.0 deprecated en favor de v1.4.1. Ronin still on v1.3.0 canonical — `safeVersion: '1.3.0'` MANDATORY. Ver: [v1.5.0 contracts](https://github.com/safe-fndn/safe-smart-account/releases/tag/v1.5.0), [safe-deployments `1.37.67`](https://github.com/safe-global/safe-deployments/releases/tag/v1.37.67), [testing-kit 0.4.1](https://registry.npmjs.org/@safe-global/testing-kit), [sdk-starter-kit 4.1.1](https://registry.npmjs.org/@safe-global/sdk-starter-kit).
> **Ronin Guardian role migration (Jun 2026):** Guardian role moved from Conduit Multisig 1 to RoninConduitOwner eth:0xE9Ad97… (5-of-6 joint Ronin/Conduit Safe: 4 Ronin + 2 Conduit signers). ProxyAdminOwner rotated 2026-05-21. Full L2BEAT Stage 0 audit trail: https://disco.l2beat.com/ui/p/roninnetwork.
> **UI update (May 2026):** `multisig.roninchain.com` ahora hace 301 redirect a `ronin.safe.onchainden.com` (Den-operated). Ambas URLs funcionan; la canónica es la nueva.
> **protocol-kit v7 breaking:** `DEFAULT_SAFE_VERSION` pasó de `1.3.0` → `1.4.1`. Sin `safeVersion: '1.3.0'` explícito, el SDK predice una dirección diferente y falla en Ronin.
> **protocol-kit v8.x (ago 2026) BREAKING:** (1) `declare module 'abitype'` augmentation eliminado — `AddressType` ahora `0x${string}` (viem default, compatible con el stack actual); (2) `chainId` es `bigint` end-to-end en typed data (afecta `calculateSafeTransactionHash` y `JSON.stringify` de typed data); (3) viem bump a ^2.52 + abitype ^1.2.3; (4) Node >= 20, pnpm >= 10.16. Ver [CHANGELOG](https://raw.githubusercontent.com/safe-global/safe-core-sdk/main/packages/protocol-kit/CHANGELOG.md).
> **protocol-kit v8.0.5 (ago 2026):** improved `baseGas` accuracy — cold SLOAD per-signer, corrected ecrecover cost, L2 event encoding cost, ERC20 transfer probe. Afecta `estimateTxBaseGas`. Ver [CHANGELOG](https://raw.githubusercontent.com/safe-global/safe-core-sdk/main/packages/protocol-kit/CHANGELOG.md).
> **protocol-kit v7.1.0 (r71, Apr 2026):** new public exports `SAFE_FEATURES` and `hasSafeFeature` — per-version feature gating instead of string-comparison. See [r71 release](https://github.com/safe-global/safe-core-sdk/releases/tag/r71).
> **api-kit v4.1.0 (r70, Mar 2026) BREAKING → v5.0.3:** API keys now **mandatory** for Transaction Service calls. Must pass `apiKey` or config environment. See [r70 release](https://github.com/safe-global/safe-core-sdk/releases/tag/r70).
> **Safe contracts rename:** `safe-global/safe-contracts` → `safe-fndn/safe-smart-account` (v1.5.0, Jul 3 2026). NPM package también renombrado a `safe-smart-account`. Ver [PR #719](https://github.com/safe-fndn/safe-smart-account/issues/719).
> **Safe v1.5.0 deprecations:** Removed `encodeTransactionData`, deprecated `createProxyWithCallback`, legacy `isValidSignature`. Introduce: Extensible Fallback Handler. See [v1.5.0 release](https://github.com/safe-fndn/safe-smart-account/releases/tag/v1.5.0).

# Gnosis Safe Multisig on Ronin

## 1. Overview

```
Deploy Safe → Transfer ownership to Safe → Propose tx (UI or SDK)
     → Co-signers confirm → Threshold reached → Execute on-chain
```

Safe acts as the `owner` of UUPS proxies. All privileged calls
(`_authorizeUpgrade`, `pause`, `setOperator`, etc.) require multisig approval.

**UI:** https://ronin.safe.onchainden.com (canónica desde May 2026; `multisig.roninchain.com` → 301 redirect a ésta)
**Transaction Service:** https://transaction.multisig.roninchain.com
**Chain ID mainnet:** 2020 | **Chain ID Saigon:** 202601

---

## 2. Ronin Contract Addresses (Safe v1.3.0 — Mainnet 2020)

| Contract | Address |
|---|---|
| GnosisSafe (singleton) | `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552` |
| GnosisSafeL2 (singleton) | `0x3E5c63644E683549055b9Be8653de26E0B4CD36E` |
| GnosisSafeProxyFactory | `0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2` |
| MultiSendCallOnly | `0x40A2aCCbd92BCA938b02010E17A5b8929b49130D` |
| MultiSend | `0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761` |
| FallbackHandler | `0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4` |
| SignMessageLib | `0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2` |
| CreateCall | `0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4` |

> **Saigon (202601):** Not in the official registry — must use `contractNetworks`
> override with the same addresses if they are deployed, or deploy Safe
> contracts manually for testnet testing.

---

## 3. SDK Setup

### Starter Kit (punto de entrada oficial)

La documentación oficial de Safe presenta ahora **Starter Kit** (`@safe-global/sdk-starter-kit`,
`createSafeClient()`) como el punto de entrada de nivel superior que abstrae los kits inferiores
para deploy/sign/confirm/execute y off-chain messages.

> **Fuente:** [Safe SDK Starter Kit docs](https://docs.safe.global/sdk/starter-kit),
> [Send transactions guide](https://docs.safe.global/sdk/starter-kit/guides/send-transactions)

**Evaluación para CryptoDuels en Ronin:** Starter Kit no se considera estable ni recomendado
para el caso de uso principal de CryptoDuels — un Safe v1.3.0 ya desplegado en una chain custom
(Ronin) donde solo se proponen, confirman y ejecutan upgrades UUPS. Starter Kit requiere
configuración de chain Network que, en Ronin, igual termina delegando a `contractNetworks`
de protocol-kit. El overhead de abstracción no justifica la capa extra cuando el team necesita
control explícito sobre `contractNetworks`, `safeVersion`, y la lógica de transacción individual.

**Conclusión:** Starter Kit se documenta aquí como alternativa evaluada, pero **protocol-kit
sigue siendo el camino principal** en esta skill por los tres motivos:

1. Ronin requiere `contractNetworks` explícito — Starter Kit igual lo necesita para chains
   que Safe no conoce.
2. La skill cubre flujo completo (deploy, propose, confirm, execute, upgrade) —
   protocol-kit expone cada paso; Starter Kit lo abstrae a un `createSafeClient()`
   que oculta la lógica de transacción individual.
3. CryptoDuels ya tiene `RONIN_CONTRACT_NETWORKS` definido en
   `packages/shared/src/constants/addresses.ts`; usar protocol-kit directamente
   evita duplicar la configuración en dos capas.

### Protocol-Kit (camino principal para Ronin)

```bash
pnpm add @safe-global/protocol-kit@^8.0.12 \
         @safe-global/api-kit@^5.0.4 \
         @safe-global/types-kit@^4.0.1
```

**Versiones (2026-12-01):** protocol-kit `8.0.12` (npm latest) / api-kit `5.0.4` (latest) / relay-kit `6.1.6` (latest, GelatoRelayPack @deprecated → Safe4337Pack) / sdk-starter-kit `4.1.1` / types-kit `4.0.1` / testing-kit `0.4.1` / safe-deployments `1.37.67`. testing-kit y sdk-starter-kit actualizados (0.3.0→0.4.1 y 4.0.0→4.1.1) — sin changelog público documentado. Los bumps protocol-kit 8.0.9→8.0.12 y relay-kit 6.1.3→6.1.6 son patches sin breaking changes ([registry](https://registry.npmjs.org/@safe-global/protocol-kit), [relay-kit registry](https://registry.npmjs.org/@safe-global/relay-kit)).

**Breaking changes v8.x (Ronin-relevantes):**

| Cambio | Impacto en Ronin |
|---|---|
| `declare module 'abitype'` augmentation eliminado | `AddressType` ahora `0x${string}` (viem default). Compatible con CryptoDuels stack (viem ^2.55.19). No action needed |
| `chainId` es `bigint` end-to-end | `calculateSafeTransactionHash` y typed data ahora usan `bigint`. `JSON.stringify` de typed data necesita `chainId: BigInt(2020)` — verificar callers |
| viem ^2.52 + abitype ^1.2.3 | CryptoDuels ya usa viem ^2.55.19 — compatible. Verificar no tener duplicados de abitype |
| Node >= 20, pnpm >= 10.16 | CryptoDuels: pnpm 12.1.0 ✓, Node 20+ ✓ |

> **DEPRECATED (relay-kit 6.1.0→6.1.6):** `GelatoRelayPack`, `GelatoOptions`, `GelatoEstimateFeeProps`, `GelatoEstimateFeeResult`, `GelatoCreateTransactionProps`, `GelatoExecuteTransactionProps` marcados `@deprecated` (console.warn, sin change de comportamiento). **Gelato dejó de estar soportado el 2026-09-01** ([guía oficial](https://docs.safe.global/sdk/relay-kit/guides/gelato-relay)): no es una deprecación blanda, el relayer ya no está disponible. Migrar a `Safe4337Pack` (soporta sponsored + ERC-20-paid). GelatoRelayPack será removido en 7.x. Ver [relay-kit 6.1.0](https://github.com/safe-global/safe-core-sdk/releases/tag/relay-kit-v6.1.0), [relay-kit 6.1.4](https://github.com/safe-global/safe-core-sdk/releases/tag/relay-kit-v6.1.4).

**New features v7.1.0+ (r71 Apr 2026 → v8.x ago 2026):

| Feature | Uso |
|---|---|
| `SAFE_FEATURES` y `hasSafeFeature` exportados públicamente (v7.1.0) | Permite gatear features por version Safe sin `if (safeVersion === '1.4.1')`. Útil post-migracion a v1.4.1/v1.5.0 cuando llegue a Ronin. Ver [PR #1326](https://github.com/safe-global/safe-core-sdk/pull/1326) |
| Improved `baseGas` accuracy (v8.0.5) | Cold SLOAD per-signer, corrected ecrecover cost, L2 event encoding cost, ERC20 transfer probe. Afecta `estimateTxBaseGas` — useful para estimar gas de transacciones multisig en Ronin. Ver [CHANGELOG](https://raw.githubusercontent.com/safe-global/safe-core-sdk/main/packages/protocol-kit/CHANGELOG.md) |

**CRITICAL:** Use `safeVersion: '1.3.0'`. Ronin canonical singletons are v1.3.0; v1.4.1 and v1.5.0 are NOT canonically deployed on Ronin (mainnet 2020 / Saigon 202601) — passing them causes "contract not deployed" errors. Verify status before any migration:

```bash
# Check safe-deployments registry for Ronin (chain id 2020)
curl -s https://raw.githubusercontent.com/safe-global/safe-deployments/main/src/assets/v1.4.1/safe.json \
  | jq '.networkAddresses["2020"]'
# Empty/null → v1.4.1 NOT on Ronin. Stay on v1.3.0.
```

```typescript
// constants/safe.ts
export const RONIN_CONTRACT_NETWORKS = {
  [2020]: {  // mainnet
    safeSingletonAddress:        '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
    safeProxyFactoryAddress:     '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
    multiSendAddress:            '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
    multiSendCallOnlyAddress:    '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D',
    fallbackHandlerAddress:      '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
    signMessageLibAddress:       '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2',
    createCallAddress:           '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4',
    simulateTxAccessorAddress:   '0x59AD6735bCd8152Cb86D1ADED1c12Ded26eCdCc3',
  },
};
```

**Protocol-kit init:**

```typescript
import Safe from '@safe-global/protocol-kit';

const safeSdk = await Safe.init({
  provider: RONIN_RPC_URL,
  signer: PRIVATE_KEY,
  safeAddress: SAFE_ADDRESS,
  contractNetworks: RONIN_CONTRACT_NETWORKS,
});
```

---

## 4. Creating a Safe

```typescript
import Safe, { SafeAccountConfig, SafeDeploymentConfig } from '@safe-global/protocol-kit';

const accountConfig: SafeAccountConfig = {
  owners: [OWNER_1, OWNER_2, OWNER_3],
  threshold: 2,
};

const deploymentConfig: SafeDeploymentConfig = {
  saltNonce: '0',        // deterministic address
  safeVersion: '1.3.0', // REQUIRED for Ronin
};

const predictedSafe = await Safe.init({
  provider: RONIN_RPC_URL,
  signer: DEPLOYER_PRIVATE_KEY,
  predictedSafe: { safeAccountConfig: accountConfig, safeDeploymentConfig: deploymentConfig },
  contractNetworks: RONIN_CONTRACT_NETWORKS,
});

const safeAddress = await predictedSafe.getAddress();
// Deploy
const deployTx = await predictedSafe.createSafeDeploymentTransaction();
// ... sign and send deployTx
```

Full deployment script: [`references/sdk-examples.md#safe-deployment`](references/sdk-examples.md)

---

## 5. Transaction Flow

### With Transaction Service (recommended for mainnet)

Uses https://multisig.roninchain.com UI or `ApiKit`.

```typescript
import SafeApiKit from '@safe-global/api-kit';

// r70 (api-kit 4.1.0→5.0.3→5.0.4) BREAKING: API keys now mandatory for Transaction Service.
// latest api-kit = 5.0.4 ([NPM](https://www.npmjs.com/package/@safe-global/api-kit))
// Pass via constructor config or environment variable. See https://github.com/safe-global/safe-core-sdk/releases/tag/r70
const apiKit = new SafeApiKit({
  chainId: BigInt(2020),
  // apiKey: 'YOUR_API_KEY',  // required for api-kit 4.1.0+
});

// Propose
const safeTx = await safeSdk.createTransaction({ transactions: [txData] });
const txHash = await safeSdk.getTransactionHash(safeTx);
const signature = await safeSdk.signHash(txHash);
await apiKit.proposeTransaction({
  safeAddress: SAFE_ADDRESS,
  safeTransactionData: safeTx.data,
  safeTxHash: txHash,
  senderAddress: OWNER_ADDRESS,
  senderSignature: signature.data,
});

// Co-signer confirms via UI or SDK:
const sig = await safeSdk2.signHash(txHash);
await apiKit.confirmTransaction(txHash, sig.data);

// Execute (any owner after threshold)
const pendingTx = await apiKit.getTransaction(txHash);
await safeSdk.executeTransaction(pendingTx);
```

### Without Transaction Service (offline / Saigon testing)

Exchange signatures out-of-band (file, chat). See full example in
[`references/sdk-examples.md#offline-flow`](references/sdk-examples.md).

---

## 6. UUPS Upgrade via Safe

### Solidity: restrict `_authorizeUpgrade` to Safe owner

```solidity
// contracts/vault/Vault.sol
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

contract Vault is OwnableUpgradeable, UUPSUpgradeable {
    function initialize(address safeAddress) external initializer {
        __Ownable_init(safeAddress); // Safe IS the owner
        __UUPSUpgradeable_init();
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}
}
```

**Preferred ownership pattern:** pass Safe address directly to `initialize()`.
Avoid `transferOwnership()` post-deploy — it is an extra on-chain tx and
an extra risk window.

### TypeScript: propose upgrade via Safe

```typescript
import { encodeFunctionData } from 'viem';

const calldata = encodeFunctionData({
  abi: VaultAbi,
  functionName: 'upgradeToAndCall',
  args: [NEW_IMPL_ADDRESS, '0x'],
});

const safeTx = await safeSdk.createTransaction({
  transactions: [{ to: VAULT_PROXY_ADDRESS, value: '0', data: calldata }],
});
// Then propose/confirm/execute as in Section 5
```

Full upgrade script: [`references/sdk-examples.md#uups-upgrade`](references/sdk-examples.md)

---

## 7. CryptoDuels Workflow

### Gas sponsorship (Safe4337Pack + Ronin Stash)

> **Nota:** relay-kit `GelatoRelayPack` deprecado en v6.1.0 → migrar a `Safe4337Pack`.
> Si CryptoDuels integra gas sponsorship (ej. first-time users sin RON), la
> integración sería con Ronin Stash (Privy) + Safe4337Pack. Ver
> `ronin-waypoint-integration`.

| Paquete | Uso |
|---|---|
| `@safe-global/relay-kit@^6.1.6` | Sponsored tx via `Safe4337Pack` (reemplaza `GelatoRelayPack`) |
| `Safe4337Pack` | Sponsor + ERC-20-paid tx; soporta Stash gas sponsorship |

- `GelatoRelayPack` @deprecated en 6.1.0, **removido en 7.x** — actualizar antes de migrar. Gelato dejó de estar soportado el 2026-09-01: el relay ya no responde, no es una advertencia cosmética ([guía](https://docs.safe.global/sdk/relay-kit/guides/gelato-relay)).
- `Safe4337Pack` es el successor directo: sponsored + ERC-20-paid. Requiere Safe ≥ v1.4.1 en la red: en Ronin (v1.3.0) **no aplica** hasta que exista deployment de 1.4.1+ y del módulo 4337.
- Fuentes: [relay-kit 6.1.0](https://github.com/safe-global/safe-core-sdk/releases/tag/relay-kit-v6.1.0), [relay-kit 6.1.4](https://github.com/safe-global/safe-core-sdk/releases/tag/relay-kit-v6.1.4)

### Recommended Safe setup

| Parameter | Value | Note |
|---|---|---|
| Owners | Dev hot key + second device + cold backup | Must be **distinct** from operator hot key (`secrets-management`) |
| Threshold | **2-of-3** mínimo (MVP) → **3-of-5** post-revenue | Drift 2026: 2-of-5 con 0 timelock = fatal. Subir threshold reduce social engineering |
| safeVersion | `'1.3.0'` | Único canonical en Ronin |
| Network | Ronin mainnet (2020) | Saigon (202601) requires manual `contractNetworks` |
| Hardware wallet | Ledger / Trezor mandatory para todos los owners | Software wallets vulnerables a malware (Bybit, Drift) |
| UI | https://ronin.safe.onchainden.com | Den-operated Safe v1.3.0. La URL vieja `multisig.roninchain.com` redirige aquí (301) |
| Timelock guard | TimelockController como Safe Guard (post-MVP) | 24-48h delay para `_authorizeUpgrade`; Ronin L2BEAT Stage 0 sin timelock propio — CryptoDuels debe implementar su propio timelock con Safe como TimelockProposer |

### Signer rotation procedure

1. Propose Safe tx: `swapOwner(prevOwner, oldOwner, newOwner)` — NO usar `removeOwner` + `addOwner` separado (dos tx = dos ventanas de riesgo)
2. Verify newOwner address en hardware wallet device, no copiar del UI
3. Run `safe-tx-hashes-util` (Cyfrin) para confirmar EIP-712 hash matches
4. Threshold + 1 de los owners actuales firma; ejecuta
5. Post-rotation: confirmar `getOwners()` en chain via `cast call`

### Protected contract functions (require Safe approval)

| Function | Contract | Risk if compromised |
|---|---|---|
| `_authorizeUpgrade` | Vault, any UUPS | Full contract replacement |
| `pause` | Vault | Halt all duels |
| `setOperator` | Vault | Operator key rotation |
| `setFeeReceiverOps` | Vault | Fee drain |
| `setGameResolver` | Vault | Game logic swap |

### Pre-upgrade checklist

- [ ] No active duels: `activeDuelCount == 0`
- [ ] Test upgrade on Saigon with same Safe setup
- [ ] New implementation audited and verified on Sourcify
- [ ] All Safe owners online and ready to confirm
- [ ] Rollback plan defined (implementation address of current version noted)
- [ ] Entry fee balances unchanged post-upgrade: `sum(balances) + sum(escrows) == USDC.balanceOf(proxy)`

### Safe v1.5.0 deprecations (relevantes para futura migration a v1.4.1+/v1.5.0 en Ronin)

Ronin no está en `safe-deployments` registry para v1.5.0 — esto es futuro aviso:

| Cambio v1.5.0 | Impacto en migration a Ronin | Fuente |
|---|---|---|
| **Removido** `encodeTransactionData` | Reemplazado por inline-assembly en `getTransactionHash`. Si usas esta función de `SafeProxy`, debe desaparecer. | [PR #603](https://github.com/safe-fndn/safe-smart-account/pull/603) |
| **Deprecada** `createProxyWithCallback` | Usar directamente `GnosisSafeProxy` constructor con `saltNonce`. | [PR #955](https://github.com/safe-fndn/safe-smart-account/pull/955) |
| Legacy `isValidSignature` signature update | EIP-1271 function signature actualizada. Compatiblidad con contratos legacy puede fallar. | [Issue #391](https://github.com/safe-fndn/safe-smart-account/issues/391) |
| Extensible Fallback Handler | Nueva capacidad para múltiples handlers. Mejora para custom validation flow. | [PR #851](https://github.com/safe-fndn/safe-smart-account/pull/851) |
| Module Guards | **Feature destacada v1.5.0** — pre-execución post-execución guards para txs. Seguridad extra en txs propuestas. | [v1.5.0 announcement](https://safefoundation.org/blog/introducing-safe-v1-5-0-module-guards-enhanced-smart-account-features) |
| Emitted `initializer` + `saltNonce` | Proxy creation emite eventos con los valores de inicialización. Mejor debugging. | [PR #894](https://github.com/safe-fndn/safe-smart-account/pull/894) |

**Antes de migrar a v1.5.0 en Ronin:** auditar todos los contratos que usen `encodeTransactionData` o `createProxyWithCallback` directamente. Ver `solidity-ronin` para auditoría de upgrade.

---

## 8. Lecciones del hack Drift (1 abril 2026, $285M)

UNC4736 (Lazarus) drenó Drift Protocol vía governance multisig. Pese a ser
Solana + durable nonces, las **lecciones operacionales aplican 1:1 a Safe**:

| Lección | Aplicación a CryptoDuels Safe |
|---|---|
| 0 timelock = fatal | Drift migró a 0 timelock 5 días antes del hack. **Configurar `TimelockController` (24-48h) como Safe Guard ANTES del primer upgrade real**. Ver `references/sdk-examples.md#timelock-guard` |
| Threshold bajo amplifica social engineering | Drift: 2-of-5 → solo 2 signers comprometidos. **Subir a 3-of-5 antes de manejar TVL > $50k** |
| Blind signing = root cause | Signers "aprobaron rutina" sin verificar raw calldata. **Obligatorio**: verificar `safeTxHash` EIP-712 en hardware wallet device + `safe-tx-hashes-util` (Cyfrin) en máquina aislada |
| Atacantes esperan ventanas | Lazarus campaña >6 meses para Drift y Bybit. Asume **vigilancia activa sobre tu Safe** desde el día 1 |
| Atomicidad threshold→exec | Drift atómico en 1 segundo (block 410344005 → 410344009). Timelock obligatorio rompe esta atomicidad |
| Dispositivos dedicados | Signing devices separadas de la dev box — malware aislado nunca llega a Safe owners |
| Monitoring on-chain | Alertas para `addOwnerWithThreshold`, `swapOwner`, `changeThreshold`, `enableModule` en tu Safe — Tenderly Web3 Actions o subgraph custom |

**Patrón vinculado:** mismo modus operandi en Bybit ($1.5B feb 2025), Radiant ($50M oct 2024), WazirX ($200M).
Ninguno fue bug de smart contract — todo operacional. Tu auditoría Solidity NO te protege de esto.

---

## 9. Outlook: Safe v1.4.1 / v1.5.0 (NO migrar todavía)

| Versión | Estado Ronin (Sep 2026) | Cuándo migrar |
|---|---|---|
| v1.3.0 | **Canonical desplegado** | Status quo (mantener) |
| v1.4.1 | `canonical` + `zksync` — Ronin chain id `2020` NO presente en `safe-deployments` 1.37.63 | Esperar despliegue oficial Den/SAFE. NO desplegar manualmente — perderías compatibilidad con UI |
| v1.5.0 | `canonical` en Ethereum, Arbitrum, BSC, Polygon, Optimism, Base, etc. — **NO Ronin** (`safe-deployments 1.37.63` Sep 2026 confirma: Ronin chainId 2020 ausente). v1.5.0 releases: [safe-fndn v1.5.0](https://github.com/safe-fndn/safe-smart-account/releases/tag/v1.5.0) | N/A para Ronin — Module Guards útil cuando llegue. **Repo renombrado**: `safe-global/safe-contracts` → `safe-fndn/safe-smart-account` ([PR #719](https://github.com/safe-fndn/safe-smart-account/issues/719)) |

**Verificación periódica** (script para `/verify-skills`):

```bash
curl -s https://raw.githubusercontent.com/safe-global/safe-deployments/main/src/assets/v1.4.1/safe.json \
  | jq -e '.networkAddresses["2020"]' && echo "v1.4.1 LIVE on Ronin" || echo "still v1.3.0 only"
# safe-deployments registry: https://github.com/safe-global/safe-deployments/releases (latest: 1.37.67, 2026-11-05)
```

**Ronin L2 hardfork completado (12 mayo 2026, block #55,577,490):** ~10h downtime. Estado confirmado post-fork:
- Addresses Safe v1.3.0 **no cambiaron** — state preservado en L2
- `getCode(safeSingleton)` retorna bytecode esperado
- Den migró UI a `ronin.safe.onchainden.com`; `multisig.roninchain.com` hace 301 redirect (funciona pero actualizar bookmarks)
- Transaction Service URL sin cambios: `transaction.multisig.roninchain.com`

Cross-ref: `deploy-ronin` (sección hardfork), `solidity-ronin` (post-L2 EVM diffs).

---

## 10. Ronin Gotchas

| Gotcha | Detail |
|---|---|
| v1.3.0 only | Ronin mainnet has Safe v1.3.0 canonical. Default SDK (v1.4.1) causa "contract not deployed". `safeVersion: '1.3.0'` mandatorio |
| `contractNetworks` mandatory | Protocol-kit no auto-detecta Ronin — siempre pasar `contractNetworks` |
| L2 singleton recommended | Usar `GnosisSafeL2` singleton (emite extra events) para mejor compat indexer/UI |
| No `CREATE2` at `0x4e59b...` | Ronin blacklists el canonical CREATE2 factory; Safe proxy factory usa `0x47211...` — cubierto por v1.3.0 addresses |
| EIP-1559 gas | Ronin floor 20 gwei. Nunca hardcodear; SDK estima o setear `maxFeePerGas` dinámicamente |
| Saigon not in registry | Testnet addresses manuales via `contractNetworks` (mismas si desplegadas) |
| Transaction Service URL | Ronin: `https://transaction.multisig.roninchain.com` — NO el generic Safe API |
| `saltNonce` permanent | Una vez desplegado con un nonce, la address es fija. Usar mismo nonce cross-env para addresses determinísticas |
| WS API key | Worker RPC necesita `X-API-Key` header para WebSocket; Safe SDK usa HTTP — usar `RONIN_RPC_URL` (HTTP) |
| Hardfork 12-may-2026 | ~10h downtime completado. Addresses Safe v1.3.0 intactas post-fork; `getCode(singleton)` confirmado OK |
| Safe Tx Service license (FSL 1.1) | Desde 17-feb-2026 el código del Transaction Service es Functional Source License (MIT Future). Para CryptoDuels: solo afecta self-hosting; usando endpoint Den no impacta |
| UI domain cambió (May 2026) | `multisig.roninchain.com` → 301 a `ronin.safe.onchainden.com`. Actualizar bookmarks y scripts que hardcodeen la URL vieja |
| protocol-kit v7+ default version | `DEFAULT_SAFE_VERSION` es ahora `1.4.1` (desde v7.0.0, mantiene en v8.x). Sin `safeVersion: '1.3.0'` explícito, el deploy predice dirección incorrecta y falla en Ronin |
| Ronin L2BEAT Stage 0 — sin timelock nativo | Ronin contracts are instantly upgradable (no timelock on contract upgrades). **CryptoDuels DEBE implementar su propio TimelockController con Safe como TimelockProposer** antes de mainnet. Ver sección 8 (Drift). |

---

## 11. Anti-Patterns

| Do NOT | Correct Approach |
|---|---|
| Use `@safe-global/protocol-kit` without `contractNetworks` on Ronin | Always pass `RONIN_CONTRACT_NETWORKS` |
| Default `safeVersion` (1.4.1 desde v7.0.0, sigue en v8.x) | **v7+ elevó el default a 1.4.1** — Explicitly set `safeVersion: '1.3.0'` (Ronin canonical). Sin esto, dirección predicha incorrecta |
| Migrar a v1.4.1/v1.5.0 antes de verificar registry | Verificar `safe-deployments` JSON para chainId 2020 PRIMERO |
| `transferOwnership` after deploy in same script | Pass Safe address to `initialize()` directly |
| Unlimited USDC approval from Safe | Use exact approval matching entry fee amount |
| Skip Saigon test for upgrades | Always test full upgrade flow on Saigon first |
| Hardcode gas price | Use dynamic estimation; respect 20 gwei floor |
| Use `selfdestruct` or `returnbomb` in implementation | Ronin restricts both; will fail or behave unexpectedly |
| **Share Safe signer key with operator hot key** | Keep Safe owners and operator key strictly separated. Operator wallet PK CRITICAL → `secrets-management` |
| Execute upgrade with active duels | Drain duel state to zero before any upgrade |
| Use TransparentProxy or ProxyAdmin pattern | Ronin: UUPS only — ProxyAdmin is not whitelisted |
| Trust Safe UI blindly without raw TX verification | Bybit Feb 2025: $1.5B robado via UI Safe comprometido. **Siempre verificar raw TX en device separado o `cast decode-tx`** |
| Skip hardware wallet for Safe signers | Software wallets vulnerables a malware (Bybit, Drift). Ledger/Trezor para todos los owners en prod |
| **0 timelock para `_authorizeUpgrade`** | Drift abr-2026: 0 timelock fue el factor decisivo. Configurar `TimelockController` (24-48h) como Safe Guard ANTES del primer upgrade |
| **Threshold 2-of-3 con TVL alto** | OK para MVP/pre-revenue. Subir a 3-of-5 al manejar > $50k TVL — Drift cayó con 2-of-5 |
| **Usar misma máquina para code y signing** | Drift/Radiant: malware en dev box → tx aprobada. Dispositivo de signing dedicado (air-gapped si posible) |
| **Aprobar txs sin monitoreo on-chain** | Lazarus prepara durante meses. Alertas activas para `enableModule`/`addOwner`/`changeThreshold` en tu Safe via Tenderly o subgraph |
| Pegar calldata desde el "copy" de Safe UI | Bybit lesson: copiar siempre desde la wallet extension (MetaMask), decodificar en Etherscan |
| Sign + execute en el mismo paso | SIEMPRE separar: signHash → verificación EIP-712 en HW → executeTransaction (verifica `execTransaction` calldata) |

---

## 12. Reference Map

| Skill | When to use |
|---|---|
| `deploy-ronin` | Hardhat deploy scripts, `hardhat-deploy`, Sourcify verification, hardfork 12-may-2026 |
| `solidity-ronin` | Ronin-specific Solidity patterns, VRF, EIP-1559, post-L2 EVM diffs |
| `uups-proxy-patterns` | Storage layout safety, OZ v5 init pattern (UUPS owner = Safe) |
| `defi-security` | Reentrancy, invariant checks, pre-upgrade review, Drift hack lessons completas |
| `secrets-management` | Operator hot key handling — STRICTLY separated from Safe owners |
| `monitoring-observability` | Alertas on-chain Safe (Tenderly Web3 Actions, subgraph) |

**External refs:**
- Safe SDK docs: https://docs.safe.global/sdk/protocol-kit
- protocol-kit v8.x changelog: https://raw.githubusercontent.com/safe-global/safe-core-sdk/main/packages/protocol-kit/CHANGELOG.md
- protocol-kit v8.x NPM: https://www.npmjs.com/package/@safe-global/protocol-kit
- api-kit v5.x NPM: https://www.npmjs.com/package/@safe-global/api-kit
- protocol-kit r71 (7.1.0): https://github.com/safe-global/safe-core-sdk/releases/tag/r71
- Ronin multisig UI (Den): https://ronin.safe.onchainden.com (old URL redirects here)
- protocol-kit v8 migration guide: https://docs.safe.global/sdk/protocol-kit/guides/migrate-to-v7 (covers v7→v8 breaking changes)
- Ronin Transaction Service: https://transaction.multisig.roninchain.com
- Safe v1.3.0 contract repo: https://github.com/safe-fndn/safe-smart-account/tree/v1.3.0-libs.0
- Safe v1.5.0 changelog (deprecations, Module Guards, repo rename): https://github.com/safe-fndn/safe-smart-account/releases/tag/v1.5.0
- **safe-deployments** [1.37.67 — latest, 2026-11-05](https://github.com/safe-global/safe-deployments/releases/tag/v1.37.67)
- safe-tx-hashes-util (Cyfrin verifier): https://github.com/pcaversaccio/safe-tx-hashes-util
- Drift hack analysis (Cyfrin): https://www.cyfrin.io/blog/drift-hack-learnings
- Drift incident report (BlockSec): https://blocksec.com/blog/drift-protocol-incident-multisig-governance-compromise-via-durable-nonce-exploitation
- Safe v1.5.0 announcement: https://safefoundation.org/blog/introducing-safe-v1-5-0-module-guards-enhanced-smart-account-features
- Optimism TimelockGuard: https://www.optimism.io/blog/timelock-guard
- Ronin L2 hardfork: https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum
