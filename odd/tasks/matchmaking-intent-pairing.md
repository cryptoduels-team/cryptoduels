# Matchmaking con intents — el pairing deja de firmar y pasa a coordinar

El worker deja de crear duelos: empareja, designa quién crea el intent y quién se
une, y espera las dos firmas. La autoridad sigue siendo `DuelCreated` on-chain.

## Specs

**S1 — El pairing humano no usa el operador.** Cuando dos jugadores humanos quedan
emparejados en la cola, el worker **no** llama a `duelCreator.createDuel` ni a la
saga de creación. Emite un aviso a cada uno con su rol y espera sus transacciones.
Justificación: ADR-0022 (el jugador paga gas y VRF) y ADR-0026 (compromiso on-chain
por jugador al emparejar). El camino del operador queda solo como código legacy
tras el interruptor del contrato, no como camino por defecto.

**S2 — El creador es el que lleva más tiempo esperando.** El rol `creator` se
asigna al jugador con el `joinedAt` menor del par (FIFO estricto, invariante #1 de
la constitución). El otro recibe el rol `joiner`. Determinista y auditable: dos
ejecuciones del mismo par producen el mismo reparto.

**S3 — El joiner recibe el `intentId` cuando existe, no antes.** El `intentId` solo
es conocedor al confirmarse `DuelIntentCreated` (`CryptoDuelsVaultIntents.sol:99`).
Por eso el joiner no puede recibir el id en el primer aviso: recibe
`match:join_ready` con el `intentId` cuando el worker ve el evento del creador.

**S4 — La propuesta caduca.** Un emparejamiento esperando firmas vive como máximo
`COMMIT_TIMEOUT_MS` (propuesta: 45 s, por debajo del `INTENT_TTL` de 60 s para que
el intent del creador no expire mientras el joiner decide). Al vencer: se limpia la
propuesta, se borran los avisos y **ambos vuelven a la cola** con su `joinedAt`
original, de modo que el creador no pierde su posición FIFO por un rival que no
firmó.

**S5 — Nada se notifica como duelo antes de `DuelCreated`.** `match:found` sigue
saliendo **solo** de `handleDuelCreated` tras el recibo
(`apps/worker/src/events/commands/created.ts:114`), como pinchan
`match-found-after-receipt.test.ts` (S1.2, S1.5) y `create-duel-saga.test.ts`
(S.1). Los mensajes nuevos (`match:commit_required`, `match:join_ready`) son
propuestas: el cliente no debe pintar "estás en duelo" con ellos.

**S6 — Un jugador, un emparejamiento.** Un jugador no puede tener dos propuestas
vivas. La clave `mm:pending:{address}` con TTL se escribe en la misma operación
atómica que saca el par de la cola, y se borra al confirmar, al caducar o al
compensar. Cubre la pregunta adversarial Q7 (dos workers) igual que hoy lo cubre
el pop atómico (invariante #2).

## Tasks

| ID | Qué | Spec | Ruta | Commit |
|---|---|---|---|---|
| T1 | Índice de intents abiertos: listener de `DuelIntentCreated`/`DuelIntentConsumed`/`DuelIntentCancelled`/`DuelIntentExpired` → Redis con TTL, más reconciliación al arrancar | S3 | `apps/worker/src/duels/intents/**` | propio |
| T2 | Estado de propuesta: `mm:pending:{address}` escrito en el Lua del pairing, leído y limpiado por una función única | S6, S4 | `apps/worker/src/matchmaking/redis-queue-lua.ts`, `pending-match.ts` | propio |
| T3 | Asignación de rol FIFO por `joinedAt` y emisión de `match:commit_required` | S1, S2 | `apps/worker/src/ws/commands/join-queue.ts` | mismo que T2 |
| T4 | `match:join_ready` al detectar el evento del creador | S3 | `apps/worker/src/events/**` | mismo que T1 |
| T5 | Caducidad de la propuesta y re-encolado con `joinedAt` original | S4 | `apps/worker/src/matchmaking/queue-timeout.ts` | propio |
| T6 | Tests: unitarios, property (dos workers) y golden de mensajes | S1-S6 | `*.test.ts` junto a cada módulo | con cada tarea |

## Log

- **L1** (2026-10-22, petición del director, literal): «sí, procede con T4 y
  después el pairing».

- **L2** (2026-10-22, mapa del flujo actual, verificado con `path:line`):
  - El pairing humano **no** sale del tick: `queue:join` →
    `apps/worker/src/ws/commands/join-queue.ts` → saga directamente
    (`ws/saga/create-duel-saga-steps.ts:69` → `duels/creator.ts:98`).
    El tick (`matchmaking/tick.ts:42`) solo empareja bots.
  - `match:pending` se emite **antes** de la tx
    (`create-duel-saga-steps.ts:38`); `match:found` **solo** tras el recibo
    (`events/commands/created.ts:114`).
  - Compensación: `ws/saga/create-duel-compensate.ts:85` → clearDuel con retry,
    re-encolar, `duel:cancelled`, wide log.
  - Claves del estado en curso: `mm:induel`, `mm:duel:{addr}`,
    `mm:player:{addr}`, `mm:grace:{addr}` (`redis-queue-keys.ts`, prefijo `mm`).
  - **No existe** ninguna noción de «match pendiente de firma» ni flag
    `operatorDuelCreationDisabled` en el worker: el interruptor es del contrato.

- **L3** (2026-10-22, corrección de un supuesto mío): di por hecho que el tick
  emparejaba humanos. Es falso: el tick es del bot; los humanos se emparejan en el
  handler del `queue:join`. Consecuencia para S1: el punto de sustitución del
  operador es `join-queue.ts`, no `tick.ts`. Queda escrito para que nadie lo
  reabra.
