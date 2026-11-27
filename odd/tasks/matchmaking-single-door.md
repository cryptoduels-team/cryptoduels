# Feature: matchmaking single door (ADR-0036 T5)

El jugador firma la entrada on-chain en el lobby (QueueSection, ya funciona) y la página
de búsqueda solo anuncia a Redis y muestra la tarjeta de commit. Una sola puerta.

## Specs

- **S1 — Director: opción C.** «el single-door completo (T5 original): el lobby firma la
  entrada (QueueSection ya funciona), "Buscar oponente" exige entrada viva, /matchmaking
  solo join + commit CTA. Borrar el flujo muerto.»
- **S2 — Sin entrada viva no se navega.** `handleSearch` del lobby no navega a
  /matchmaking si `useQueueEntry().entry` no está `active`; muestra la indicación de
  entrar en la cola (el CTA de QueueSection está en la misma página).
- **S3 — Con entrada viva se navega.** Entrada `active` ⇒ la navegación actual a
  `/matchmaking` se mantiene, misma URL por modo (chess/pong/instant).
- **S4 — /matchmaking no firma.** La ruta solo envía `queue:join` (comportamiento previo
  a la rama feat/matchmaking-entry-signing) y mantiene la tarjeta commit-required.
- **S5 — Acceso directo sin entrada.** Entrar a `/matchmaking` (refresh o enlace) sin
  entrada viva redirige a `/lobby` en vez de colgarse en "Buscando".
- **S6 — Flujo muerto borrado.** `useMatchmakingEntry`, su test y
  `src/test/matchmaking-harness.tsx` se eliminan; ningún import queda huérfano.

## Tasks

| ID  | Specs   | Route   | Commit |
|-----|---------|---------|--------|
| T1  | S2, S3  | web     | —      |
| T2  | S4, S6  | web     | —      |
| T3  | S5      | web     | —      |
| T4  | S1-S6   | e2e     | —      |

## Log

- **L1 (2026-11-23, director):** «C» — opción C elegida tras el informe del hang de
  `writeContractAsync(enterQueue)` desde /matchmaking (verificación en e2e real: depósito
  firma, entrada desde esa ruta cuelga >150 s; `/matchmaking` directa no es una puerta
  viable).

- **L2 (2026-11-23, implementación + verificación de gates):** S2-S6 implementados (rama
  `feat/matchmaking-entry-signing`, delegado a worker con surfaces acotadas). Lobby:
  `handleSearch` exige `entry.active` (alerta `Entra en la cola primero para buscar
  oponente.`); `/matchmaking` ya no firma (join + commit CTA, redirect a /lobby sin entrada
  viva); `useMatchmakingEntry`, su test y `src/test/matchmaking-harness.tsx` eliminados.
  Tests: LC.31/LC.32 (RED→GREEN), LM.S5, suites de LiveMatchmaking restauradas de `main`.
  Gates del padre: `ci:local` **18/18** (1 skip), tsc 0, lint 0, hygiene sin regresiones,
  file-size OK. **Pendiente T4 (e2e):** la corrida real firmó AMBAS entradas on-chain desde
  el lobby (verificado con `queueEntryOf`: amount 1 USDC en A y B) — la puerta única
  funciona — pero la orquestación del spec no llegó al pareo: A quedó en /matchmaking sin
  enviar `queue:join` y B nunca navegó (el DOM final muestra /lobby con "Buscar oponente"
  disabled). Siguiente acción concreta: revisar en el spec el orden B (el botón se habilita
  solo con tier seleccionado y la entrada viva) y por qué A no emitió el join tras montar
  con WS conectado.
