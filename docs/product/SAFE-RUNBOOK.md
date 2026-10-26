# CryptoDuels — Safe Multisig Runbook

> **Clase: R (recetario)** · Versión **1.0** · 2026-10-26
>
> Guía operativa para la gestión de la multisig Gnosis Safe que controla los contratos de CryptoDuels (Vault, GameResolver). Cubre configuración, upgrades UUPS, rotación de owners, hardware wallets y procedimientos de emergencia.
>
> **Clase R:** es un recetario. Si un paso de aquí no funciona, el recetario está roto y hay que
> corregirlo — no es una norma ni una descripción del estado. La clasificación está definida en
> [`docs/README.md`](../README.md).

## Tabla de contenidos

1. [Arquitectura](#1-arquitectura)
2. [Configuración inicial del Safe](#2-configuración-inicial-del-safe)
3. [Flujo de hardware wallet (Ledger/Trezor)](#3-flujo-de-hardware-wallet-ledgertrezor)
4. [Upgrade UUPS a través del Safe](#4-upgrade-uups-a-través-del-safe)
5. [Timelock guard](#5-timelock-guard)
6. [Rotación de owners](#6-rotación-de-owners)
7. [Procedimientos de emergencia](#7-procedimientos-de-emergencia)
8. [Monitoreo y alertas](#8-monitoreo-y-alertas)
9. [Checklist post-deploy](#9-checklist-post-deploy)
10. [Referencias y URLs](#10-referencias-y-urls)

---

## 1. Arquitectura

```
┌─────────────────────────────────────────────────┐
│               Gnosis Safe (multisig)             │
│            2-of-3 MVP → 3-of-5 post-revenue      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐      │
│  │  Ledger  │  │  Ledger  │  │  Trezor  │      │
│  └──────────┘  └──────────┘  └──────────┘      │
└────────┬────────────────────────────────────────┘
         │ onlyRole(DEFAULT_ADMIN_ROLE)
         ▼
┌─────────────────────────────────────────────────┐
│          CryptoDuelsVault (UUPS)                 │
│  - _authorizeUpgrade → onlyOwner/Role            │
│  - Timelock: schedule → wait → execute           │
│  - activeDuelCount > 0 → bloquea upgrade         │
└─────────────────────────────────────────────────┘
         │ onlyRole(OPERATOR_ROLE)
         ▼
┌─────────────────────────────────────────────────┐
│        Worker backend (EOA operator)             │
│  - createDuel, VRF callbacks, escrow             │
└─────────────────────────────────────────────────┘
```

**Reglas de ownership:**

| Elemento | Owner |
|----------|-------|
| DEFAULT_ADMIN_ROLE del Vault | Gnosis Safe multisig |
| OPERATOR_ROLE del Vault | EOA del worker backend |
| TimelockProposer | Gnosis Safe |
| TimelockExecutor | Gnosis Safe |

**⚠️ CRÍTICO:** Los owners del Safe NUNCA pueden ser la misma clave que el operador del worker backend. Son roles completamente separados con diferentes presupuestos de riesgo.

## 2. Configuración inicial del Safe

### 2.1. Parámetros mínimos

| Parámetro | Valor MVP | Valor post-revenue |
|-----------|-----------|---------------------|
| Owners | 2–3 dispositivos (Ledger/Trezor) | 5 owners |
| Threshold | 2-of-3 | 3-of-5 |
| Safe version | 1.3.0 (Ronin canonical) | 1.3.0 (mientras Ronin no tenga v1.4.1+) |
| Red | Ronin mainnet (chainId 2020) | — |

### 2.2. Crear el Safe (determinístico)

1. Usar el mismo `saltNonce` entre Saigon y mainnet para tener la misma dirección determinística.
2. **NO usar la misma máquina para crear el Safe y para firmar.** El dispositivo de signing debe estar air-gapped o al menos aislado de la máquina de desarrollo.
3. Verificar todas las direcciones de los owners en el dispositivo de hardware ANTES de confirmar.

### 2.3. Transferir ownership del Vault al Safe

Tras el deploy inicial, el Vault está controlado por el deployer EOA. El primer Safe tx debe transferir el `DEFAULT_ADMIN_ROLE` al Safe:

```
→ To:         [Vault proxy]
→ Function:   grantRole(bytes32 role, address account)
→ Args:       [0x00...00 (DEFAULT_ADMIN_ROLE), [Safe address]]
```

Script automatizado: `scripts/post-deploy/transfer-ownership.ts`

### 2.4. Verificación post-configuración

```bash
# Verificar que el Safe es el admin
cast call <VAULT_PROXY> "hasRole(bytes32,address)(bool)" \
  0x0000000000000000000000000000000000000000000000000000000000000000 \
  <SAFE_ADDRESS> --rpc-url <RONIN_RPC>

# Verificar que el deployer EOA ya NO es admin
cast call <VAULT_PROXY> "hasRole(bytes32,address)(bool)" \
  0x0000000000000000000000000000000000000000000000000000000000000000 \
  <DEPLOYER_EOA> --rpc-url <RONIN_RPC>

# Verificar activeDuelCount == 0
cast call <VAULT_PROXY> "activeDuelCount()(uint256)" --rpc-url <RONIN_RPC>
```

## 3. Flujo de hardware wallet (Ledger/Trezor)

### 3.1. Por qué es obligatorio

- **Bybit ($1.5B, feb 2025):** Hackeado via Safe comprometido por malware en la máquina de signing.
- **Drift ($285M, abr 2026):** Multisig gobernada por signers comprometidos sin verificación de calldata.

Los signers de la Safe son el objetivo de mayor valor del stack. **Cada owner debe usar un dispositivo de hardware físicamente separado.**

### 3.2. Configuración del dispositivo

**Ledger:**

1. Instalar la aplicación Ethereum en el dispositivo Ledger Live.
2. Configurar PIN de 8 dígitos mínimo.
3. Activer la verificación de direcciones en pantalla (para prevenir man-in-the-middle).
4. NO instalar apps no verificadas ni dApps no auditadas.

**Trezor:**

1. Inicializar dispositivo nuevo (no restaurar desde seed en máquina con internet).
2. Configurar PIN y passphrase opcional (para capa adicional de seguridad).
3. Usar Trezor Suite para verificar direcciones.

### 3.3. Flujo de firma con HW wallet

```
┌─────────────────────────────────────────────────────────────────┐
│                  Secuencia de firma Safe                         │
│                                                                 │
│  1. Propositor crea tx en Safe UI                               │
│     ↓                                                          │
│  2. Verificar calldata en máquina aislada:                      │
│     cast decode-tx <calldata> --rpc-url <RPC>                  │
│     safe-tx-hashes-util verify <safe_tx_hash>                  │
│     ↓                                                          │
│  3. Propositor envía safe_tx_hash a los signers                 │
│     ↓                                                          │
│  4. Cada signer verifica en SU hardware wallet:                 │
│     a) safe_tx_hash EIP-712 en el dispositivo                  │
│     b) Decode calldata visible en pantalla (Ledger/Trezor)     │
│     c) Confirmar dirección de destino y calldata exacta        │
│     ↓                                                          │
│  5. Signer firma en el dispositivo (no se exporta la key)       │
│     ↓                                                          │
│  6. Firmas se recopilan en Safe UI / API-kit                   │
│     ↓                                                          │
│  7. Cuando threshold se alcanza → alguien ejecuta on-chain      │
└─────────────────────────────────────────────────────────────────┘
```

**Reglas de verificación obligatorias:**

1. **Nunca firmar sin decodificar la calldata.** Usar `cast decode-tx` en una máquina aislada para verificar la función y argumentos exactos.
2. **Verificar el safe_tx_hash EIP-712** en el dispositivo de hardware. Esto asegura que la tx que se firma es exactamente la que se revisó.
3. **No copiar calldata desde el "copy" de la Safe UI.** Siempre verificar desde la extensión de la wallet o la terminal.
4. **Separar sign y execute.** Nunca firmar y ejecutar en el mismo paso.

### 3.4. safe-tx-hashes-util

Cyfrin proporciona la herramienta `safe-tx-hashes-util` para verificar hashes de transacciones del Safe de forma offline:

```bash
# Instalar (clon pinneado — el proyecto es un script Bash de GitHub,
# NO un paquete PyPI; verificar el SHA tras el checkout)
git clone https://github.com/pcaversaccio/safe-tx-hashes-util.git
cd safe-tx-hashes-util
git checkout <SHA-pinneado-verificado>   # fijar commit; re-verificar después de cada checkout

# Verificar que un safe_tx_hash corresponde a la calldata esperada
./safe_hashes.sh --safe <SAFE_ADDRESS> \
  --tx-hash <SAFE_TX_HASH> \
  --to <TARGET_ADDRESS> \
  --data <CALLDATA> \
  --network ronin
```

Ejecutar en una máquina sin conexión a internet cuando sea posible.

## 4. Upgrade UUPS a través del Safe

### 4.1. Flujo completo

```
┌─────────────────────────────────────────────────────────────────┐
│                    Upgrade UUPS (Safe flow)                      │
│                                                                 │
│  1. Verificar pre-conditions:                                   │
│     - activeDuelCount == 0                                      │
│     - nueva implementación audited y en Sourcify                 │
│     - prueba en Saigon con el mismo Safe setup                  │
│     - balance invariant verificado                               │
│     ↓                                                          │
│  2. scheduleUpgrade(newImpl) — desde Safe UI:                   │
│     → Vault.scheduleUpgrade(NEW_IMPL)                          │
│     ↓                                                          │
│  3. Esperar upgradeDelay segundos (24-48h recommended)          │
│     ↓                                                          │
│  4. Verificar post-schedule:                                    │
│     - pendingUpgradeImpl == NEW_IMPL                           │
│     - nextScheduledUpgrade > block.timestamp                    │
│     - activeDuelCount == 0 (durante espera)                     │
│     ↓                                                          │
│  5. executeUpgrade(newImpl) — desde Safe UI:                    │
│     → Vault.executeUpgrade(NEW_IMPL)                           │
│     ↓                                                          │
│  6. Verificar post-upgrade:                                     │
│     - ERC-1967 slot apunta a NEW_IMPL                          │
│     - pendingUpgradeImpl == 0x0                                │
│     - balance invariant STILL holds                              │
│     - deploy scripts funcionan con la nueva versión            │
└─────────────────────────────────────────────────────────────────┘
```

### 4.2. Script de propuesta

El script `scripts/safe/upgrade-vault-via-safe.ts` automatiza los pasos 1–6 (lectura, verificación y codificación de calldata):

```bash
cd contracts
cp .env.example .env
# Editar .env con las variables: RPC_URL, SAFE_ADDRESS, VAULT_PROXY, NEW_IMPL, EXPECTED_IMPL

# Dry run (solo lectura)
DRY_RUN=true npx hardhat run scripts/safe/upgrade-vault-via-safe.ts --network ronin

# Propuesta real (genera datos para la Safe UI)
npx hardhat run scripts/safe/upgrade-vault-via-safe.ts --network ronin
```

### 4.3. Ejecución vía Safe UI

1. Abrir https://ronin.safe.onchainden.com
2. Seleccionar el Safe de CryptoDuels
3. Nueva transacción:
   - **To:** [Vault proxy address]
   - **Calldata:** La calldata generada por el script (o usar la función decodificada)
4. Los co-signers verifican y firman (ver sección 3)
5. Tras alcanzar el threshold, ejecutar la transacción on-chain

### 4.4. Ejecución vía API-kit (alternativa)

```typescript
import Safe from '@safe-global/protocol-kit';
import { encodeFunctionData } from 'viem';

const safeSdk = await Safe.init({
  provider: RPC_URL,
  signer: OWNER_PRIVATE_KEY,
  safeAddress: SAFE_ADDRESS,
  contractNetworks: {
    [2020]: {  // Ronin mainnet
      safeSingletonAddress: '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
      safeProxyFactoryAddress: '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
      // ... otras direcciones del Safe v1.3.0
    },
  },
});

const calldata = encodeFunctionData({
  abi: vaultAbi,
  functionName: 'executeUpgrade',
  args: [NEW_IMPL_ADDRESS],
});

const safeTx = await safeSdk.createTransaction({
  transactions: [{ to: VAULT_PROXY_ADDRESS, value: '0', data: calldata }],
});

// Proponer + firmar + ejecutar via SDK
const txHash = await safeSdk.getTransactionHash(safeTx);
const signature = await safeSdk.signHash(txHash);
await safeSdk.executeTransaction(safeTx);
```

## 5. Timelock guard

### 5.1. Por qué es obligatorio

El Drift Protocol ($285M hack, abr 2026) fue atacado porque tenía **0 timelock**. La multisig comprometida pudo ejecutar un upgrade destructivo en menos de un segundo.

CryptoDuels implementa timelock dentro del propio Vault:

```solidity
function scheduleUpgrade(address newImpl) → wait upgradeDelay → executeUpgrade
```

**Recomendaciones de delay:**

| Fase | Valor | Rationale |
|------|-------|-----------|
| Testnet (Saigon) | 0 | Permite iteración rápida |
| Mainnet MVP | 24 horas (86400s) | Tiempo mínimo para detectar anomalías |
| Mainnet post-revenue | 48 horas (172800s) | Más tiempo para response ante sospecha |

### 5.2. Configuración del timelock

```bash
# Verificar delay actual
cast call <VAULT_PROXY> "upgradeDelay()(uint256)" --rpc-url <RONIN>

# Establecer delay (vía Safe)
cast call <VAULT_PROXY> "setUpgradeDelay(uint256)(void)" 86400 --rpc-url <RONIN>
```

### 5.3. Checklist pre-upgrade

- [ ] No hay duels activos (`activeDuelCount == 0`)
- [ ] La nueva implementación está audited y verificada en Sourcify
- [ ] Se probó el flujo completo en Saigon con el mismo Safe setup
- [ ] Se verificó el invariant de balances pre y post (en sandbox)
- [ ] Todos los owners del Safe están disponibles y listos
- [ ] Se documentó la dirección de implementación actual para rollback
- [ ] El timelock está configurado > 0 en mainnet

## 6. Rotación de owners

### 6.1. Rotación con swapOwner (recomendado)

```
→ To:         [Safe proxy]
→ Function:   swapOwner(address prevOwner, address oldOwner, address newOwner)
→ Args:       [prevOwnerAddr, oldOwnerAddr, newOwnerAddr]
```

`swapOwner` es preferible a `removeOwner` + `addOwner` porque es **atómico**: no hay ventana intermedia donde el owner esté removido pero no agregado.

### 6.2. Procedimiento

1. El proposer crea la tx `swapOwner` en la Safe UI con la nueva dirección del owner.
2. Se verifica la nueva dirección en el dispositivo de hardware del nuevo owner ANTES de firmar.
3. Se ejecuta `safe-tx-hashes-util verify` en máquina aislada.
4. Se requiere threshold + 1 de los owners actuales para firmar.
5. Tras ejecución, verificar on-chain:
   ```bash
   cast call <SAFE_PROXY> "getOwners()[] " --rpc-url <RONIN>
   ```
6. Rotar el nuevo owner en las alertas de monitoreo (Tenderly, subgraph).

### 6.3. Rotación de emergencia

Si un owner está comprometido:

1. Si hay threshold suficiente de owners seguros → ejecutar `swapOwner` normal.
2. Si la mayoría está comprometida → activar protocolo de incidente (ver sección 7).
3. NUNCA confiar en la recuperación por SIWE o wallet connect — solo hardware wallet para Safe owners.

## 7. Procedimientos de emergencia

### 7.1. Owner comprometido

**Señales:**

- Transacción propuesta no reconocida por todos los owners.
- Signer reporta dispositivo comprometido.
- Monitor detecta `swapOwner`, `addOwner`, o `changeThreshold` inusual.

**Acción:**

1. Verificar on-chain las transacciones propuestas y ejecutadas.
2. Si no hay tx ejecutada aún: contactar owners restantes, verificar que no firmaron.
3. Ejecutar `swapOwner` para reemplazar el owner comprometido.
4. Si la mayoría está comprometida → activar el protocolo de incidente completo.
5. Notificar al equipo y documentar el incidente.

### 7.2. Upgrade malicioso detectado post-execution

**Señales:**

- `pendingUpgradeImpl` o `activeDuelCount` después de `executeUpgrade` no esperado.
- Balances con anomalías post-upgrade.
- Nuevo código no corresponde a la versión audited.

**Acción (el Vault tiene built-in protections):**

1. El Vault tiene `activeDuelCount > 0` guard en `executeUpgrade` — si hay duels activos, el upgrade se bloquea.
2. Llamar a `cancelScheduledUpgrade()` vía Safe ANTES de que expire el timelock.
3. Si el upgrade ya se ejecutó → evaluar si es posible pausar el contrato y detener duels.
4. El `initialize()` es one-shot — un nuevo contrato no puede re-initializar el proxy existente.
5. Documentar y ejecutar plan de rollback.

### 7.3. Protocolo de incidente completo

Ver `docs/runbooks/README.md` (playbook maestro de respuesta a incidentes) que incluye:

- Clasificación de severidad
- Escalamiento del equipo
- Playbooks ejecutables por tipo de fallo
- Post-mortem template

## 8. Monitoreo y alertas

### 8.1. Alertas on-chain recomendadas

Configurar alertas para eventos en el Safe proxy:

| Evento | Severidad | Acción |
|--------|-----------|--------|
| `SwapOwner` | HIGH | Verificar owner legítimo |
| `AddOwnerWithThreshold` | CRITICAL | Verificar nueva threshold |
| `ChangeThreshold` | CRITICAL | Verificar threshold legítimo |
| `EnableModule` | HIGH | Verificar módulo legítimo |
| `DisabledModule` | MEDIUM | Notificar al equipo |

### 8.2. Herramientas de monitoreo

| Herramienta | Uso |
|-------------|-----|
| **Tenderly Web3 Actions** | Alertas on-chain automáticas para el Safe proxy |
| **Subgraph custom** | Indexar eventos del Safe para historial y reporting |
| **Etherscan/RoninScan alerts** | Alertas por tx hash o dirección |

### 8.3. Monitoreo del Vault

| Métrica | Alerta | Umbral |
|---------|--------|--------|
| `activeDuelCount` | Upgrade bloqueado | `> 0` |
| `totalEscrow` | Drift de balances | `> 1% del esperado` |
| `pendingUpgradeImpl` | Upgrade pendiente | `≠ 0x0` |
| `nextScheduledUpgrade` | Timelock próximo a expirar | `< 24h` |

## 9. Checklist post-deploy

Después de desplegar y transferir ownership al Safe:

- [ ] Safe creada y address verificada en hardware wallets de todos los owners
- [ ] DEFAULT_ADMIN_ROLE transferido al Safe (`grantRole` via Safe UI o script)
- [ ] OPERATOR_ROLE asignado al EOA del worker backend
- [ ] Timelock configurado a `upgradeDelay > 0` en mainnet
- [ ] Verificación on-chain: `hasRole(DEFAULT_ADMIN_ROLE, SAFE_ADDRESS) == true`
- [ ] Verificación on-chain: `activeDuelCount == 0`
- [ ] Todos los owners firmaron y ejecutaron la primera tx de prueba
- [ ] Safe UI agregada a favoritos: https://ronin.safe.onchainden.com
- [ ] Monitoreo configurado para eventos del Safe proxy
- [ ] Documentación de emergencia compartida con todos los owners
- [ ] Plan de rollback documentado (address de implementación actual)

## 10. Referencias y URLs

| Recurso | URL |
|---------|-----|
| Safe UI Ronin (canónica) | https://ronin.safe.onchainden.com |
| Safe UI Ronin (legacy, redirige) | https://multisig.roninchain.com (301 → arriba) |
| Transaction Service | https://transaction.multisig.roninchain.com |
| Safe SDK docs | https://docs.safe.global/sdk/protocol-kit |
| protocol-kit v8.x changelog | https://raw.githubusercontent.com/safe-global/safe-core-sdk/main/packages/protocol-kit/CHANGELOG.md |
| Safe v1.3.0 canonical (Ronin) | `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552` (GnosisSafeL2 singleton) |
| safe-tx-hashes-util (verificación offline) | https://github.com/pcaversaccio/safe-tx-hashes-util |
| Drift hack analysis (Cyfrin) | https://www.cyfrin.io/blog/drift-hack-learnings |
| Ronin mainnet chainId | 2020 |
| Ronin Saigon chainId | 202601 |

---

> **Drills**: Última prueba: — (sin tabletop registrado). Cadencia de tabletop:
> **mensual pre-mainnet**, trimestral post-mainnet (`docs/runbooks/README.md`).
> Los procedimientos de emergencia de este documento (§7) son SEV1 — ejercitar
> al menos el flujo de firma con hardware wallet de principio a fin.