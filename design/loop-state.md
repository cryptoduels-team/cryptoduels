# Estado del bucle — implementación del Pen master

Estado de cada frame de `design/cryptoduels-master.pen`.
Reglas del bucle: `design/LOOP-PROMPT.md`. Procedimiento: `design/IMPLEMENTATION-PROCEDURE.md`.

## Contrato de tokens

`tokens: done` — verificado.

`scripts/design/gen-tokens.mjs` genera `design/tokens.json` y
`apps/web/app/tokens/pen-tokens.css` desde el `.pen`.
`scripts/design/check-tokens.mjs` es el gate (drift + uso) y está en `pnpm ci:local`
como `check:tokens`; su suite propia es `pnpm test:design-tokens`.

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
| 05 | Duel: Win | `G3p47g` | pending | — |
| 06 | Duel: Lose | `E8UfHf` | pending | — |
| 07 | Wallet: Overview | `iKvf8` | done | export `design/exports/07-wallet-overview.html`; badge VERIFICADO ON-CHAIN + ESCROW; 16/16 copia |
| 08 | Wallet: Deposit | `R2OVcd` | done | 17/17 copia, sin delta |
| 09 | Wallet: Withdraw | `G6tNd` | done | 16/16 copia, sin delta |
| 10 | Duel History | `DY5Hf` | pending | — |
| 11 | Games | `L9XF6` | pending | — |
| 12 | Practice | `xCQTT` | pending | — |
| 13 | Landing: Hero | `fxlFu` | pending | — |
| 14 | Landing: Juegos y proceso | `J3rfkN` | pending | — |
| 15 | Landing: Transparencia | `e0nTR` | pending | — |
| 16 | Landing: FAQ y cierre | `HG1PK` | pending | — |
| 17 | Mobile: Lobby | `OCA1M` | pending | — |
| 18 | Mobile: Duelo en vivo | `ileZK` | pending | — |
| 19 | Mobile: Billetera | `VRKZI` | pending | — |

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
