# Runbook: emergencia — pausa del Vault

Severidad: **SEV1** por defecto.
Audiencia: quien reciba la alerta o tenga rol `DEFAULT_ADMIN_ROLE`.
Ejecutable a las 3am: cada paso tiene un resultado esperado.

## Impacto

La pausa del Vault (`pause()`) bloquea `deposit()` y `createDuel()`.
Los jugadores **SIEMPRE** pueden:

- `withdraw()` — nunca se pausa (CEI pattern, msg.sender-only target).
- `cancelDuel()` — nunca se pausa (tras CANCEL_DELAY bloques, o inmediatamente si la pausa ya está activa).
- `emergencyCancel()` del operador — nunca se pausa (timeout configurable `emergencyTimeoutBlocks`).

**Fondos de jugadores NUNCA están en riesgo por la pausa.**

## Detección

Se activaría la pausa cuando se detecte:

- Exploit activo en los contratos (ej. overflow de fees, manipulación de tiers).
- Vulnerabilidad crítica identificada por auditoría interna o externa.
- Comportamiento anómalo en el worker (ej. matchmaking emparejando tiers erróneos).
- Alerta de seguridad on-chain (ej. balance del Vault moviéndose sin causa).

Fuentes de detección:

- `docs/product/SECURITY.md` — sección de vulnerabilidades (race condition withdraw, USDC depeg).
- Monitoreo de logs estructurados del worker (`action: duel_created`, `action: operator_tx`) — historial en Axiom: `['cryptoduels-worker'] | where attributes.action in ("duel_created", "operator_tx")` (ver `log-shipping-axiom.md`); en vivo: `railway logs --service worker --tail 500`.
- Alertas del balance del Vault (`totalEscrow` view) y de fees (`accumulatedFees`).
- Reportes de usuarios (disputas de resultado, fondos bloqueados).

## Prerequisitos

1. **Acceso al admin del Vault**: la dirección con `DEFAULT_ADMIN_ROLE` (Gnosis Safe multisig).
   - Verificar rol: `publicClient.readContract({ address: VAULT_ADDRESS, abi, functionName: 'hasRole', args: [DEFAULT_ADMIN_ROLE, yourAddress] })`
   - `DEFAULT_ADMIN_ROLE` hash: `0x0000000000000000000000000000000000000000000000000000000000000000`
2. **`.env` configurado** en `contracts/`:
   - `VAULT_ADDRESS` — proxy de CryptoDuelsVault (resuelto por script).
   - `DEPLOYER_PRIVATE_KEY` — clave del deployer (mismo que el admin multisig).
   - `RONIN_RPC_URL` — RPC de Ronin mainnet (chainId 2020).
   - `DRY_RUN=true` — para pruebas sin firmar transacciones.
3. **Script de pausa**: `contracts/scripts/emergency/pause-contracts.ts`
   - Resuelve `VAULT_ADDRESS` desde `.env` con validación de checksum.
   - Incluye pre-flight: verifica chainId, código en la dirección, estado actual.
   - Incluye verificación post-pausa: re-read de `paused()`.

## Procedimiento paso a paso

### Paso 1 — Verificar estado actual (sin riesgo)

```bash
cd contracts && DRY_RUN=true npx hardhat run scripts/emergency/pause-contracts.ts --network ronin
```

Resultado esperado:

```
[EMERGENCY] Ronin mainnet, block #<N>

Deployer: 0x...
Vault:    0x...

Active duels: <N>
Pause will prevent deposits and createDuel. Withdrawals remain active.

[DRY RUN] Would call pause() on 0x...
```

Si ya está pausado:

```
Vault is already paused. No action needed.
```

### Paso 2 — Ejecutar pausa

```bash
cd contracts && npx hardhat run scripts/emergency/pause-contracts.ts --network ronin
```

Resultado esperado:

```
Calling pause()...
Tx sent: 0x...
✓ Paused (block #<N>)
Verified: vault is now paused.
```

Verificación on-chain:

```bash
npx hardhat console --network ronin
> await vault.paused()
true
```

### Paso 3 — Confirmar que las vías seguras funcionan

Verificar que `withdraw()` y `cancelDuel()` no se ven afectados:

```bash
npx hardhat console --network ronin
> // deposit works — should revert with EnforcedPause
> await vault.deposit(1000)
Error: EnforcedPause
> // withdraw works
> await vault.withdraw(500)
// OK — no revert
```

### Paso 4 — Investigar la causa raíz

- Revisar logs del worker para detectar comportamiento anómalo.
- Revisar eventos on-chain (`DuelResolved`, `Deposited`, `Withdrawn`, `FeesAccumulated`).
- Si es un exploit activo: escalar a SEV1, notificar al equipo legal, documentar en postmortem.

## Despausar (unpause)

Cuando la causa raíz se haya resuelto (hotfix deployado, vulnerabilidad parcheada):

```bash
# 1. Dry-run primero (sin riesgo): imprime el checklist y qué haría
cd contracts && DRY_RUN=true npx hardhat run scripts/emergency/unpause-contracts.ts --network ronin

# 2. Ejecutar (requiere firmar desde la misma address con DEFAULT_ADMIN_ROLE)
cd contracts && npx hardhat run scripts/emergency/unpause-contracts.ts --network ronin
```

El script pre-flight verifica que el Vault está pausado (si no lo está, termina
sin actuar), muestra el checklist de pre-unpause, ejecuta `unpause()` y
**relee `paused()`** — no confía solo en `receipt.status` (regla del repo).

Resultado esperado:

```
Vault is not paused. No action needed.      ← si ya estaba despausado
[DRY RUN] Would call unpause() on 0x...      ← dry-run
✓ Unpaused (block #<N>)
Verified: vault is no longer paused.
```

Alternativa manual (solo si el script no puede ejecutarse):

```bash
npx hardhat console --network ronin
> await vault.unpause()
> await vault.paused()
false
```

**Nota**: `pause()` y `unpause()` están en `CryptoDuelsVaultAdmin.sol:181/184`,
ambos con `onlyRole(DEFAULT_ADMIN_ROLE)`. No hay auto-unpause — requiere acción
explícita del multisig.

## Pasos post-incidente

1. **Comunicación**: notificar a jugadores sobre la pausa (discord, X, email si hay registro).
2. **Postmortem**: usar `runbooks/postmortem-template.md` — documentar causa raíz, impacto, acciones.
3. **Verificar invariantes**: asegurar que `INV-Accounting` (balance == totalEscrow) se mantiene tras la pausa.
4. **Actualizar docs**: `product/PRE-MAINNET-CHECKLIST.md` si la pausa expuso una brecha.
5. **Escalación**: si el movimiento de fondos es anómalo, tratar como SEV1 y ejecutar `mass-cancel.md`.

## Riesgos y consideraciones

- **No hay auto-unpause**: una vez pausado, el Vault permanece pausado hasta que el admin lo despause.
- **Upgrade timelock**: si hay un `scheduleUpgrade` activo con `activeDuelCount > 0`, el upgrade se bloquea hasta que los duelos activos finalicen. Ver `scheduleUpgrade`/`executeUpgrade` y `activeDuelCount()`.
- **Withdraw gas**: si la pausa dura mucho tiempo, la acumulación de `withdraw()` puede consumir gas. Monitorear `totalEscrow`.
- **Operador wallet**: la pausa del Vault no afecta al operator wallet directamente, pero si la causa raíz es un problema en el operator, ver `operator-wallet-down.md`.

## Referencias

- Scripts: `contracts/scripts/emergency/pause-contracts.ts` · `contracts/scripts/emergency/unpause-contracts.ts`
- Contratos: `CryptoDuelsVaultAdmin.sol` (`pause()`, `unpause()` — `DEFAULT_ADMIN_ROLE`)
- Seguridad: `product/SECURITY.md` §"Prevención de fund loss"
- Postmortem: `runbooks/postmortem-template.md`
- Mass-cancel: `runbooks/mass-cancel.md`
- Operator: `runbooks/operator-wallet-down.md`
- ADR-0014 (matching same-tier): `adr/0014-same-tier-matching.md` (si la pausa es por bugs de matching)

- Última prueba: 2026-10-05 (tabletop — basado en script y contrato verificados en repo). Cadencia de tabletop: **mensual pre-mainnet**, trimestral post-mainnet (`docs/runbooks/README.md`).