# Runbook: baja o agotamiento del wallet del operador

> **Clase: R (recetario)**

Severidad: SEV2 por defecto; SEV1 cuando una transferencia de fondo de resolución
queda atascada.
Audiencia: quien reciba la alerta. Ejecutable a las 3am: cada paso tiene un
resultado esperado.

## Impacto

El wallet del operador firma las operaciones de mantenimiento del backend
(resolución de skill duels, cancelaciones operativas, reembolsos de VRF) y, en el
camino legacy todavía reversible, `createDuel()`. **Desde ADR-0022/ADR-0026 los
duelos nuevos no dependen de él**: cada jugador firma su propio compromiso
(`createDuelIntent` / `joinDuel`) y paga su gas. Sin gas RON, el impacto es:
sin resolución de skill duels, sin cancelaciones operativas, y el camino legacy
deshabilitado; el matchmaking por intents sigue funcionando. Los fondos de los
jugadores NUNCA están en riesgo — `withdraw()`, `cancelDuel()` y
`expireDuelIntent()` son del lado del jugador y nunca se pausan.

## Detección

- `apps/worker/src/operator/balance-monitor.ts` clasifica el saldo:
  `HEALTHY ≥ 5 RON` · `WARNING < 5` · `CRITICAL < 1` · `EMERGENCY < 0.1`.
- Líneas de registro estructuradas con `action: operator_balance` y nivel warn/error.
  Historial (Axiom, 30 días):
  ```aplu
  ['cryptoduels-worker']
  | where attributes.action == "operator_balance"
  | where severity_number >= 13   // warn+ (info 9, warn 13, error 17)
  | order by _time desc
  ```
  En vivo: `railway logs --service worker --tail 500 | jq -c 'select(.action=="operator_balance")'`.
- Secundaria: estancamiento de la cola de nonces (`operator/nonce-queue.ts` — los
  envíos serializados dejan de avanzar), rechazos por volumen-cap (`operator/volume-cap.ts`, 100 tx/h por defecto).

## Diagnóstico (ordenado)

1. ¿Está el worker encendido? `GET /health` en el worker (mismo puerto que WS).
2. ¿En qué banda de saldo se registró lo más reciente — agotado, o error del firmante?
   (Un error de rotación de claves se ve como "fondos insuficientes" pero falla por
   discrepancia de dirección.)
3. ¿Algún tx pendiente atascado? Leer el estado inflight (`operator/nonce-persist.ts`
   lo recupera al reiniciar mediante `getTransactionCount('pending')`).
4. ¿Se está alcanzando el volume cap por un bucle de incidente (reintentos masivos)?
   Ese es un incidente diferente — verificar primero la congestión de la cola
   (`matchmaking/congestion.ts`).

## Mitigación

**Caso A — saldo agotado:**
1. Reponer desde la tesorería (Gnosis Safe — skill
   `gnosis-safe-multisig`). Monto: restaurar > 5 RON; nunca enrutar las repisiones
   a través del propio operador (paradoja del huevo y la gallina con el gas).
2. Esperado: el monitor de saldo vuelve a `HEALTHY` dentro de su intervalo de sondeo.
3. El drenaje se reanuda automáticamente: la cola de nonces es durable entre
   reinicios.

**Caso B — tx atascado (encolado detrás de un tx con fee bajo):**
1. RBF bump por `operator/rbf.ts` (≥10% de incremento en priority-fee, tomas duras
   de 100 gwei priority / 200 gwei max).
2. Si sigue atascado después de 15 min, reiniciar el worker: la recuperación
   inflight resincroniza el nonce desde la cadena.

**Caso C — compromiso de clave (nunca asumir, siempre preguntar):**
1. Rotar el firmante de inmediato: desplegar/actualizar credenciales del operador
   fuera de la vía caliente; el cambio de rol on-chain (`OPERATOR_ROLE` grant/revoke)
   se realiza mediante la multisignatura.
2. Tratar como incidente con postmortem (ver `postmortem-template.md`); auditar
   los logs para txs inesperados desde el último estado conocido como bueno.

## Verificación tras la corrección

- Nuevo tx `createDuel()` confirmado con log estructurado `action: operator_tx`.
- La profundidad de la cola de nonces vuelve a 0 dentro de un tick de matchmaking.
- Las solicitudes VRF pendientes comienzan a resolverse (ver `vrf-callback-stuck.md` lado B).

## Escalación

Propietario (titular de multisignatura) para todo lo que toque roles o tesorería.
Si el movimiento de fondos es anómalo, esto se convierte en SEV1 y se ejecuta
`también mass-cancel.md`.

- Última prueba: 2026-08-31 (tabletop — el primer ejercicio en vivo registrado en
  el checklist grupo E). Cadencia de tabletop: **mensual pre-mainnet**, trimestral
  post-mainnet (`docs/runbooks/README.md`).