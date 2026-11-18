# Runbook: expiración de duelos (refund permissionless)

> **Clase: R (recetario)**

Severidad: SEV2 (duelo individual colgado) / SEV3 (monitorización automática).
Audiencia: guardia + propietario. La expiración es la salida definitiva para
un duelo que **nunca se resuelve** (VRF no llega, skill se queda en espera,
ambos jugadores abandonan).

## ¿Cuándo aplicar

Se aplica cuando un duelo está **ACTIVE** y:
- Ha pasado `duelExpirationBlocks` (default **450 bloques = 15 min** a 2 s/bloque (ADR-0037), el SLA que ve el jugador) desde `createdBlock`.
- El reembolso es **parcial por diseño**: se queda la comisión de entrada y paga un bounty de 0,10 USDC a quien ejecuta la transacción (cubre su gas). En tier 1 (Nano, 10 % del bote) el jugador recupera **85 %**; en Champion (2,5 %) recupera 97,45 %. Tabla completa en `docs/product/ECONOMY.md`.
- El worker no pudo resolverlo por ninguna vía (VRF atascado, skill no termina, etc.).
- El duelo **NO** se resuelve por sí solo en ese plazo.

**NO aplica** si:
- El duelo ya tiene status RESOLVED, CANCELLED o EXPIRED (idempotencia del contrato).
- La ventana `duelExpirationBlocks == 0` (característica deshabilitada).

## Identificación automática del worker

El worker ya **intenta la expiración automáticamente**:

1. **`DuelReaper`**: cada 30 s escanea los duelos ACTIVE. Pasado el plazo de
   15 minutos llama directamente a `expireDuel` — **el reembolso es la primera
   vía, no el último recurso**, porque es la promesa que el producto hace al
   jugador. No usa la clave del operator ni `emergencyCancel`: el refund es
   permissionless y por eso cualquier vigilante puede ejecutarlo también.
2. **`attemptExpire`** (`apps/worker/src/duels/duel-reaper-attempts.ts`):
   - Llama a `expireDuel(duelId)` on-chain.
   - Verifica el status on-chain: si EXPIRED → `reapDuel()` con motivo `expire`.
   - Si ya fue resuelto/cancelado por otro actor: auto-reparación.
3. **Notificación al cliente**: `reapDuel()` envía `duel:force_cancelled` con
   `reason: 'expired'` (ADR-0021: token veraz, nunca encubrir como emergencia).

Si el reaper no logró limpiar el duelo, el estado en memoria queda inconsistente:
**ahí interviene la herramienta operativa**.

## Señales de alerta (logs estructurados)

| Evento | Nivel | Qué significa | Acción |
|---|---|---|---|
| `vrf:fulfillment_overdue` | warn | Un duelo con petición de VRF lleva más de ~3,3 minutos sin resolverse (banda única por duelo) | Vigilar latencia del oráculo; el reembolso llegará a los 15 minutos |
| `reaper:refund_overdue` | **error** | Un duelo pasó el plazo y **sigue ACTIVE** después de intentar el reembolso | Incidente: el pipeline de reembolso está fallando; ejecutar la herramienta operativa |

Ninguna de las dos debe ignorarse: la primera avisa antes de que haya dinero
retenido, la segunda cuando ya lo hay.

## Comandos de la herramienta

Todas las operaciones contra Saigon:

```bash
# 1. Escaneo rápido (lectura, sin clave):
cd contracts && npx tsx scripts/expire-duel.ts --scan

# 2. Verificación detallada de un duelo específico:
cd contracts && npx tsx scripts/expire-duel.ts --duel <id>

# 3. Ejecutar la expiración (mueve fondos — requiere autorización del director):
cd contracts && npx tsx scripts/expire-duel.ts --execute --duel <id>
```

El flag `--execute` tiene **guards automáticos**:
- Rechaza si la ventana es 0 (DuelExpirationNotSeeded).
- Rechaza si el duelo no está ACTIVE.
- Rechaza si el ID no existe (fuera de `duelCounter`).
- Rechaza si el bloque actual no alcanzó el deadline.
- Rechaza si no se provee `--duel <id>`.
- Necesita `DEPLOYER_PRIVATE_KEY` en el entorno.

## Verificación post-ejecución

**NUNCA confiar solo en `receipt.status === 1`** (regla del repo).

La herramienta verificá automáticamente:

1. **Evento `DuelExpired`**: parsea los logs del recibo y verifica que el evento
   existe con el `duelId` correcto.
2. **Status on-chain**: relee el duelo y confirma que `status == 4 (EXPIRED)`.

Si el director prefiere verificar manualmente:

```bash
# Leer el estado post-expiración:
cd contracts && npx tsx scripts/expire-duel.ts --duel <id>
# → debe mostrar status: EXPIRED (4)

# Verificar el evento on-chain (explorador de bloques):
# Buscar tx hash en https://saigon.roninscan.com
# → Buscar evento "DuelExpired" en el recibo
```

## Diferencias entre vías de cancelación

| Vía | ¿Quién la llama? | ¿Cuándo? | ¿Cobra fee? | Resultado |
|-----|------------------|----------|-------------|-----------|
| `cancelDuel` | Participante | Tras CANCEL_DELAY (300 bloques) | No (refund completo) | CANCELLED (3) |
| `emergencyCancel` | Operator (OPERATOR_ROLE) | Tras emergencyTimeoutBlocks (300) | No (refund completo) | CANCELLED (3) |
| `expireDuel` | **Cualquiera** (permissionless) | Tras createdBlock + duelExpirationBlocks (450) | **Sí** (fee retenida + bounty 0,10 USDC al ejecutor, ADR-0037) | EXPIRED (4) |
| `vrfFallback` (announce + execute) | Operator | Tras fallback liveness (300) + reveal | No (payout al ganador) | RESOLVED (2) |

**Key differences**:
- `expireDuel` es **permissionless**: cualquier dirección paga gas y puede llamarla.
- El refund de la expiración es **parcial por diseño** (ADR-0037): pot − fee − bounty, repartido entre ambos jugadores; el bounty paga el gas de quien ejecuta.
- `expireDuel` no puede revertir un duelo ya RESOLVED (revierte con `DuelNotActive`).
- `expireDuel` NO es pausable (el contrato NEVER paused): funciona incluso si `pause()` está activo.

## ¿Qué NO hacer

- **NO enviar `expireDuel` manualmente si el worker aún lo está procesando**.
  El reaper es automático — esperar los 15 minutos de ventana suele ser suficiente.
  La herramienta operativa es el **fallback manual** para casos donde el reaper
  falló (ej: reaper crash, estado inconsistente, reaper no configurado).
- **NO confundir expiración con mass-cancel**. La mass-cancel es un incidente
  sistémico (SEV1) que requiere pausar el contrato y deshacer cientos de duelos.
  La expiración es **un duelo a la vez**, por timeout, no un incidente.
- **NO usar la expiración para cancelar duelos antes del deadline**. Si el
  deadline no se alcanzó, el contrato revierte. Usar `cancelDuel` (participante)
  o `emergencyCancel` (operator) si hay urgencia.
- **NO ignorar la ventana 0**. Si `duelExpirationBlocks == 0`, la herramienta
  debe detectar que el refund permissionless no es posible y elevar a SEV2
  (el operador debe usar `emergencyCancel` o `vrf-callback-stuck` como fallback).

## Flujo de decisión

```
¿Duelo ACTIVE por mas de 15 min (450 bloques)?
│
├─ Sí → `--scan` para ver cuáles son elegibles
│  │
│  ├─ ¿Hay elegibles que el worker no procesó?
│  │  ├─ Sí → `--execute --duel <id>` (requiere autorización)
│  │  └─ No → Esperar al siguiente ciclo del reaper (~30 min)
│  │
│  └─ ¿Ventana = 0?
│     ├─ Sí → NO es posible. Escalar: usar emergencyCancel o vrf-callback-stuck.
│     └─ No → Proceder.
│
└─ No → Duelo aún no expira. Esperar o usar cancelDuel (participante) / emergencyCancel (operator).
```

## Refund y verificación de fondos

La expiración refundea **2× amount** a ambos jugadores:
- `player1.balance += amount`
- `player2.balance += amount`
- `totalEscrow -= 2×amount`
- `activeDuelCount--`
- **Sin fees**: `accumulatedFees` permanece igual.

El invariant contable se mantiene:
`balances + escrow + fees == USDC.balanceOf(vault)`

Para verificar on-chain (manual):
```bash
# Ver balances de jugadores después de la expiración:
# Usar viem o explorador para leer vault.balances(player_address)
# El balance debe incluir el refund del duelo expirado
```

## Rollback del upgrade v14 (ADR-0037)

El vault de Saigon corre la implementación v14
(`0x317cfced11e055e0208cbfc92fd87d4fdae6aa0a`, schedule `0x3e19383a…`, execute
`0x2fe8577f…`, sin drift de storage). Si v14 tuviera que revertirse:

1. **Ruta normal**: ejecutar de nuevo `contracts/scripts/upgrade-vault-v14-refund-hardening.ts`
   tras desplegar la implementación v13 (`0xd1c92b298fffeaf4db3cd4bb2dd5df5da03ec54d`)
   como artefacto — el script es idempotente y su sonda (comparación de bytecode con
   inmutables enmascarados) confirma qué versión vive detrás del proxy.
2. **La ventana de 15 min NO se toca**: se fijó por transacción de owner
   (`0x58aedf7a…`), no por el upgrade; un rollback de v14 la deja intacta.
3. **Estado a verificar tras revertir**: `duelCounter` y `duelExpirationBlocks` sin
   cambios, `queueEntryOf` respondiendo y `activeDuelCount == 0` antes de ejecutar
   cualquier upgrade (el gate del script lo exige).
4. **Coste conocido**: el rollback re-introduce el bug del stake huérfano en
   re-entradas tras expiración (v13 no pasa por `_settleEntry`); quien aprueba el
   rollback asume ese riesgo y es decisión del director.

## Último update

- 2026-11-17: ventana 450 bloques / 15 min y refund parcial (fee + bounty) alineados
  con ADR-0037 y el proxy v14 en Saigon; añadido el plan de rollback de v14.
- 2026-10-12: runbook original (ADR-0021, permissionless refund, worker reaper integration).

- Última prueba: — (sin prueba registrada; tabletop pendiente). Cadencia de
  tabletop: **mensual pre-mainnet**, trimestral post-mainnet
  (`docs/runbooks/README.md`).