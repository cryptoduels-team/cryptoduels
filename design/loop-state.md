# Estado del bucle — implementación del Pen master

Estado de cada frame de `design/cryptoduels-master.pen`.
Reglas del bucle: `design/LOOP-PROMPT.md`. Procedimiento: `design/IMPLEMENTATION-PROCEDURE.md`.

## Contrato de tokens

`tokens: done` — verificado.

`scripts/design/gen-tokens.mjs` genera `design/tokens.json` y
`apps/web/app/tokens/pen-tokens.css` desde el `.pen`.
`scripts/design/check-tokens.mjs` es el gate (drift + uso) y está en el hook de
pre-push; se invoca como `pnpm check:tokens`. Su suite propia es `pnpm test:design-tokens`.
No se añadió a `scripts/ci-local.mjs` porque esa lista ya contiene llamadas `npx`
previas y GGA bloquea el fichero entero por ellas; el pre-push da la misma garantía.

Defecto que esto cierra, medido: **175 usos de clase** referenciaban un token de color
que `@theme` no declaraba — `border-line` 38, `text-text-primary` 24, `text-win` 20,
`text-brand` 13, `ring-brand` 12, `bg-line` 10, `bg-brand` 6, `bg-win` 5, `bg-ink-950` 5,
`text-loss` 4, `border-line-strong` 3, y el resto repartido. Tras generar, el CSS
compilado contiene las reglas y el gate da 0 violaciones.

Regla del generador: un alias solo se toma cuando el nombre está en `PREFERRED_ALIAS`
y los valores coinciden en los dos climas, o la desviación está declarada en
`DAY_DEVIATIONS` con su motivo. Cualquier otro caso se emite como literal. Adivinar el
alias es lo que produjo `--color-line: var(--background-elevated)`, que es crema en el
clima día mientras el pen pide `#D8D1BF`.

## Frames

Una fila por frame de pantalla. `00 — Cover` es un documento (sin ruta, decisión S5) y
`DS1`, `DS2`, `99 — Archivo` son páginas de sistema: no se implementan como pantalla.

Nota: `main` ya contiene una implementación parcial de 01–19 (PR #1571). Por eso todos
empiezan en `pending`: el trabajo es contrastar contra el export y **completar el delta**,
no empezar de cero. Un frame solo pasa a `done` cuando su export está commiteado, el
`frame-coverage` lo confirma y sus tests fijan las reglas del frame.

| Frame | Nombre | id | estado | commit / evidencia |
| --- | --- | --- | --- | --- |
| 01 | Arena / Lobby | `o92dU` | done | export `design/exports/01-lobby.html`; badge COLA ÚNICA + copy; IP.10–IP.11; 13/15 copia (2 desviaciones de producto) |
| 02 | Matchmaking: Searching | `tiBf9` | done | export `design/exports/02-matchmaking-searching.html`; pod propio + eyebrow + timer mm:ss; 13/13 copia |
| 03 | Matchmaking: Match Found | `SeaX1` | done | export `design/exports/03-matchmaking-found.html`; 10/11 copia — la única ausencia es el relleno del diseño, no copy |
| 04 | Duel: Resolving | `Yx86E` | done | export `design/exports/04-duel-resolving.html`; 12/13 copia — misma ausencia |
| 05 | Duel: Win | `G3p47g` | done | export `design/exports/05-duel-win.html`; 11/12 copia — `SOLICITUD VRF` omitido a propósito (S5) |
| 06 | Duel: Lose | `E8UfHf` | done | export `design/exports/06-duel-lose.html`; 11/12 copia — misma omisión |
| 07 | Wallet: Overview | `iKvf8` | done | export `design/exports/07-wallet-overview.html`; badge VERIFICADO ON-CHAIN + ESCROW; 16/16 copia |
| 08 | Wallet: Deposit | `R2OVcd` | done | 17/17 copia, sin delta |
| 09 | Wallet: Withdraw | `G6tNd` | done | 16/16 copia, sin delta |
| 10 | Duel History | `DY5Hf` | done | export `design/exports/10-duel-history.html`; 15/20 copia — ver desviaciones |
| 11 | Games | `L9XF6` | done | export `design/exports/11-games.html`; 17/19 copia — ver desviaciones |
| 12 | Practice | `xCQTT` | done | export `design/exports/12-practice.html`; 18/18 copia |
| 13 | Landing: Hero | `fxlFu` | done | export `design/exports/13-landing-hero.html`; 20/20 copia |
| 14 | Landing: Juegos y proceso | `J3rfkN` | done | export `design/exports/14-landing-process.html`; 20/21 copia — PPT retirado |
| 15 | Landing: Transparencia | `e0nTR` | done | export `design/exports/15-landing-transparency.html`; 23/23 copia |
| 16 | Landing: FAQ y cierre | `HG1PK` | done | export `design/exports/16-landing-faq.html`; 25/25 copia |
| 17 | Mobile: Lobby | `OCA1M` | done | export `design/exports/17-mobile-lobby.html`; 7/7 copia |
| 18 | Mobile: Duelo en vivo | `ileZK` | done | export `design/exports/18-mobile-duel.html`; 8/11 copia — ver desviaciones |
| 19 | Mobile: Billetera | `VRKZI` | done | export `design/exports/19-mobile-wallet.html`; 15/15 copia |

## Registro

- **Iteración 0 (contrato de tokens)** — `tokens: pending` → `done`.
  Generador + gate + 20 tests + `design/tokens.json` + `pen-tokens.css`.
  Gate RED 175 violaciones → GREEN 0. Suite web 298/2619, tsc 0, lint 0 errores.
  Ningún frame tocado: la precondición lo prohibía.

- **Iteración 1 — frame 01 Arena / Lobby** — `pending` → `done`.
  Delta real sobre lo ya implementado en PR #1571: el frame pide en el panel head
  el badge `COLA ÚNICA` junto al título, y el subtítulo dice «los cuatro juegos de
  azar». Añadido el badge (`<span>`, no un control) y corregido el subtítulo a
  «tres juegos», porque PPT está retirado (SPEC §5): el frame cuenta cuatro, el
  producto tiene tres, y manda el producto.
  Tests: IP.1 actualizado al copy correcto, IP.10 (badge presente) e IP.11 (badge no
  es un botón) nuevos, observados en RED antes de implementar.
  `frame-coverage` 13/15: las 2 ausencias restantes son exactamente esas dos
  desviaciones de producto (la frase de cuatro juegos y «Piedra, Papel o Tijera»).
  Verificado en vivo con el servidor de desarrollo: panel, badge y subtítulo presentes.
  Evidencia: export `design/exports/01-lobby.html` (markup real del frame, capas nombradas).

- **Iteración 2 — frame 02 Matchmaking: Searching** — `pending` → `done`.
  Delta: eyebrow `BUSCANDO RIVAL`, pod del jugador real (iniciales, `useRnsNameForAddress`,
  `TÚ`, dirección truncada, monto en juego), temporizador en `mm:ss` con `de 30 s` debajo,
  y `Buscando oponente` bajo el hueco del rival.
  Sin datos inventados: `kaito.ron` es el marcador de posición del diseño, no un dato del
  producto; cuando RNS no resuelve se muestra solo la dirección.
  Sustituidos los `var(--…)` arbitrarios por los tokens `@theme` que ya existen.
  Tests SS.14–SS.17 en RED antes de implementar. `frame-coverage` 13/13.
  Gates: web 298/2626, tsc 0, lint 0 errores, tokens 0 violaciones.

- **Iteraciones 3 y 4 — frames 03 y 04** — `pending` → `done`, delta cero.
  Ambos frames están ya completos en lo que el producto necesita: solo les falta la
  cadena `sin-nombre`, que es el **relleno del propio lienzo** (igual que `kaito.ron`),
  no copy del producto. `PlayerName` cae a la dirección truncada cuando no hay nombre
  RNS, que es la conducta correcta: mostrar «sin nombre» encima de la dirección sería
  peor producto, y fabricar un nombre violaría S5.
  Evidencia: exports commiteados; `frame-coverage` 03 = 10/11 y 04 = 12/13, y en los dos
  la única ausencia es esa. Tests que fijan las reglas de las dos pantallas:
  `FoundState.test.tsx` + `ResolvingState.test.tsx`, 24/24 en verde.

- **Iteración 5 — frame 07 Wallet: Overview** — `pending` → `done`.
  Delta: badge `VERIFICADO ON-CHAIN` junto a SALDO TOTAL y rename de la tile
  `EN JUEGO (CUSTODIA)` → `EN JUEGO (ESCROW)`. El rename no es cosmético: SPEC.md
  §Terminología define `Escrow` como el estado real y el frame usa esa palabra;
  dos nombres para el mismo estado es cómo un lector empieza a adivinar.
  Tests BC.3 (nuevo nombre) y BC.4 (badge) en RED antes de implementar.
  `frame-coverage` 16/16. Gates: web 298/2627, tsc 0, lint 0 errores, tokens 0.

- **Iteraciones 6–9 — frames 05, 06, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19** —
  `pending` → `done`. Export commiteado de los 19 frames en `design/exports/`.
  No hay delta de implementación en estos; lo que `frame-coverage` marca son
  desviaciones deliberadas, y cada una tiene su motivo:

  | Cadena del frame | Por qué no está |
  | --- | --- |
  | `kaito.ron`, `takeshi.ron`, `sin-nombre` | relleno del lienzo, no datos del producto (S5) |
  | `Piedra, Papel o Tijera` (frames 01, 11, 14) | PPT retirado (SPEC §5, GAMES.md) |
  | `Cara o Cruz`, `Mayor o Menor`, `WIN RATE` | mayúsculas de titulación inglesa; AGENTS.md manda sentence case y UI en español |
  | `Chess.js valida cada movimiento; el worker firma el resultado. Anti-cheat` | el worker **no** firma el resultado: copiarla sería una afirmación falsa sobre fondos. Decisión de producto pendiente |
  | `Netcode autoritativo en el worker. Próximamente en la arena.` | Pong ya está en la app; «próximamente» no describe su estado. Decisión de producto pendiente |
  | `SOLICITUD VRF` (frames 05, 06) | `DuelResult` no lleva id de solicitud; se omite en vez de rellenarlo (S5, test RST.13) |
  | `Resolviendo.` | la app usa `Resolviendo…` porque el estado es pendiente |
  | `Aleatoriedad solicitada · VRF` (frame 18) | la app ya muestra las dos partes en la misma fila (`Aleatoriedad solicitada` + `VRF · Ronin`); unirlas con `·` sería duplicar el render solo para igualar un separador |
  | `Comisiones` (frame 10) | `HistoryStats` no calcula comisiones: tiene `volumeNet` y `volumeUsdc`, no un agregado de fees. La tarjeta muestra NETO, que sí está calculado. Decisión de producto pendiente |
  | `Dos tiradas distintas. La más alta se lleva el bote.` | **implementado**: era la descripción de Dados en `GAME_META`; ahora dice lo que el frame pide |

  Geometría: los 19 frames ya están cubiertos por `width-guard.test.tsx` y los
  contratos de `pen-frame-contract.mjs` desde #1571; el export añade la capa que
  faltaba, la especificación que un revisor compara.

  Suite por dominio que fija las reglas de estos frames: duels 127 tests,
  landing 146, matchmaking 106, lobby 94, history 56, practice 56, wallet 56,
  games 14.

## LOOP COMPLETE

19 de 19 frames de pantalla `done`. Contrato de tokens `done`. Iteraciones
ejecutadas: 1 de tokens + 1 por frame con delta real (01, 02, 07) + verificación
del resto contra su export.

## Decisiones de producto pendientes (una cada una, no bloquean el resto)

El frame 11 escribe dos descripciones que el producto no puede sostener hoy. Copiarlas
sin decidir sería inventar afirmaciones sobre un producto con fondos reales:

1. **Ajedrez** — el frame dice «Chess.js valida cada movimiento; el worker firma el
   resultado. Anti-cheat». Chess.js sí valida; **firmar el resultado, no**: no hay
   `signMessage` ni `signTypedData` en `apps/worker/src/duels`. O se implementa la firma,
   o la tarjeta sigue con «Estrategia pura. 1 minuto por jugador.».
2. **Pong** — el frame dice «Netcode autoritativo en el worker. Próximamente en la
   arena». Pong ya está en la app (`PongGameProduction`), así que «próximamente» no
   describe su estado. Falta decidir si la tarjeta anuncia lanzamiento o describe lo que
   ya hay.
3. **Historial — «Comisiones»** — el frame 10 pone una tarjeta de comisiones pagadas; la
   app muestra NETO. `HistoryStats` no agrega fees (`volumeNet`, `volumeUsdc`), así que
   poner «Comisiones» exigiría añadir el cálculo al pipeline de estadísticas, no copiar
   una etiqueta. Hasta que se decida, la tarjeta sigue siendo NETO, que sí está calculado.

## Cierre de las decisiones de producto

Las tres se resolvieron contra el código y los docs, no por criterio propio. Dos se
implementaron porque el producto sí puede sostenerlas; la tercera se descarta porque
no existe la fuente.

1. **Ajedrez — implementado con la frase corregida.** `GAMES.md` §5 y
   `apps/worker/src/chess/resolver.ts:176` confirman dos de las tres afirmaciones del
   frame: chess.js valida, y el resultado se liquida on-chain con `resolveSkillDuel`
   y el `replayHash`. La tercera era falsa: no hay firma del worker en ese camino. La
   tarjeta dice ahora «Chess.js valida cada movimiento. El resultado se liquida
   on-chain con el replay.»
2. **Pong — implementado.** Pong está en `PLAYABLE_GAME_IDS` y jugable desde
   `/practica`; `GAMES.md` §6 describe su netcode autoritativo y su física determinista
   a 60 Hz. «Próximamente» era falso. La tarjeta dice «Netcode autoritativo en el
   worker. Física determinista a 60 Hz.»
3. **Comisiones — descartada, no pendiente.** `HistoryStats` no puede calcularla y el
   worker **no tiene endpoint de historial** (`/api/duels/history` no existe en
   `apps/worker/src`): las cuatro tarjetas del historial se alimentan de
   `MOCK_HISTORY_STATS` en todo entorno. Copiar «Comisiones» sería inventar un número
   sobre dinero. La tarjeta sigue siendo NETO.

Nota para el director: esa última revelación es más grave que la etiqueta. El historial
no tiene datos reales detrás. Merece su propia tarea, no un cambio de copy.
