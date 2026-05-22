# Runbook: rotación OPERATOR_PRIVATE_KEY (90 días / emergencia)

> Ejecutar cada 90 días o inmediatamente ante sospecha de exposición.
> Prerequisito: acceso al dashboard Railway del servicio worker + wallet backup en Gnosis Safe.

## Cuándo ejecutar

| Trigger | Urgencia |
|---|---|
| Ciclo programado (90 días) | Planificado — ventana de mantenimiento |
| Leak en log / secrets scan | Inmediato — no esperar |
| Incidente supply chain (ver Wave 4) | Inmediato si el runner tuvo acceso |
| Rotación de equipo / acceso revocado | Inmediato |
| Sospecha de acceso no autorizado al dashboard Railway | Inmediato |

## Paso 1 — Drenar duelos activos

```bash
# En el worker, antes de rotar:
# 1. Poner el worker en modo "no-new-duels" (actualizar flag o env var WORKER_DRAINING=true)
# 2. Esperar a que todos los duelos en curso terminen (timeout: 5 min)
# 3. Verificar que no hay transacciones pendientes de firma en la cola del nonce
curl -s http://localhost:PORT/health | jq '.pendingTxs'  # debe ser 0
```

> Si hay duelos atascados: resolver manualmente (on-chain timeout) antes de continuar.

## Paso 2 — Generar nueva clave

**Opción A — Railway sealed (actual):**
```bash
# Generar nueva clave offline (air-gapped si es posible):
node -e "const {Wallet} = require('ethers'); const w = Wallet.createRandom(); console.log(w.privateKey, w.address)"
# Anotar: nueva privateKey + nueva address (será la nueva operator wallet)
```

**Opción B — KMS (pre-mainnet):**
- AWS KMS: crear nueva key version en el CMK existente o nuevo CMK ECC_SECG_P256K1
- GCP: crear nueva key version en el key ring existente

## Paso 3 — Registrar nueva operator wallet en el contrato

La nueva clave = nueva dirección Ethereum. El contrato vault debe reconocer la nueva operator.

```bash
# En Foundry/Hardhat — llamar setOperator() o equivalente en el vault:
cast send $VAULT_ADDRESS "setOperator(address)" $NEW_OPERATOR_ADDRESS \
  --private-key $OWNER_PRIVATE_KEY \  # owner, no el operator actual
  --rpc-url $RONIN_RPC_URL
```

> El owner del contrato (multisig Gnosis Safe) es quien autoriza el cambio, NO el operator actual.
> Ver `gnosis-safe-multisig` para el flujo de aprobación multisig.

## Paso 4 — Actualizar Railway sealed

```
1. Railway Dashboard > Worker service > Variables
2. Editar OPERATOR_PRIVATE_KEY (3-dot menu > Edit)
3. Pegar nueva clave privada
4. Save → Railway genera nuevo deployment automáticamente
```

> Las sealed vars no pueden actualizarse via Raw Editor — solo desde el menú de variable individual.

## Paso 5 — Verificar funcionamiento

```bash
# Tras el redeploy del worker:
# 1. Verificar que el worker arranca y muestra la NUEVA operator address en logs
# 2. Hacer un test-duel de bajo valor en Saigon (testnet)
# 3. Confirmar tx firmada on-chain con la nueva address
# 4. Verificar que el nonce del nuevo wallet arranca desde 0 (primera tx)
```

## Paso 6 — Revocar / archivar clave antigua

```bash
# 1. Retirar todos los fondos del wallet operator VIEJO (si tenía USDC para gas/fees)
# 2. Transferir a nueva wallet operator si aplica
# 3. Guardar la clave vieja OFFLINE (no destruir — puede necesitarse para firmar tx históricas)
# 4. Revocar en KMS si aplica (AWS: disable key / GCP: destroy key version)
```

## Paso 7 — Actualizar Gnosis Safe backup

```
1. En Gnosis Safe: actualizar la dirección asociada al operador (si hay registro)
2. Documentar la rotación: fecha, razón, nueva address, quién la ejecutó
```

## Paso 8 — Auditar logs post-rotación

```bash
# Confirmar que el log estructurado refleja la nueva operator address:
# { action: "tx_signed", operatorAddress: "0xNEW...", txHash: "...", timestamp: "..." }

# Si la clave fue rotada por sospecha de exposición:
# 1. Auditar el explorador Ronin con la dirección VIEJA en las últimas 72h
# 2. Buscar transacciones no iniciadas por el sistema
# 3. Si se detecta actividad anómala: incident response completo
```

## Checklist de rotación

```
[ ] Worker en modo draining
[ ] 0 transacciones pendientes en cola
[ ] Nueva clave generada (offline / KMS)
[ ] setOperator() ejecutado on-chain (owner/multisig)
[ ] OPERATOR_PRIVATE_KEY actualizada en Railway sealed
[ ] Redeploy exitoso, nueva address visible en logs
[ ] Test-duel confirmado en testnet
[ ] Fondos migrados desde wallet viejo
[ ] Gnosis Safe actualizado
[ ] Rotación documentada con fecha + razón
```
