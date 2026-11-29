# Feature: lobby una solo botón (Buscar firma la entrada)

El director elimina el paso visible «Entrar en la cola»: seleccionar juego + tier y pulsar
«Buscar oponente» firma la entrada escrow y navega a la búsqueda, como antes de la
tarjeta y como en cualquier emparejamiento profesional (un click, cero tarjetas
intermedias). La firma on-chain NO desaparece (mueve el dinero); desaparece el paso
visible en el lobby y su tarjeta.

## Specs

- **S1 — Director (verbatim):** «Quiero que borres la parte de Entrar en la cola que
  aparece al conectar la billetera… Hace tiempo eso no existía, y era seleccionar juego,
  tier y luego el boton de Buscar oponente. Nada más. Ahora mismo, el código requiere
  Entrar en la cola para buscar oponente, pero es que ya debería ocurrir solo dándole a
  buscar oponente, como en cualquier emparejamiento profesional, seguro y eficiente…
  Quiero que elimines la parte de Entrar en la cola. 100%. Quiero que sea el flujo como
  dije, que es como antes.»
- **S2 — Un solo botón:** con billetera conectada, juego y tier elegidos, «Buscar
  oponente» ejecuta `enterQueue(gameType, tierId)` (la tx escrow real, mismo flujo de
  `useQueueWrite`) y, SOLO tras la confirmación del recibo, navega a `/matchmaking`.
- **S3 — Sin entrada previa exigida:** el gate `entry.active` desaparece del camino feliz.
  `handleSearch` ya no exige entrada viva ni muestra el hint «Entra en la cola primero».
- **S4 — Estados de firma visibles:** mientras `enterQueue.isBusy` el botón muestra el
  progreso («Entrando…» / «Buscando…»); el error de la tx (revert, no enviada, sent) se
  muestra en su sitio y NO navega. Sin confirmación no hay navegación.
- **S5 — Reuse de entrada viva:** si al pulsar ya existe `entry.active` (raro: re-click,
  doble pestaña, petición en vuelo), navega directo sin re-firmar (enterQueue revertiría
  AlreadyQueued — mismo shortcut que ya hace /matchmaking).
- **S6 — La tarjeta «Entrar en la cola» desaparece del lobby:** el LobbyContentInner no
  monta `QueueSection` (ni su estado idle ni su estado waiting). El jugador solo ve:
  juegos, tiers y el CTA.
- **S7 — /matchmaking sigue siendo la única página de búsqueda:** su guard S5 (rebote sin
  entrada viva) y su `queue:join` se mantienen intactos; la entrada la acaba de firmar el
  lobby o ya existía.
- **S8 — Cancelación y expiración fuera del lobby:** la salida del escrow vive en
  /matchmaking (Cancelar → `leaveQueue`) y en la expiración del TTL on-chain
  (`releaseExpiredEntry` permissionless). En el lobby no hay control de cola.
- **S9 — CommitRequiredCard sigue en /matchmaking:** la tarjeta «Crear duelo» tras el
  pareo no cambia (la verificación diaria #6753 y el E2E #6949 la validaron en Saigon).

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S2-S5 | web | — |
| T2 | S6 | web | — |
| T3 | S1-S9 | tests | — |
| T4 | S7-S9 | web | — (verificar, no tocar) |

## Log

- **L1 (2026-11-29, director, verbatim):** la petición S1 (captura con flecha amarilla a la
  tarjeta «Entrar en la cola» del lobby, prod crypto duels.vercel.app/lobby).
- **L2 (2026-11-29, contexto técnico):** la tarjeta a borrar es `QueueSection` montada en
  `LobbyContentInner.tsx:332-338` (estados idle via `QueueIdleCard` + waiting + commit en
  el lobby). El flujo firma-hoy es: QueueSection firma → cine SearchButton gateado por
  `entry.active` → /matchmaking solo anuncia. El nuevo flujo firma desde el mismo
  handleSearch. El riesgo conocido (memoria #6859) es que `writeContractAsync(enterQueue)`
  desde rutas por fuera del lobby cuelga >150s en Saigon; aquí la firma sigue en la página
  del lobby, donde históricamente funciona (misma página, distinto disparador).

## Log (append)

- **L3 (2026-11-29, implementación T1-T4):** S2-S6 implementados. `handleSearch` ahora
  firma `enterQueue(gameType, tierId)` y navega SOLO tras el recibo (polarity flip del
  gate LC.31-LC.34 → RED observado: LC.31/LC.34 fallaron con el árbol viejo). `QueueSection`
  y `QueueIdleCard` retirados del lobby y luego del árbol (sin consumidores de producción;
  `TxStatusNotice` extraído a fichero propio — lo comparte la tarjeta commit de
  /matchmaking). La lectura de `vrfFeeFallback` del lobbySE retirada: era solo de la
  tarjeta; `useCreateDuelFromQueue` lee la fee fresca en su propio signing (evidencia
  `useCreateDuelFromQueue.ts:112-127`). El e2e de Saigon actualizado al flujo de un botón
  (sign → waitForURL /matchmaking). Gates: web 2601, worker 3109, tsc 0, lint 0,
  comments 0, floor 0, file-size 0. **Committed:** `e2df2378f` + `3a457b62e`.
  S7-S9 verificados: `/matchmaking` diff vs origin/main = 0 líneas; su guard S5 y su
  `queue:join` intactos; `CommitRequiredCard` + sus tests intactos.
- **Pendiente (verificación de punta a punta):** e2e Saigon real (firma de 2 wallets con
  `Buscar oponente`) — requiere entorno live; los gates locales no sustituyen ese clic.
