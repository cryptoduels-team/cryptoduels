# BDD suite green — 27 failing steps

Restaurar `pnpm run test:bdd` a verde (27 pasos fallidos, 0 rc). Solo `specs/`; no se toca `apps/worker/src` salvo que el diagnóstico lo exija.

## Specs

S1. `pnpm run test:bdd` termina con exit code 0 y `0 failed steps`.
S2. Ninguna expectativa de comisión se escribe a mano: se lee de `TIERS` (`packages/shared/src/constants/tiers.ts`), que es el espejo exacto de la tabla canónica `docs/product/SPEC.md` §4.1. Tabla vigente: Nano 1000, Micro 600, Standard 500, Pro 400, Elite 300, Champion 250 bps. Fórmula: `comisión = floor(bote × bps / 10000)`, `premio = bote − comisión`.
S3. Toda address sintética que un step entregue a código de producción debe ser hex de 40 nibbles válido (`/^0x[0-9a-fA-F]{40}$/`). Un label humano (`0xjoin`, `P4`, `0xzzz`) se deriva a address determinística válida, no se rellena con ceros: rellenar conserva letras no-hex (`j`, `o`, `i`, `n`, `P`, `z`) y `normalizeAddress` las rechaza.
S4. Ningún step escribe en el registro de producción un estado que `WorkerDuelStatus` no conozca. `WorkerDuelStatus` es exactamente `ACTIVE | RESOLVED | CANCELLED | EXPIRED`; `WAITING` y `MATCHED` son vocabulario del modelo BDD y no cruzan la frontera.
S5. Los 27 fallos se clasifican por causa raíz y ningún arreglo actualiza una expectativa sin cotejarla contra `docs/product/SPEC.md`. Una expectativa que se ajusta a la salida del código en vez de al documento canónico es un defecto, no un arreglo.

## Tasks

| ID | Spec | Qué | Ruta | Commit |
|---|---|---|---|---|
| T1 | S3 | Helper `labelToAddress(label)` determinístico (keccak256 → 20 bytes → hex); sustituir los `padEnd(40,'0')` de matchmaking y `createBDDPlayer` | `apps/worker/tests/label-address.ts`, `apps/worker/tests/bdd-helpers-clients.ts`, `specs/step-definitions/matchmaking/` | `552c4317` |
| T2 | S2 | Actualizar las expectativas de comisión de los feature files a la tabla canónica | `specs/features/game-resolution/prize-distribution.feature` | `552c4317` |
| T3 | S4 | `setDuelStatus` deja de escribir `WAITING`/`MATCHED` en el registro de producción | `apps/worker/tests/bdd-testable-duel-state.ts`, `specs/step-definitions/duel-lifecycle/state-then.steps.ts` | `552c4317` |
| T4 | S1 | Cerrar los 2 fallos restantes: `redis.atomicRemovePlayer` ausente en el fake; `INVALID_JSON` comparado contra código numérico | `apps/worker/tests/bdd-mock-redis*.ts`, `specs/step-definitions/ws/ws-shared-then.ts` | `552c4317` |
| T5 | S1,S5 | Verificar: `test:bdd` rc=0, 0 failed; `test:bdd:assertions` rc=0; lint rc=0 | — | `552c4317` |
| T6 | S1 | **No prevista.** Gate de tamaño desalineado: un fichero ausente en la baseline no avanzaba `pathIdx` y corría todos los demás. Bloqueaba el push sobre ficheros ajenos al cambio. | `scripts/file-size-baseline.mjs`, `scripts/check-file-size.test.mjs` | `5a543423` |

## Log

L1 (petición del director, verbatim):
> Procede con el PR de BDD. Investiga. Mejores prácticas y estándares de 2026

L2 (diagnóstico, medido sobre `reports/cucumber-report.json` del run de 19:21, 27 failed steps):

| Familia | Nº | Clase | Causa raíz |
|---|---|---|---|
| `normalizeAddress: not a 20-byte hex address` | 12 | cableado BDD | El label humano se rellena con ceros y conserva letras no-hex (`0xjoin`, `P4`, `0xzzz`). `normalizeAddress` exige `/^0x[0-9a-fA-F]{40}$/`. |
| `Fee mismatch` | 11 | deriva de spec | Feature files conservan la tabla vieja (500/400/350/300/250/200 bps). La canónica (SPEC.md §4.1, `c51a0076` #1483) es 1000/600/500/400/300/250. |
| `Unknown status: WAITING` | 1 | cableado BDD | `setDuelStatus` escribe `WAITING` en el registro de producción por un cast; `statusToNumber` lanza. |
| `saga ... production state is "MATCHED"` | 1 | cableado BDD | Igual: `MATCHED` no existe en `WorkerDuelStatus`; `cancelDuel` no puede transicionar. |
| `redis.atomicRemovePlayer is not a function` | 1 | mock incompleto | El fake de Redis no implementa el método que el código llama. |
| `Expected ... "INVALID_JSON" but found: 4000` | 1 | aserción mal formada | Compara código simbólico contra código numérico de cierre WS. |

**0 bugs de producto.** La producción está correcta en las seis familias: `tiers.ts` coincide con SPEC.md, `WorkerDuelStatus` es coherente, `normalizeAddress` aplica la validación estricta que el commit `69ff66cb` ("strict address validation and the fixtures it requires") introdujo a propósito.

L3 (por qué nadie se enteró): el job `bdd-tests` de `.github/workflows/bdd.yml` tiene `if: github.event_name == 'schedule'` (decisión de cuota, `42204da5`, 2026-09-28). 39 de los últimos 40 runs están `skipped`; el único real (2026-11-05, `main`) falló. Ni `ci:local` ni `pre-push` ejecutan BDD. Corregir los 27 sin cerrar esto no impide la recaída; el gate se decide aparte (norma de clase N, firma del director).

L4 (resultado): `pnpm run test:bdd` **rc=0, 344 escenarios / 2575 pasos**. Verificado también `test:bdd:assertions`, `test:file-size` (62), `type-check` (5/5), `lint`, `type-check:hooks`, `test:hooks` (556), `worker test:run` (2934).

L5 (decisión del director, verbatim): «los runs se quedan como skipped por cuota free tier que tenemos, no hagas nada ahí». El `if: schedule` de `bdd.yml` **no se toca**. Consecuencia aceptada: ni `ci:local` ni `pre-push` ejecutan BDD, así que la suite puede volver a podrirse en silencio.

L6 (hallazgo no previsto, T6): el primer push fue bloqueado por el gate de tamaño sobre dos ficheros ajenos al cambio (`CryptoDuelsVault.baseline.json` reportado como «was 4», `duel-seeds.golden.json` como «was 42»; son 538 y 974). Causa: `git cat-file --batch` ecoa la línea de entrada cuando el objeto no existe, y el parser solo avanzaba `pathIdx` para los objetos que sí leía. Una ruta ausente en la baseline no consumía índice, así que todos los blobs siguientes se registraban bajo la ruta anterior. **Corta en las dos direcciones**: bloquea un push limpio, o deja pasar un fichero crecido bajo la cuenta de un vecino más pequeño. Arreglado con el incremento que faltaba + test `ALN.1`, verificado en ambos sentidos.

L7 (PR): **#1627**, 9 checks pass / 0 fail, `MERGEABLE/CLEAN`.

L8 (enterprise-review v3.2.0, SUBSTANTIAL: 28 ficheros, 6 rutas críticas):

- **R0**: Semgrep Pro requiere login → motor OSS, 0 findings / 0 errores de parseo en los 18 ficheros del diff. `pnpm audit`: 0 high/critical (4 ignoradas con allowlist vigente). Sin workflows ni `contracts/` tocados → pwn-request y Slither N/A. DRY gate: 37 clones, **0 nuevos**.
- **R1** (`e7ec3abf`, 6 agentes THOROUGH): 2 HIGH reales. (a) **La misma clase de defecto que arreglaba el PR seguía viva en 5 ficheros hermanos** — `duel-lifecycle/helpers.ts` (`addr()`), `pubsub-broadcast`, `pubsub-sharding`, `prize-calculation-steps`, `pong-resolution-game`. `saga-given.steps.ts:29` pasa de verdad `'player-42'` por `addr()` → `0xplayer42…`, inválido; solo pasaba porque esos escenarios no llegan a `normalizeAddress`. (b) `saga-then.steps.ts` comparaba contra el valor crudo en vez del mapeado. MEDIUM: `DuelStatus` no podía representar `EXPIRED`; el branch `spaceIdx === -1` tenía el mismo desync; **no había test que verificara TIERS contra SPEC.md**, que es la causa raíz de todo el PR.
- **R2** (`3899da8a`, 4 agentes STANDARD): 3 wrappers de una línea eliminados; `batchLocAtSha` acepta un `runner` inyectable para poder testear el branch del header malformado (`ALN.2`, verificado en ambos sentidos); tests de alineación movidos a `scripts/file-size-alignment.test.mjs` al superar el presupuesto de 5 000 tokens.
- **Refutados con medición** (no aceptados): "BLOCKER en `toProductionStatus`" (TS lo detecta con `TS2366`); "la migración de direcciones cambió expectativas" (ningún escenario aserta una dirección literal); "SPEC-Parity puede pasar en vacío" (los 3 casos de tabla malformada fallan en el guard de longitud); "el caso 2 de `labelToAddress` es innecesario" (`0xaaa`/`0xbbb`/`0xccc` son labels reales en los features y dependen de él).

L9 (T6 corregido): el gate de tamaño se arregló en `scripts/file-size-baseline.mjs` con su test en `scripts/file-size-alignment.test.mjs` (no en `check-file-size.test.mjs`, que es la capa de decisión).
