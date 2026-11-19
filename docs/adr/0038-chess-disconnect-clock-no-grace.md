# La desconexión no pausa el reloj del ajedrez: sin gracia paralela

El reloj de ajedrez es la única autoridad del tiempo: sigue corriendo durante una
desconexión, sin temporizador de gracia que se sume a él.

## Contexto

La regla de producto (`VISION.md` §7.2, `SPEC.md`) fija la duración de toda partida en la
horquilla 60–90 s. El ajedrez implementaba dos cuentas de tiempo separadas: un reloj de
60 s por jugador (`game-manager.ts` `tickClocks`, la autoridad real) y una "gracia de
desconexión" de 60 s (`CHESS_DISCONNECT_GRACE_MS`, `orphan-handler.ts`) que sumaba hasta
120 s y contradecía la horquilla.

Durante la revisión de la brecha (2026-11-18) se verificó además que el `OrphanHandler`
era **código muerto en producción**: el WS server nunca llamaba a
`orphanHandler.handleDisconnect` (solo al del Pong, con su propio manejo de gracia por
juego), así que la gracia de ajedrez ni siquiera se armaba. El comportamiento real de
producción ya era "el reloj sigue corriendo": la desconexión consume el reloj del
jugador activo, y si llega a cero, el rival gana por timeout.

El director decidió (2026-11-18) que ese comportamiento real es el producto deseado:
"si se le va la conexión al jugador, el tiempo sigue bajando; pierde segundos valiosos
o gana el rival", como en cualquier juego online.

## Decisión

Vamos a eliminar la gracia de desconexión del ajedrez y su handler: el reloj
(`ClockTicker` → `tickClocks`) es la única autoridad del tiempo y nunca se pausa.

- Se elimina `orphan-handler.ts`, sus tests, el wiring en `bootstrap-chess.ts` /
  `bootstrap.ts` y la variable `CHESS_DISCONNECT_GRACE_MS` (schema, validador,
  `.env.example`).
- Reconectar tras una caída simplemente retoma la partida con el reloj ya descontado:
  el jugador vuelve y ha perdido esos segundos. Sin penalización adicional, sin
  forfeit por desconexión en sí.
- Si el reloj del jugador desconectado llega a cero, gana el rival por timeout
  (camino existente, sin cambios).
- El caso "ambos desconectados" desaparece como flujo especial: si ambos relojes
  llegan a cero, el timeout del que esté en turno resuelve el duelo, y el desempate
  de tablas sigue gobernado por ADR-0029.

## Consecuencias

- **Positiva**: la duración vuelve a cumplir la horquilla normativa 60–90 s sin
  excepciones; se borra un módulo muerto (~200 líneas + 2 archivos de test) que nunca
  corrió en producción; una menos variable de entorno que calibrar.
- **Negativa**: un jugador con conexión inestable pierde segundos reales de reloj y
  puede perder el duelo por timeout sin desconexión "perdonable". Es aceptado por
  diseño.
- **Compensación**: simplicidad y honestidad del reloj a cambio de tolerancia con la
  mala conexión — el jugador con mala conexión ya sufre latencia de todos modos.

## Alternativas consideradas

- **Gracia que consume el reloj** (la gracia descuenta del reloj en vez de sumarse):
  Rechazada — la gracia nunca corrió en producción (código muerto); mantenerla para
  "consumir el reloj" es conservar un módulo que no aporta nada sobre el reloj solo.
- **Gracia paralela con horquilla extendida a 120 s**: Rechazada — rompe la promesa de
  producto de 60–90 s y el director la descartó explícitamente.
- **Gracia corta configurable (5–10 s) como cortesía mínima**: Rechazada — añade de
  vuelta el mismo mecanismo que se elimina, con la misma complejidad y otro parámetro
  que calibrar; el reloj ya es la cortesía correcta.
