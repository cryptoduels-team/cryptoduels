
## Estado del worker tras la primera pasada (no fusionable)

Lo que esta rama **ya tiene** en el worker: el ABI de `requestDuelSeed` /
`resolveSkillDraw` / `DuelSeedStored`, el handler del evento en `events/processor.ts`,
el wiring de la física de Pong (techo de velocidad y sub-pasos) y la eliminación
de `crypto.getRandomValues` del camino de resolución.

Lo que **falta y por qué bloquea el merge**:

1. **Persistencia duradera.** El registro pendiente vive en un `Map` en memoria
   (`duels/state.ts`). Un reinicio del worker pierde la resolución y deja el duelo
   atascado con dinero en escrow. Tiene que ir al mismo store que ya usan las sagas
   y el seed courier, con la misma disciplina de claves y TTL.
2. **Inyección por constructor.** El servicio se inyecta con un `let` de módulo más
   un setter (`chess/resolver.ts`). El repo usa inyección por constructor; un estado
   global mutable no es aceptable y además dificulta el test.
3. **Código muerto hacia una función borrada.** `resolveSkillDuelDraw` sigue cableado
   en `duels/creator.ts` y `duels/duel-operator.ts`. Esa función ya no existe en el
   contrato: cualquier camino que la alcance falla en runtime. Hay que retirarla
   junto con su entrada en el ABI y decidir explícitamente qué hace un duelo de Pong
   con `reason: 'draw'` distinto de la muerte súbita.
4. **Composición.** Falta inyectar el servicio en el arranque y llamar a la
   recuperación de pendientes, para que un worker que arranca retome lo que quedó a
   medias.
5. **Seis tests rojos** en `resolver-abort.test.ts`, `resolver-recovery.test.ts` y
   `resolver-resilience.test.ts`: afirman el comportamiento viejo (incluida la moneda
   local) o prueban funciones retiradas. Se reescriben o se borran, nunca se silencian.

## Criterio de cierre del worker

1. Ningún camino llama a funciones que no existan en el ABI desplegado; hay un test
   que lo demuestra por grep y por flujo.
2. La resolución pendiente sobrevive a un reinicio: test con el store real.
3. El servicio entra por constructor y los tests no dependen de estado global.
4. La composición arranca la recuperación y hay un test de reanudación.
5. Los 6 tests rojos resueltos por reescritura, no por skip.
6. `tsc`, biome y la suite del worker limpios.
