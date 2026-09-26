## Cierre de frontend — tie phases eliminadas

`HLPhase` en `StatusText.tsx` ya no incluye `tied-reveal`, `tie-text`,
`reroll-scramble`, `reroll-reveal`. El render solo conoce las 5 fases
(suspense, reveal-player, reveal-opponent, comparison, feedback).
`comparison` muestra numeros; `feedback` muestra win/lose.
`tiedValue` prop removida (era hardcoded `0` en call site).

`HigherLowerAnimation.tsx` ya no valida fuera de rango 1-100 (el resolver
garantiza el rango). Tests de invalid display (HLA.15/HLA.16) eliminados.

## Estado del worker

Lo que esta rama tiene en el worker: el ABI de `requestDuelSeed` /
`resolveSkillDraw` / `DuelSeedStored`, el handler del evento en `events/processor.ts`,
el wiring de la física de Pong (techo de velocidad y sub-pasos) y la eliminación
de `crypto.getRandomValues` del camino de resolución.

## Estado del worker: cerrado

Los cinco puntos que este documento listaba como bloqueantes del merge están hechos
(commit `1c81934a` y los siguientes). Se deja constancia de cómo, porque el documento
es la evidencia:

1. **Persistencia duradera.** El pendiente vive en Redis
   (`pending-draw-seed:{duelId}`, TTL 30 min) con recuperación al arranque. Un
   reinicio del worker ya no pierde la resolución ni deja el duelo atascado.
2. **Inyección por constructor.** Fuera el `let` de módulo y su setter: los dos
   resolvers reciben el servicio por constructor y no queda estado global mutable.
3. **Código muerto retirado.** `resolveSkillDuelDraw` no existe en ninguna ruta ni en
   el ABI. Un empate llega por `SkillDuelDrawDecided` y se trata como **pago**: se
   resuelve con el ganador que pagó la cadena, se emite `DuelResolved` y el seed real
   viaja en `duel:resolved` en lugar de un `'0'` de relleno, que hacía el resultado
   imposible de verificar.
4. **Composición.** El servicio se inyecta en `bootstrap.ts` y en el bootstrap de
   Pong, y la recuperación de pendientes se llama al arrancar.
5. **Tests rojos reescritos, no silenciados.** Ningún test borrado ni marcado como
   skip por este trabajo; la suite del worker queda en 2540 tests y 0 fallos.

El evento se amplió además con `gameType`, `prize` y `fee`. Sin `gameType` el router
leía el tipo de juego del estado local y caía en un `0` fabricado —cara o cruz, un
juego que nunca empata—, lo que mandaba un pago real a la rama de tipo desconocido;
sin el importe, el consumidor habría tenido que recalcular comisiones fuera de la
cadena, en otro lenguaje, en un camino de dinero.

## Pendiente menor: tubería muerta del empate en el frontend

Queda munición de la época en que el empate existía, sin efecto sobre dinero ni
sobre lo que se ve:

- `useDicePhaseSequence` recibe `isTie: false` fijo y `DiceAnimation` pasa `tiedValue`
  con un valor que ya nadie lee.
- `PracticeContent` mapea `isTie: result.outcome === 'draw'` sobre un outcome que ya
  no se produce.
- `GameResult.isTie` sobrevive porque el ajedrez lo usa con otro significado: la
  partida quedó tablas, que es un estado legítimo del tablero mientras el VRF decide
  el duelo, y dos modos (práctica y duelos simulados) todavía lo leen.

No bloquea el merge; se retira cuando se decida si `isTie` sigue significando algo en
el tipo compartido.

## Resolved: removed `fulfillExternalSeed`

Deleted 2026-09-22 per authorized task. The function accepted any operator-supplied
seed for a duel, making the outcome computable before resolution (~2 attempts on
average to guess the right seed for a hash(seed, gameRecord) draw path). This
violates OWASP SC Top 10:2026 SCWE-024 (Unreliable Random Values) and SCWE-153
(Improper Neutralization of Direction Permutation in Protocol). The VRF-only path
(`requestDuelSeed` → VRF callback → stored seed) remains the sole randomness source.
`deploy-mainnet-seed-consumer.ts`, the `MinimalVRFConsumer` contract, the seed-courier
worker module, and the `external-seed-fallback.test.ts` suite were deleted alongside.