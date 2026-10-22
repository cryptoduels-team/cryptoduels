# Feature: player-funded duel creation (A20)

> **Estado**: planificada. Cierra el ítem **A20** de
> `docs/product/PRE-MAINNET-CHECKLIST.md` y hace real el modelo de ADR-0022
> (el jugador paga gas y VRF; la plataforma nunca aporta cripto).
>
> **Riesgo**: alto. Toca flujos de fondos y cambia quién firma la creación de
> un duelo. Cualquier error aquí cuesta dinero al jugador o deja duelos
> atascados.

## Specs

- **S1** — El jugador que crea un duelo lo firma y paga él: la transacción
  `createDuelIntent(gameType, tierId)` sale de **su** wallet, con su USDC
  escrowado y su fee de VRF en `msg.value`. Ningún camino del worker firma
  creación de duelos con fondos de la plataforma.
- **S2** — El segundo jugador entra con **su** transacción
  `joinDuel(intentId)`, también pagando su propia fee de VRF. El escrow es
  atómico: o entran los dos y el duelo arranca, o no entra ninguno.
- **S3** — Un intent abierto no puede quedar bloqueado: `cancelDuelIntent`
  (el creador) y `expireDuelIntent` (cualquiera) devuelven el escrow sin
  depender del worker.
- **S4** — Un jugador no puede unirse a su propio intent
  (`CannotJoinOwnIntent`) ni reutilizar un intent consumido, cancelado o
  expirado.
- **S5** — Los juegos de habilidad **no** aceptan RON en `msg.value`
  (`RonNotAcceptedForSkillGames`): su coste no incluye VRF.
- **S6** — La fee de VRF que exige el contrato (`VrfFeeRequired`) es la misma
  que el jugador ve en la UI antes de firmar; si cambia entre la vista y la
  firma, la transacción revierte en vez de cobrar de más.
- **S7** — El interruptor `disableOperatorDuelCreation()` de
  `CryptoDuelsVaultAdmin.sol` apaga el camino viejo sin romper el nuevo: con
  el interruptor activo, `createDuelIntent`/`joinDuel` siguen funcionando.
- **S8** — Retirar al operador no deja duelos imposibles de resolver: los
  duelos creados por intent se resuelven por VRF o por expiración, nunca por
  el operador.

## Estado verificado del contrato (base de este plan)

- `contracts/contracts/CryptoDuelsVaultIntents.sol` (265 líneas) ya implementa
  `createDuelIntent` (l.54), `cancelDuelIntent` (l.105), `expireDuelIntent`
  (l.122), `joinDuel` (l.147), `readDuelIntent` (l.228),
  `getOpenIntentCount` (l.245) y `getNextIntentId` (l.254), con los errores
  `CannotJoinOwnIntent`, `VrfFeeRequired` y `RonNotAcceptedForSkillGames`
  (l.263-265) y el evento `DuelIntentConsumed` (l.33).
- `docs/product/PRE-MAINNET-CHECKLIST.md:36` (A20) sigue **PENDING**: «Falta
  AA + intent/join».
- Nada en `apps/web` ni `apps/worker` invoca esas funciones hoy (verificado por
  búsqueda de selectores en ABIs y llamadas).

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | Añadir los selectores de intent al ABI compartido y al del worker, con paridad verificada | S1, S2 | inline | hecho — `VAULT_INTENT_*_FRAGMENTS` + gate de paridad extendido |
| T2 | Verificar en el worker que el camino de creación del jugador existe y que su camino viejo queda detrás del interruptor | S1, S7 | worker | verificado — `contracts/test/` ya cubre `OperatorDuelCreationDisabledError` (S3 del gate) |
| T3 | UI: el jugador crea el duelo firmando su propia transacción (USDC + VRF visibles antes de firmar) | S1, S6 | frontend | — |
| T4 | UI: unirse a un intent abierto, con su propia fee | S2, S4 | frontend | — |
| T5 | Salidas de emergencia en UI: cancelar mi intent, expirar uno ajeno | S3 | frontend | — |
| T6 | Tests de integración del ciclo completo intent → join → resolución → expiración | S1-S8 | contracts + worker | — |
| T7 | Apagar el camino del operador en staging y comprobar que el juego sigue completo | S7, S8 | worker | — |

## Log

- **L1** (2026-10-20, director, verbatim): «procede con cambiar deploy de
  type-check como dijiste, y con "lo pendiente de verdad es A20 (wiring de
  intents/AA), A21 (refund on-chain sin verificar) y un run manual de
  Slither/Aderyn antes del próximo merge que toque contratos (esos gates son
  schedule-only)"».
- **L2** (2026-10-20, corrección del orquestador): la frase «cambiar `deploy/`
  de type-check» era imprecisa. `contracts/tsconfig.json` ya incluye
  `deploy/**/*.ts` y `scripts/**/*.ts` (76 ficheros en el type-check), y un
  error de tipo introducido a propósito en `contracts/deploy/002_deploy_vault.ts`
  se detecta (`error TS2322`). No hay cambio pendiente en `type-check.yml`.
- **L3** (2026-10-21, orquestador): T7 queda **desbloqueado sin tocar
  contratos**. El `TestnetVRFCoordinator` de Saigon es, por diseño, de
  cumplimiento diferido: `fulfillPending()` es `onlyOwner` y procesa en lotes
  (`MAX_BATCH`), así que un duelo de azar creado por intent espera hasta
  expirar. Los juegos de habilidad (gameType 3 chess, 4 pong) **no pagan VRF**
  (`RonNotAcceptedForSkillGames`), de modo que la retirada del camino del
  operador puede validarse de punta a punta en staging con ajedrez, sin
  depender de ningún callback. Prueba de azar en Saigon: requiere que el owner
  del coordinador ejecute `fulfillPending()`, que es una limitación del
  entorno de test, no del producto.
