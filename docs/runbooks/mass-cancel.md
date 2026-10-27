# Runbook: cancelación masiva de duelos / incidente sistémico

> **Clase: R (recetario)**

Severidad: SEV1 — muchos duelos en escrow deben deshacerse a la vez (bug
del resolvedor, caída del oráculo, ataque económico, despliegue defectuoso).
Audiencia: guardia + propietario (multisignatura). Este plan de acción es la
versión coordinada de `vrf-callback-stuck.md` Casos B/C: ejecuta primero esos
si la causa aún es desconocida.

## Detección

Un incidente sistémico se manifiesta como uno o más de:

1. **Reportes de usuarios**: duelos colgados sin resultado en el canal de estado o disputas (la señal más temprana hoy — no hay alerta automática de cooldown).
2. **Spike de errores del worker** (Axiom, retención 30 días):
   ```aplu
   ['cryptoduels-worker']
   | where severity_number >= 17
   | summarize count() by bin_auto(_time)
   ```
   Comparar con el baseline de las últimas 24h. En vivo: `railway logs --service worker --tail 1000 | jq -c 'select(.level>=50)'`.
3. **On-chain**: muchos `DuelCreated` sin `DuelResolved` ni evento de cancelación en la misma ventana de bloques — la misma enumeración que §"Identificación de cohortes", ejecutada como sondeo periódico.
4. **Drift de invariantes**: `totalEscrow` crece sostenido sin resoluciones (lectura pública del Vault vs histórico).

Regla: **varios duelos afectados por la misma causa → sistémico (SEV1)** aunque la causa aún se desconozca. El radio de impacto se controla primero; la atribución viene después.

## Control del radio de impacto (hacer primero, decidir después)

1. **Pausar la entrada**: el propietario (multisignatura) llama a `pause()` en
   la bóveda: bloquea `createDuel()` y `deposit()`. `withdraw()` y
   `cancelDuel()` siguen funcionando para siempre (regla de "no pausar",
   SECURITY.md + las skills de contratos).
2. **Detener al worker de alimentar la cola**: el matchmaking ya es
   fail-closed sin Redis (ADR-0008); si el incidente es del lado del worker,
   permitir que vacíe las conexiones (`drainingSeconds = 30`, Railway) en lugar
   de usar `kill -9`: la cola de nonces y el checkpoint de eventos se persisten
   con un shutdown graceful.
3. **Anunciar**: mensaje en el canal de estado con el rango de duelos
   afectados (ventana de bloques), qué deben hacer los jugadores (cancelar o
   retirar — ambos son auto-gestionados) y la hora del próximo aviso.

   **Plantilla (canal de status):**

   > ⚠️ **Incidente en curso** — duelos afectados: ventana de bloques
   > `<from>`–`<to>` (`<count>` duelos). Tus fondos están seguros: puedes
   > retirar (`withdraw`) o cancelar tu duelo (`cancelDuel`) en cualquier
   > momento — ambas vías funcionan sin permiso de nadie. Próxima
   > actualización: `<hora UTC>`. Seguimiento: `<enlace>`.

   Sin confirmar causas antes de tenerlas; sin prometernos plazos que no
   dependan del equipo. Anunciar también el **fin** del incidente tras la
   verificación — una actualización abandonada destruye confianza más que el
   incidente mismo.

## Identificación de cohortes

1. Seleccionar la ventana de bloques del incidente `[fromBlock, toBlock]` del
   historial del despliegue defectuoso / bug.
2. Enumerar duelos ACTIVE en la ventana: `getLogs` sobre `DuelCreated` menos
   `DuelResolved` / eventos de cancelación de duelos (dividir Ronin
   `eth_getLogs` por límites de on-chain-event-listener; separar bloques en los
   límites del mainnet 55,577,490 / Saigon 45,528,550 al escanear historial).
3. Exportar la lista de IDs + direcciones de jugadores: esta lista es la cola
   de trabajo y la evidencia para el postmortem.

## Deshacer

- **Preferido**: los jugadores cancelan tras `CANCEL_DELAY` (300 bloques ≈ 10
  min) mediante `cancelDuel()` — cero confianza, reembolsos exact-once.
- **Asistido por operador** para partes inactivas: `emergencyCancel(duelId)` a
  través del operador (OPERATOR_ROLE). Respetar el volumen máximo (100 tx/h
  por defecto — `operator/volume-cap.ts`): para cientos de duelos, elevarlo
  de forma deliberada mediante configuración, no omitirlo, y esperar la
  serialización de cola mediante la cola de nonces.
- Idempotencia: los reembolsos se identifican por `txHash:logIndex` (patrón
  saga/idempotencia) — un re-ejecución tras un fallo no puede reembolsar dos
  veces; verificar, y re-ejecutar de forma segura.

## Verificación (obligatoria antes de despausar)

1. Todo duelo de la cohorte alcanzó CANCELLED o RESOLVED — ninguno ACTIVE.
2. `INV-Accounting`: `sum(balances) + sum(activeEscrows) + sum(accumulatedFees)
   == USDC.balanceOf(vault)` mediante lecturas públicas.
3. Un duelo end-to-end fresco sobre el sistema corregido se resuelve en Saigon
   primero.
4. Solo entonces: `unpause()` mediante multisignatura — no existe un despausado
   automático por diseño.

## Criterios de salida y rollback

- Si la causa fue un despliegue de contrato defectuoso: la vía de actualización
  UUPS (`_authorizeUpgrade` mediante multisignatura) o el rollback a la
  implementación previa del proxy es una decisión del propietario bajo
  `uups-proxy-patterns` — nunca improvisar durante la cancelación.
- Postmortem en 48h (plantilla en este directorio); vincular cada cuenta de
  duelos cancelados y las salidas de la verificación de invariantes.

- Última prueba: 2026-08-31 (tabletop — ejercicio completo programado antes de
  mainnet). Cadencia de tabletop: **mensual pre-mainnet**, trimestral
  post-mainnet (`docs/runbooks/README.md`).