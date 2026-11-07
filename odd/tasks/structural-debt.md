# Structural debt: one source of truth, zero live duplication

Closes the structural diagnosis of 2026-11-06 plus the pre-existing duplication it
exposed. Branch `refactor/structural-debt`, one work-unit commit per task.

## Specs

**S1 — The scope is everything diagnosed, and what is NOT touched is stated.**
"no dejes nada pre-existente (como los 37 clones)". Measured: of the 37 jscpd clones,
**9 are real code duplication** (~300 lines) and **28 are documents**. Of those 28,
the ones in `openspec/changes/archive/**` are a class-X record (immutable by
`docs/README.md`); deleting them would destroy evidence, so they stay and the reason
is recorded. The rest — the §12 methodology block repeated across 8 constitutions —
is a real hidden link and gets fixed.

**S2 — One source for the money.**
`calculatePrize` lives in `packages/shared` with no production consumer, while
`apps/web/src/duels/lib/prize-calculator.ts` re-implements the same formula and is the
one actually used. `MAX_FEE_BPS` is declared in the Solidity contract and again in
TypeScript with no test tying them. After this task: one implementation, one cap, and a
parity test that fails if either side drifts.

**S3 — The auth schema cannot be duplicated.**
`SiweAuthPayloadSchema` is copied verbatim in `apps/worker/src/ws/schemas.ts` and
`packages/shared/src/schemas/ws-messages.ts`. Two copies on the auth path mean a
hardening in one does not protect the other.

**S4 — Real code duplication reaches zero.**
Clones are removed by extracting the shared piece, never by deleting one side:
chess/pong resolvers, the two allowlist scripts, the Redis test fakes.

**S5 — The §12 methodology lives in one place.**
8 constitutions repeat the same methodology block. Editing it today means editing 8
files and nothing warns when one is missed.

**S6 — No magic time constants in production.**
16 literal `setTimeout` delays. Animation and test ones are legitimate and stay; the
production ones in `nonce-queue`, `bulkhead`, `pong/bootstrap`,
`engine-analysis-queue` and `useDuelResultVerification` become named constants.

**S7 — No compiler suppression without a type that removes the need.**
`apps/web/src/duel-intent/errors.ts:100` holds the only real `@ts-expect-error` in
production code. A type guard closes it.

**S8 — The knip baseline is not a graveyard.**
70 frozen issues. Each is triaged: real public API is documented as such, dead code is
deleted, and the baseline comes down.

**S9 — Behaviour does not change.**
`ARCHITECTURE.md:262`: this is a reorganisation, not a redesign. Same flows, same tests,
same results. A test that changes its expectation is a bug in the refactor.

## Tasks

| ID | Spec | What | Route | Commit |
|---|---|---|---|---|
| T1 | S2 | Single source for the prize formula and the fee cap, with contract parity | `packages/shared/src/constants/`, `apps/web/src/duels/lib/` | |
| T2 | S3 | `SiweAuthPayloadSchema`: one definition, worker imports from shared | `apps/worker/src/ws/schemas.ts` | |
| T3 | S4 | Extract the common part of `chess/resolver.ts` and `pong/resolver.ts` | `apps/worker/src/` | |
| T4 | S4 | Extract the common part of the two allowlist scripts | `scripts/hooks/` | |
| T5 | S4 | Redis test fakes: one implementation, not two | `apps/worker/test-support/`, `apps/worker/tests/` | |
| T6 | S5 | §12 methodology into one document | `docs/constitutions/` | |
| T7 | S6 | Named constants for production timings | various | |
| T8 | S7 | Type guard instead of `@ts-expect-error` | `apps/web/src/duel-intent/errors.ts` | |
| T9 | S8 | Triage the knip baseline and bring it down | `.knip-baseline.json` | |
| T10 | S1-S9 | Gate: zero code clones, full suite green | — | |

## Log

**L1 (verbatim request).** "Pasa a la ejecución. Trabaja ya. Arma un odd-tasks para
resolver TODO esto. Aplica mejores prácticas y estándares de la industria 2026. No
dejes nada pre-existente (como los 37 clones que mencionaste)."

**L2 — Starting measurement** (2026-11-06, `origin/main` = `1bf2226b`).
`test:dry:gate` rc=0 · 37 clones / 715 lines. Breakdown: 24 in `otros` (scripts, docs,
archived openspec), 12 in `apps/worker` (test fakes and resolvers), 1 in `contracts`.
`check:dead-code:gate` rc=0, 70 issues. `check:file-size` rc=0. `check:layers` rc=0 over
5 domain files.

**L3 — The 37 clones are not 37 debts.** Verified by reading each:
- **9 are real code** (~300 lines): 2 resolvers, 2 allowlist scripts, Redis fakes, the
  auth schema.
- **28 are documents**: `openspec/changes/archive/**` (class X, immutable: a `design.md`
  quoting its own `spec.md`) and the §12 methodology in 8 constitutions (a real hidden
  link).
Deleting the openspec archive would destroy a record. Declared, not touched.

**L4 — Finding not in the original diagnosis: `SiweAuthPayloadSchema` duplicated.**
`apps/worker/src/ws/schemas.ts` and `packages/shared/src/schemas/ws-messages.ts` hold the
same literal `z.object({ message, signature })`. It is on the auth path, so a hardening
in one copy does not protect the other. Enters as S3/T2.

**L5 — Design adopted, not invented.** For S2 the existing pattern is reused:
`packages/shared/src/constants/tier-parity.ts` (Engram #2445) compares the on-chain tier
table against `TIERS`. The fee cap joins that same piece instead of growing a new gate.

**L6 — Scope decision, declared.** `openspec/changes/archive/**` and the code quoted
inside `openspec/changes/effect-f5-logger/design.md` are **not touched**: they are
records and citations, not live code. `test:dry:gate` will keep counting them as clones
and that is correct — the gate measures text, not ownership.

**L7 — T2: dos catálogos WS que ya divergieron, y solo uno se ejecuta.**
Medido: `apps/worker/src/ws/schemas.ts` es el catálogo **vivo** (lo importan
`auth-handlers.ts` y `handlers.ts`). `packages/shared/src/schemas/ws-messages.ts` define
un catálogo paralelo que **solo se usa para dos constantes** (`CorrelationId`,
`SKILL_GAME_TYPE`); el resto de sus esquemas no los importa nadie, y el frontend no valida
con ninguno de los dos.

Nueve nombres aparecen en ambos. **Solo uno es idéntico**: `SiweAuthPayloadSchema`. Los
otros ocho **describen formatos distintos**:
- `shared` lleva `v: versionField` (envelope versionado).
- el worker lleva `correlationId` (dedupe por idempotencia).

Y `.pi/skills/message-protocol-design/SKILL.md:57` documenta el envelope canónico con
**`v` y `correlationId` a la vez**: ninguno de los dos catálogos lo implementa completo.

**Decisión que hace falta, y por qué no la tomo yo:** unificar los dos catálogos cambia
el formato de cable, que es un contrato que otros consumen (item 3 de riesgo alto) y
violaría S9 (el comportamiento no cambia). Hay tres salidas posibles y el director tiene
que elegir: (a) el worker adopta el envelope de `shared` con `v` y `correlationId`;
(b) `shared` se alinea con lo que el worker ya ejecuta; (c) el frontend empieza a validar
y se convierte en el tercer consumidor del contrato.

Lo que **sí** queda hecho en T2: `SiweAuthPayloadSchema` tiene una sola definición (la de
`shared`, que es el paquete de contrato) y el worker la importa. Cero cambio de
comportamiento; 670 tests de `src/ws` en verde.

**L8 — T5: el límite real de la consolidación de fakes.**
Cuatro ficheros BDD pasan a re-exportar de `test-support`: `bdd-mock-redis-pipeline.ts`,
`bdd-mock-redis-string-commands.ts`, `bdd-mock-redis-sorted-set-commands.ts` y (parcial)
el store. Pero el store **no se pudo** consolidar, y la razón es medida, no supuesta:

`test-support/mock-redis-store.ts` importa `vi` de vitest. El runtime de BDD es
**CommonJS** (tsx + cucumber) y revienta al cargarlo:
`Error: Vitest cannot be imported in a CommonJS module using require()`.
Lo intenté, la suite BDD cayó, y revertí esa parte. Los ficheros de comandos y el
pipeline **no** importan vitest, así que esos sí consolidan.

Consecuencia: el clon de 12 líneas entre los dos stores queda vivo, y no por descuido —
los dos mundos tienen runtimes incompatibles. Unificarlo exigiría sacar el store a un
módulo sin vitest, que es un refactor de otra naturaleza.

Además, los dos ficheros de comandos no eran subconjuntos puros: el BDD tenía
`cmdSet` con soporte `EX` y `cmdZrangebyscore`, que `test-support` no tenía. En vez de
elegir uno y perder comportamiento, el superconjunto pasa a `test-support` y el BDD
re-exporta. 2941 tests de worker y 2575 pasos de BDD en verde lo confirman.

**L10 — T10: mi propio refactor de T4 dejó ciego un gate de seguridad, y lo cazó el test nuevo.**
Al fusionar `readStagedManifest`/`readHeadManifest` en `readManifest(gitShow)` (T4), el callback
perdió su argumento: `readManifest` invoca `gitShow()` sin parámetros, pero los call sites seguían
pasando `(p) => git show :${p}`. Resultado en producción: `git show :undefined` → null → el gate
comparaba **HEAD contra nada** y respondía rc=0 siempre. Los dos gates de supply-chain
(`check-new-deps.mjs`, `check-build-scripts-allowlist.mjs`) estuvieron ciegos al lado staged desde
`b9fc2746` hasta este commit.

**Por qué no lo cazaron los 556 tests de `hooks.test.mjs`:** ninguno ejercita el bucle de lectura
de manifests. Prueban las funciones puras (extracción, comparación, parseo de allowBuilds) y mockean
la E/S. Un gate puede estar roto en su único punto de contacto con git y tener la suite verde.
Lo cazó `MP.1`, que inyecta un `execFile` falso y asserta los argumentos exactos que recibe.

Arreglado con `readManifestPair(execFile, path)`, que cierra sobre `path` en lugar de esperar que
`readManifest` se lo pase. Verificado con una sonda real: HEAD y staged se leen ambos (antes,
staged era null).

**Lección aplicada:** «el gate hace X» hay que ejecutarlo, no leerlo. Ejecuté los gates tras T4 y
dieron rc=0 — que es exactamente lo que hace un gate ciego. El rc=0 no era prueba de que funcionara.

**Clones restantes tras T10: 5 de código, todos con razón medida.**
- `mock-redis-store.ts` ↔ `bdd-mock-redis-store.ts` (12L): runtimes incompatibles (vitest vs CJS).
- `AccountingInvariant.t.sol` ↔ `VRFTransientReentry.t.sol` (15L): setup de Foundry; unificarlo
  acopla dos suites de invariantes que deben poder divergir.
- `check-new-deps.test.mjs:727` ↔ `:759` (22L): dos casos de test distintos que comparten forma.
- `handleSeedStored` en los dos resolvers (18L): comparten forma pero el cuerpo diverge por
  dominio (prefijo de log, campos del resultado); extraerlo sería un `if (isChess)`.

**L11 — T10 cierre: el DRY gate da un falso positivo por desplazamiento de líneas.**
Medido en ambos lados con el mismo jscpd y la misma config:

| | clones | líneas duplicadas |
|---|---|---|
| `origin/main` | 37 | 715 |
| esta rama | **18** | **291** |

(−51 % de clones, −59 % de líneas). Aun así `test:dry:gate` falla con «3 new clones»,
porque compara **coordenadas** (`fichero:línea`), no conceptos. T6 movió el §12 de las
constituciones y los bloques que ya existían aparecieron con otra línea.

Los 3 «nuevos» son la **estructura compartida de las constituciones**: la tabla de
propiedades, el aviso «Si añades una propiedad nueva…» y el encabezado de §13. Esa
simetría es deliberada — permite leer cualquier constitución igual — y destruirla para
satisfacer una métrica de texto sería el error opuesto. Es el mismo patrón que ya
registré en Engram #5180: el % de jscpd sobre un conjunto que se ha reordenado no mide
la calidad del cambio.

**Lo que sí quité** (era redundancia real, no simetría): la frase
«Las decisiones arquitecturales del dominio no son obvias. Documentadas aquí para que un
reviewer futuro entienda los trade-offs antes de proponer cambios» repetida en 4
constituciones — decía lo que el título «§13 Decision log — por qué este diseño y no
otro» ya dice, que es exactamente lo que `clean-code` prohíbe.

**Decisión pendiente del director:** el gate bloqueará el push mientras `origin/main`
tenga la versión larga del §12. Al mergear esta rama, `origin/main` pasa a tener la
versión corta y los 3 bloques dejarán de ser «nuevos». Alternativa si se prefiere no
mergear todavía: aceptar el gate con conocimiento del neto medido.

## Seguimiento (rama `refactor/structural-debt-followup`) — cierre de los abiertos

**L12 — `build-saga-deps.ts` sí era muerto, y su test guardaba un invariante que nadie probaba en el código vivo.**
Medido: `createDuelSaga` lo importan solo `bot-queue-handler.ts:14,76` y `bot.ts:19`, y ambos le pasan
`buildBotSagaDeps`. El camino humano **no** usa el saga: `join-queue.ts:352` llama a `proposeCommit`,
que es ADR-0026 (el emparejamiento no firma; cada jugador firma su lado). Así que `build-saga-deps.ts`
era la variante del camino join-queue previa a ADR-0026 y quedó huérfana. El comentario de cabecera de
`join-queue.ts` decía «trigger saga» y «Requeue helpers extracted to build-saga-deps.ts»: las dos cosas
falsas. Corregido citando ADR-0026.

**Lo importante no era borrar el fichero, era el test.** `D5.2a`/`D5.3` leían `build-saga-deps.ts` **como
texto** para verificar el invariante de JD-A6: en estado on-chain desconocido, `receiptCheck` debe lanzar,
nunca resolver `null` (un `null` se lee como «no éxito», el saga compensa y el escrow del jugador queda
varado on-chain). Ese invariante **sí** está en el código vivo (`bot-saga-deps.ts:53` hace `throw err`),
pero **no tenía ningún test**: el único que lo miraba apuntaba al fichero muerto.

Arreglo: `matchmaking/bot-saga-deps.test.ts` con tres casos **conductuales** (no coincidencia de texto)
sobre el builder que el camino de bots realmente llama — BS.1 rechaza en fallo de RPC, BS.2 éxito, BS.3
revertido. **Probado que puede fallar**: sustituir `throw err` por `return null as never` pone BS.1 en rojo
y deja BS.2/BS.3 verdes, que es exactamente la firma del bug A6.

knip: 55 → 54. Worker: 2944 pasan / 4 skips preexistentes.

**L13 — N4: los «10 códigos duplicados web↔shared» eran falsos; lo que sí había era un bug de verdad.**
Corrección de mi propio reporte anterior. Medido: solo **2 de los 10** existen en `packages/shared`
(`INSUFFICIENT_BALANCE`, `INVALID_TIER`); los otros 8 son identificadores de error de *intents* que solo
usa la web. Además `WsErrorCode` de shared es un registro **numérico** (4000-4500) para el cable, no una
lista de nombres. No eran un contrato duplicado: eran 10 constantes `export` que **nadie importaba**
(`rg` sobre `apps/web` y `packages`: cero imports; el único consumidor externo del fichero es
`parseIntentError`). Se inlinean como claves literales del mapa y desaparecen: −10 exports, knip 54 → 44.

**Y el test nuevo encontró un bug real.** `parseIntentError` tenía un comentario que decía «walk viem
cause chain for reliability» encima de un `if` que leía **solo** el mensaje de la capa superior. viem
envuelve el rechazo del wallet en `ContractFunctionExecutionError`, así que «User rejected» vive en el
`cause`, no arriba: el jugador que cancelaba en su wallet veía «La transacción falló» en lugar de
«Transacción cancelada». `PE.2` lo puso en rojo a la primera. Arreglado con dos pasadas sobre la cadena
(`errorChain`): primero rechazo del wallet —gana por significado, no por profundidad—, después el mapeo
de reverts. Cuatro casos nuevos, 72/72 en `duel-intent`.

**Rutas muertas en la skill `idempotency-patterns`.** Citaba `apps/worker/src/lib/idempotency.ts` y
`apps/worker/src/lib/with-idempotency.ts`; ninguna existe (la casa del worker es `src/infra/`). Ahora los
bloques dicen que son patrón ilustrativo y que el helper no existe hoy, para que no vuelvan a pudrirse.

**L14 — N5: los catálogos WS no son duplicados, son dos protocolos, y el doc mentía.**
Medido antes de tocar nada:

| | fichero | líneas | exports | quién lo usa |
|---|---|---|---|---|
| vivo | `apps/worker/src/ws/schemas.ts` | 237 | 20 | los handlers del worker (validación real del tráfico entrante) |
| casi muerto | `packages/shared/src/schemas/ws-messages.ts` | 332 | 27 | el worker importa **3** símbolos (`CorrelationId`, `SiweAuthPayloadSchema`, `SKILL_GAME_TYPE`) |

- **El frontend no importa `schemas/ws-messages.ts` en ningún sitio.** Usa los tipos de `types/message.ts`.
- Los dos **no son el mismo protocolo**: shared valida `DuelChooseSchema.requestId` con `ulidField` (26 chars
  Crockford) mientras el worker acepta UUIDv7 y cadenas opacas de hasta 64 chars. **Mover el worker a shared
  rechazaría mensajes que hoy son válidos** — es un cambio de contrato de cable, no una deduplicación.

Por eso **no unifiqué**: hacerlo habría roto clientes. Lo que sí hice (N5a) es dejar de mentir en la
documentación: `data-validation-patterns` decía «Both apps/web and apps/worker import the same schemas —
single source of truth, no duplication» y es falso; `message-protocol-design` mandaba a shared como
«canonical Zod schema» y el catálogo vivo está en el worker. Las dos skills dicen ahora el estado real,
con la regla operativa mientras no se decida (mensaje nuevo → worker + `types/message.ts`).

**N5b queda como decisión del director** (ver la pregunta al final del reporte): el contrato WS tiene dos
finales posibles y ninguno es «obvio».
