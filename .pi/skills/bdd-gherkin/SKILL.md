---
name: bdd-gherkin
description: "Escribir features Gherkin y step definitions Cucumber en CryptoDuels — estructura specs/, BDDWorld, runner, CI, convenciones español RAE. Trigger: crear/modificar features .feature, step definitions, escenarios BDD, Cucumber Expressions, tags, @bdd, run-bdd, test:bdd."
trigger: "cuando escribas features Gherkin, step definitions Cucumber, o escenarios BDD en specs/"
verified: 2026-11-24
version_tracked: "@cucumber/cucumber 13.3.0"
scope: shared
auto_invoke:
  - "escribir feature Gherkin"
  - "crear step definitions"
  - "añadir escenarios BDD"
  - "corregir tests BDD"
  - "run-bdd"
---

# BDD/Gherkin — CryptoDuels

## Contexto del Proyecto (CryptoDuels)

Sistema BDD con Cucumber 13.3.0 (última estable, release 2026-10-05 — [releases](https://github.com/cucumber/cucumber-js/releases), [CHANGELOG](https://github.com/cucumber/cucumber-js/blob/main/CHANGELOG.md)) + `tsx ^4.23.15` como loader + `@cucumber/cucumber-expressions` 20.1.0 (transitiva de 13.3.0, ver `pnpm-lock.yaml`), runnable con `pnpm test:bdd`. Living BDD source of truth is `specs/features/` + `specs/step-definitions/` (352 escenarios en 43 features, contado 2026-11-17, across auth, matchmaking, duels, events, WS).

### Notas de Cucumber 13.x (breaking changes y novedades)

- **`cucumber-expressions` 20.0.0 es ESM puro** (breaking, PR #431): un consumidor CommonJS ya no puede `require()` el paquete, tiene que `import` o usar `.mjs`. Aquí no rompe porque `specs/tsconfig.json` compila en `NodeNext` y el loader es `tsx`; sí rompe cualquier script `.cjs`/`require()` propio que quisiera reutilizar las expresiones. Ver [CHANGELOG](https://github.com/cucumber/cucumber-expressions/blob/main/CHANGELOG.md).
- **Exponente en `{float}`/`{double}`/`{bigdecimal}`** (20.1.0): aceptan `E+`/`E-` (`1.5E+3`), que antes no matcheaba. Si un step con `{float}` recibía notación científica y caía en `undefined`, ya no cae: revisa los `Then` que asumían el fallo. Ver [CHANGELOG](https://github.com/cucumber/cucumber-expressions/blob/main/CHANGELOG.md) y la [guía oficial de Cucumber Expressions](https://cucumber.io/docs/cucumber/cucumber-expressions/).
- **Runtime paralelo re-implementado**: workers usan `worker_threads` (no `child_process`). Comparten memoria con el hilo principal; si hay OOM, dar más memoria a Node (ver [PR #2710](https://github.com/cucumber/cucumber-js/pull/2710)).
- **`BeforeAll`/`AfterAll` siempre se ejecutan**: ya no falla al primer error de hook. Verificar que los hooks funcionen con estado incompleto de hooks previos.
- **`Cli` export removido** (v13.0.0): si se ejecuta Cucumber programáticamente, usar `runCucumber` de la JS API, no `Cli`. El runner actual (`scripts/run-bdd.mjs`) usa CLI, no se ve afectado.
- **Ambiguous colons en `format`**: paths con `:` (ej. `file://hostname/...`) ahora requieren comillas dobles `"<format>":"<path>"` en config/CLI. [Breaking v13.0.0](https://github.com/cucumber/cucumber-js/blob/main/UPGRADING.md#ambiguous-colons-in-formats).
- **`SummaryFormatter` / `ProgressFormatter` deprecatos** (v13.0.0): nueva arquitectura de formatters. Formateo en CLI sigue igual (los formatters por defecto son wrappers).
- **`option.where`** (v13.2.0): nueva forma de aplicar hooks condicionales a nivel global con `option.where: [...]`. Ver sec 5 de gherkin-reference.md, [PR #2880](https://github.com/cucumber/cucumber-js/pull/2880).
- **Node 20/25 removidos, Node 22/24/26 soportados**: `enum` en `specs/` no compila con type stripping (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`), ver Anti-Patrones.
- **Error.cause chain** (v13.0.0): los errores con `.cause` se muestran en output con stack frames (ver [PR #2813](https://github.com/cucumber/cucumber-js/pull/2813)). Útil para debugging de step definitions que envuelven errores.
- **`printAttachments` → `includeAttachments`** (v13.0.0 deprecated): si tienes `formatOptions` con `printAttachments`, cambia a `includeAttachments` (ver [PR #2708](https://github.com/cucumber/cucumber-js/pull/2708)).
- **`FORCE_COLOR` env var** (v13.0.0): basado en la deprecación de `printAttachments`, el color de output ahora se controla vía `FORCE_COLOR`, no vía format option (ver [PR #2769](https://github.com/cucumber/cucumber-js/pull/2769)).
- **`willBeRetried` deprecatos** (v13.3.0): el callback `willBeRetried` en hooks `After` fue deprecado; los hooks After no reciben este flag. Ver [PR #2968](https://github.com/cucumber/cucumber-js/pull/2968). En `specs/support/hooks.ts` (si existe un After que lo use), eliminar el parámetro.
- **Steps con data table + doc string simultáneos** (v13.3.0): Cucumber ahora permite que un step tenga tanto una data table como un doc string al mismo tiempo (#2967). Aplicación a CryptoDuels: los `Scenario Outline` + `Examples` (ya usados en `duel-matching.feature`, `prize-distribution.feature`, `queue-ops.feature`) pueden ahora enriquecerse con doc strings descriptivos sin perder las tablas de datos. Ver [PR #2967](https://github.com/cucumber/cucumber-js/pull/2967).
- **Comments dentro de descripciones** (Gherkin 42, en cucumber-js ≥12; el repo corre 13.3.0): `#` dentro de la descripción libre de `Feature`/`Rule`/`Example`/`Scenario Outline` ya es legal. Ver [CHANGELOG gherkin](https://github.com/cucumber/gherkin/blob/main/CHANGELOG.md) y la sec 1 de gherkin-reference.md.

```
specs/
├── cucumber.json                  # Config Cucumber (strict, tags, retry limit 0, requireModule tsx, timeout 30s)
├── tsconfig.json                  # TS para step definitions (NodeNext, noEmit; strict heredado de la raíz)
├── features/<dominio>/            # Gherkin .feature (inglés keywords, español RAE)
└── support/
    ├── bdd-world-model.ts         # BDDWorld: estado tipado por escenario (USAR ESTE)
    ├── bdd-setup.ts               # Re-export legacy (DEPRECATED) — el runner todavía lo exige
    ├── hooks.ts                   # Before @bdd/@c1..@c6/@auth-siwe/@redis/@fake-timers: reset + boot; After: cleanup 30s
    └── bdd-fixture-helpers.ts     # Factories de datos
scripts/run-bdd.mjs                # Runner (shard, tags, module, quiet/silent, timeout 60s)
.github/workflows/bdd.yml          # CI (schedule): gates de aserción + origen + @capa1, core + shards 1..4 + LCOV
apps/worker/tests/bdd-helpers.ts   # Bridge worker ↔ BDD (mocks, boot, players)
```

Los step definitions viven en `specs/step-definitions/<dominio>/` (shared, matchmaking, duels, duel-lifecycle, events, ws, auth, game-resolution, monitoring-reliability). Los `Then` de verificación usan estado del `BDDWorld`, NO IO async del worker (ver Anti-Patrones).

## Conceptos Clave

- **Gherkin keywords en inglés**: `Feature`, `Scenario`/`Example`, `Given`, `When`, `Then`, `And`/`But`, `Background`, `Scenario Outline`, `Examples`. Los **keywords son fijos** (no localizados); el **texto de dominio en español** (norma RAE, sin title case: "Cara o cruz", no "Cara o Cruz").
- **Keywords sin significado de emparejamiento**: Cucumber ignora `Given/When/Then/And` al buscar el step definition — solo importa el texto restante. No puedes registrar dos steps con el mismo texto aunque uno sea Given y otro Then (ambigüedad).
- **Cucumber Expressions vs Regex**: Cucumber soporta ambos pero NO se mezclan en el mismo expression. El proyecto usa mayormente **regex literal** (`/texto...$/`) con captura `"([^"]*)"`. Expressions: `{int}`, `{float}`, `{word}`, `{string}`, `{}` (anónimo), `{bigdecimal}`, `{biginteger}`; paréntesis = texto opcional/alternativa (`cucumber(s)`, `belly/stomach`); escapar `\(` y `\{`.
- **World model**: Cucumber crea un `World` nuevo por escenario (aislamiento). CryptoDuels usa `BDDWorld` (extiende `World` de `@cucumber/cucumber`) con `state: BDDWorldState` tipado. **Nunca uses arrow functions** en hooks/steps: pierden el `this` del World.
- **Step results**: `passed`, `undefined` (sin step definition), `pending` (`return 'pending'`), `failed` (throw/Error), `skipped`, `ambiguous` (2+ step definitions matchean). Con `strict: true`, undefined/pending/ambiguous hacen fallar el run.
- **Tags**: `@tag` sobre Feature/Rule/Scenario/Outline/Examples; **herencia** de Feature → escenarios. Filtro base real (`specs/cucumber.json` y el runner): `(@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @auth-siwe or @chess or @game-resolution) and not @skip` — la lista larga existe porque los escenarios de dominio llevan su propia etiqueta de prioridad; añadir un tag nuevo obliga a tocar los dos sitios.

## Patrones y Best Practices

### Escribir un feature (.feature)

1. **Un solo `Feature:` por archivo**, con descripción libre (rol/quiero/para) en español.
2. **Título de Feature y Scenario en español**; tags obligatorias: `@bdd` (hook de arranque) + `@critical`/`@important` según roadmap.
3. **3-5 steps por escenario**; `Given` = contexto, `When` = acción/evento, `Then` = outcome observable.
4. Para variantes de datos usa `Scenario Outline` + `Examples` con `<param>` (el proyecto ya lo hace con `"<wallet>"`, `"<tier>"`).

```gherkin
@bdd
Feature: Duelo matching

  Como jugador
  Quiero ser emparejado con otro jugador de mi tier
  Para poder iniciar un duelo

  @bdd
  Scenario Outline: Duelo matching por tier
    Given un jugador conectado con wallet "<wallet>"
    When el jugador busca un duelo en tier "<tier>"
    Then debería recibir un emparejamiento válido
    And el emparejamiento debe ser del mismo tier "<tier>"

    Examples:
      | wallet | tier   |
      | 0xABC  | TIER_1 |
```

### Escribir step definitions (.ts)

1. **Ubicación por dominio**: `specs/step-definitions/<dominio>/` (shared para pasos reutilizables entre dominios; matchmaking, duels, events, ws, auth para los específicos).
2. **Fichero por categoría**: `<verbo>-<tema>.ts` (`given-a-player-logged-in.ts`, `when-a-player-joins-queue.ts`, `then-the-player-is-matched.ts`, `duels-when.ts`, `auth-then.ts`).
3. **Regex literal**, texto exacto del feature (acentos y "del mismo" incluidos — ver Anti-Patrones). Captura con `"([^"]*)"` y tipa el parámetro como `string`.
4. **Función declarada** (no arrow) con `this: BDDWorld`; lee/escribe `this.state`; usa helpers tipados del World (`this.queue`, `this.getActiveWorker()`) para evitar casts.
5. **Imports relativos** desde `specs/step-definitions/<dominio>/`: soporte `../../support/bdd-world-model.js` y bridge `../../../apps/worker/tests/bdd-helpers.js` (**3 niveles** — ver Anti-Patrones). En TS con tsx usa siempre extensión `.js` en imports locales.
6. **Then síncronos**: las aserciones leen `this.state.*` (snapshots que el When ya dejó); no hagas llamadas async al worker en Then (regresión R2 del proyecto — ver Anti-Patrones).
7. Antes de cada escenario, `hooks.ts` (tag `@bdd`) resetea `Object.assign(this.state, {...})` y arranca `bootBDDWorker()`; el `After` hace cleanup con timeout 30s. No dupliques ese reset.

```ts
// specs/step-definitions/duels/duels-when.ts
import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

When(/se cancela el duelo$/, async function (this: BDDWorld) {
  const saga = this.state.saga;
  if (!saga?.started) throw new Error('No active duel — create first with "se crea el duelo"');
  saga.compensated = false;
  this.state.duelState = { status: 'CANCELLED', id: 'cancelled' };
  this.state.wsMessages.push({ type: 'duel:cancelled', payload: { duelId: 'cancelled' } });
});
```

### Bridge con el worker (`apps/worker/tests/bdd-helpers.ts`)

- `bootBDDWorker()` → `{ matchmaking, duelCreator, cleanup }` con RPC mockeado (sin IO real).
- `bootBDDRedisWorker()` → `{ matchmaking, redis, cleanup }` con `ioredis-mock` (transport mock, Lua scripts reales).
- `createBDDPlayer(wallet, tierName?, gameType?)` → `BDDPlayer` normalizando el address a 42 chars.
- `makePlayerFactory()` → emite addresses secuenciales; `seededMatch(queue, tierId, gameType)` añade 2 jugadores y devuelve ambos.
- `resolveTierId('TIER_1'|...)` → número; valida contra `TIER_NAMES` y lanza error descriptivo.
- Los mocks son **minimales** (PublicClient/WalletClient sin vitest) — si un método no está mockeado lanza `NotImplemented`. Extiende el mock antes de asumir que un flujo funciona.
- **No mockees la lógica**: `MatchmakingQueue` y `RedisMatchmakingQueue` son clases production completas. El mock es solo el transport (Redis, blockchain). Si un step definition no llama a una de estas clases, no está probando nada real.

### Ejecutar

```bash
pnpm test:bdd                      # run completo (config cucumber.json)
node scripts/run-bdd.mjs --module matchmaking   # solo un módulo
node scripts/run-bdd.mjs --tags "@critical"     # override tags
node scripts/run-bdd.mjs --shard 1/4            # shard (CI)
node scripts/run-bdd.mjs --quiet                # CI-friendly (stdio: pipe)
node scripts/run-bdd.mjs --silent               # WORKER_LOG_LEVEL=off (logs del worker a silencio)
pnpm test:bdd:lcov                              # LCOV (scripts/bdd-lcov.mjs, run aparte)
```

- Exit code ≠ 0 si falla cualquier escenario (`strict: true`).
- **`--parallel` no se reenvía a Cucumber**: el runner lo parsea pero lo deja fuera del argv a propósito — con `worker_threads` en Windows los workers heredan un CWD roto y `tsx` no resuelve. El paralelismo real son los shards. El chequeo de pass-rate de después del run lee `report.stats`, clave que el JSON de Cucumber no tiene (es un array de features): no se evalúa, no fíes de él.
- Timeout duro del subproceso: 60 s (`BDD_CUCUMBER_TIMEOUT_MS`). Al expirar, el runner decide por el reporte: cualquier `undefined`/`pending`/`ambiguous` → exit 1.
- Reportes en `reports/cucumber-report.{json,html}` y `reports/cucumber-results.xml` (JUnit). `reports/` **sí** está en `.gitignore` (línea 138).
- CI (`.github/workflows/bdd.yml`): solo `schedule` (cron `0 3 */4 * *`) y `workflow_dispatch` — **no** en push ni en PR. Pasos, en orden: `check-bdd-assertions.mjs`, `bdd-origin-report.mjs --fail-on-orphan`, core `run-bdd.mjs`, shards 1..4, `bdd-lcov.mjs`, `bdd-capa1-tags.mjs`, `bdd-origin-report.mjs --authorities`. `bdd-mutation.yml` (misma cadencia) corre `scripts/bdd-mutation-suite.mjs` contra `specs/bdd-mutation-suite.json`.

### Verificación previa al commit

- Corre local `pnpm test:bdd` (o `node scripts/run-bdd.mjs --module <tu-dominio>`) y confirma exit 0.
- `--dry-run` no existe en este runner; para detectar steps undefined, ejecuta normalmente y revisa `reports/cucumber-report.json` — los steps undefined aparecen como `undefined` en el resultado de cada step.
- Los gates de BDD (`check-bdd-assertions`, `bdd-origin-report`, `bdd-capa1-tags`) hacen `require('@typescript/typescript6')` porque TypeScript 7 no trae API de compilador. Si ese paquete no está instalado el gate muere con `MODULE_NOT_FOUND` — eso no es un PASS.
- `reports/` está ignorado por git: no hay nada que limpiar antes del commit, pero tampoco commitees el HTML/JSON generado.
- Recuerda que el hook GGA pre-commit revisa el archivo completo: no toques líneas ajenas o el commit puede quedar bloqueado con findings pre-existentes.

## Visión Obligatoria del BDD en CryptoDuels

> **Un escenario BDD que pasa en CI debe garantizar que la funcionalidad se cumple en el proyecto real.**
>
> Si definimos "cuando un jugador tiene más puntos que otro, gana" y el BDD pasa, entonces entrar a la aplicación real y llegar a esa situación **debe** hacer que el jugador con más puntos gane. No es negociable.

### Principios fundamentales

1. **No falsos positivos**: un `Then` vacío o que solo lee `this.state` sin llamar a código production es ruido. Si el escenario pasa pero la funcionalidad no funciona en el proyecto real, el BDD no sirve.

2. **Then validan realmente**: cada `Then` debe inspeccionar el resultado observable de una operación real. El `When` ejecuta el código production (`addPlayer`, `tryMatch`, `createDuel`, etc.) y el `Then` verifica el efecto contra el estado resultante. Si el `Then` no puede fallar, no es un buen `Then`.

3. **PASS en CI == feature funciona**: la batería de escenarios BDD es la única fuente de verdad sobre si una funcionalidad opera correctamente. Si el CI da verde, cualquier jugador que llegue a ese flujo en la app real debe experimentar el comportamiento descrito. Si encontramos un caso donde el CI da verde pero la app real no se comporta así, es un bug en el BDD (falso positivo) y se trata con la misma prioridad que un bug de producción.

4. **Cobertura exhaustiva**: los escenarios BDD deben cubrir todos los casos de uso reales del proyecto. No vale cubrir solo el happy path. El living BDD en `specs/features/` (auth, matchmaking, duels, eventos, WS) ya incluye 352 escenarios en 43 features (contado 2026-11-17) — cada dominio debe tener escenarios que cubran:
   - Happy path (lo normal)
   - Edge cases (límites, valores extremos)
   - Error paths (lo que debe fallar y cómo)
   - Condiciones de carrera cuando aplique (ej: dos jugadores en misma cola, duelo simultáneo)

5. **Código real, no mocks de lógica**: el único mock aceptable es el transport (Redis simulado con ioredis-mock, blockchain simulado con mockWalletClient). La lógica de negocio (`MatchmakingQueue`, `RedisMatchmakingQueue`, `DuelCreator`, timeouts, etc.) se ejecuta real — ese es el punto del BDD.

| Qué se prueba | Quién lo ejecuta | ¿Aceptable? |
|---|---|---|
| `MatchmakingQueue.addPlayer()` | Step definition lo llama directo | ✅ Código real |
| `RedisMatchmakingQueue.tryMatch()` + Lua scripts | ioredis-mock ejecuta Lua real | ✅ Transport mock, lógica real |
| `getQueueTimeout(lookup)` | Step definition lo llama directo | ✅ Código real |
| `expireStaleQueueEntries()` + ZADD directo | Step definition arma Redis state y llama la función | ✅ Código real |
| `DuelCreator.createDuel()` | mockWalletClient (no envía tx) | ⚠️ Mock de IO, no de lógica — cubierto por unit tests |
| Step Then no-op (vacío) | Nada | ❌ Falso positivo — eliminar o implementar |
| Step que solo asigna `this.state.x = valor` sin llamar production | Solo prueba que el step funciona | ❌ Falso positivo — el When debe llamar código real |

6. **Un escenario que no se puede validar contra código real no es BDD**: si necesita fakeTimers, concurrencia real no reproducible, o blockchain real, no lo pongas como escenario BDD. Usa unit tests Vitest. Un `@skip` permanente es deuda técnica disfrazada — si no se puede resolver en 1 semana, elimina el escenario.

### Qué significa que un escenario "pase"

| Escenario | Código real llamado | PASS significa | ¿Válido? |
|---|---|---|---|
| "Cuando X se une a la cola, debería estar en la cola" | `addPlayer()` real | X está en la cola ✅ | ✅ |
| "Cuando hay 2 jugadores en la cola, deberían emparejarse" | `tryMatch()` real con Lua | Se crea un duelo válido ✅ | ✅ |
| "Cuando un jugador gana, debería recibir el premio" | Solo asigna `this.state.winner` | Nada real se prueba ❌ | ❌ |
| "Cuando el timeout expira, el jugador sale de la cola" | fakeTimers + `expireStale()` directa | Timeout real funciona ⚠️ | ⚠️ Unit test Vitest mejor |
| "Cuando el servidor se cae, los duelos activos se recuperan" | Solo mock de IO | Depende del transport ❌ | ⚠️ Integration test |

## Falsabilidad — un `Then` que no puede fallar no es verificación

**Criterio de aceptación: mutar la expectativa del feature y exigir que el suite falle.** Si sigue verde con un valor absurdo, el paso describe, no comprueba. Medido aquí: 11 escenarios pasaban con `"Saldo: 999999999.50 USD999999C"` y contadores idénticos.

### El paso lee la realidad, no la inyecta

| Anti-forma | Por qué no verifica |
|---|---|
| `Then(/.../, () => { /** comentario */ })` | Cuerpo vacío: nunca puede fallar |
| `function () { this.recordChainEvent('p2_wins', {p2_wins: true}) }` | **Auto-referencial**: escribe el hecho que luego parece confirmar |
| `function () { this.state.duel.status = 'RESOLVED' }` | Un `Then` solo afirma; si muta estado, el escenario es tautológico |
| `if (winner !== 1 && winner !== 2) throw ...` | Verifica la **forma**, no la corrección: cualquier ganador equivocado pasa |

### Dónde sí hay verdad en el harness

Estado que **escribió la producción**, nunca lo que el propio paso guardó: `worker.duelState` / `TestableDuelState` · `worker.vault.getBalance(addr)` · `sessionManager` · mensajes WS observados (`findMessage(ctx, type)`) · las funciones puras exportadas que replican el contrato (`resolveDice`, `resolveGame`).

### Los literales del feature se derivan de la autoridad

8 de 13 filas de `vrf-integration.feature` afirmaban aritmética que contradecía `GameResolver.sol` (bits 0-7 = `seed % N`, 8-15 = `(seed >> 8) % N`, bit 16 = tiebreaker) y nadie lo veía, porque ningún paso calculaba. Regenerar los valores desde el contrato o la función pura y dejar que el `Then` los contraste; nunca escribirlos a mano.

### Tres vías de falso verde en el runner

| Vía | Efecto |
|---|---|
| `--no-strict` | Un paso indefinido no falla |
| `retry` en la config de Cucumber | Un escenario inestable se lava reintentando |
| El chequeo del reporte cuenta solo `passed`/`failed` | `undefined`/`pending`/`ambiguous` salen con exit 0 |

### El ratchet

`scripts/check-bdd-assertions.mjs` falla si un `Then` nace sin aserción y no está en `specs/.bdd-assertion-baseline.json`. El baseline **solo decrece**; a fecha 2026-11-17 está vacío (`thenSteps: []`, `noop: []`), o sea deuda pagada: cualquier `Then` mudo o `Given/When` vacío nuevo rompe CI en el acto. Al añadir un helper de aserción propio, registrarlo en `ASSERTING_SIGNALS` o `HELPER_CALL_SIGNALS` — el gate lee el cuerpo del paso, no sigue la llamada, y el helper puede estar en otro archivo.

### Trampas de instrumentación (pagadas con dos roturas)

- **Aridad de Cucumber**: el handler recibe los grupos capturados y, si la firma declara más parámetros de los que el regex captura, el sobrante es el **callback** (`(error, result) => {`). Un parámetro que llega como función es eso, no un dato raro.
- **Nunca insertar código fuera del cuerpo**: como primera sentencia dentro de la función, jamás antes del `}`, ni partiendo una firma multilínea. Y usar los **parámetros capturados**, no locales declaradas después.
- **Un archivo de pasos sin estado no es un test**: si los `Given` también son no-ops, ningún `Then` puede afirmar; la unidad de borrado es el archivo, no el paso.

### La acción que no hace nada (dimensión nueva)

Un `Then` vacío engaña sobre lo que se comprueba; un `Given`/`When` vacío es peor: el escenario no ejercita nada y **todos** los `Then` posteriores pasan por inanición. Medido aquí: 6 pasos con cuerpo vacío sostenían escenarios enteros. Se borraron y el suite siguió verde **sin cambiar un solo contador** — esa es la prueba de que nunca se ejecutó nada. El gate los mide como dimensión `noop`.

### El gate mide exacto o miente

Un escáner por líneas y llaves contaba como vacío cualquier cuerpo que no sabía parsear: reportaba 190 cuando el número real era 102. La medición se hace con la API del compilador (`createSourceFile` + el `CallExpression` cuyo callee es `Given|When|Then|And|But`), que da el span exacto. Las claves son `file::pattern`, nunca `file:line`: un formateador que corre líneas no debe parecer deuda nueva (pagado con un gate en rojo).

### La indirección de helpers (pagado borrando un paso que sí verificaba)

Un `Then` cuyo cuerpo de una línea llama a un helper local **no es vacío**: la comparación vive un nivel abajo. El gate lee el cuerpo del paso, así que hay que declarar el nombre del helper en `HELPER_CALL_SIGNALS` — y el helper **puede estar en otro archivo**. Caso real: `GameResolver.resolve(COIN_FLIP, 1) retorna winner = 1` delegaba en `validateWinnerResult`, declarado fuera, que contrasta contra el resolver; una auditoría por archivo lo llamó teatro y lo borró. Antes de borrar, seguir la cadena de llamadas **cruzando archivos**.

### Borrar pasos: spans exactos y el suite como oráculo

| Regla | Motivo |
|---|---|
| Cortar por `node.getFullStart()..node.end` (+ `;` y salto) | Las heurísticas de llaves produjeron `Unexpected end of file` cuatro veces |
| Recortar el solapamiento entre borrados contiguos | El salto que consume uno es la trivia inicial del siguiente |
| Autochequear la sintaxis del archivo tocado antes del suite | Detectar el corte malo en el commit, no en CI |
| Índice de lectura sobre **todo** `specs/`, no solo `step-definitions/` | Una bandera consumida por un helper externo pareció no leída y el suite la reclamó (`Expected count 2 but got 0`), dos veces |
| Un archivo a la vez, y el suite entre lotes | Es el único juez de qué paso sostiene carga estructural |

### Implementar o borrar

**Implementar** cuando existe una autoridad: el contrato (`GameResolver.sol`, `CryptoDuelsVault.sol`), una función pura exportada, `vault.getBalance`, `sessionManager`, un mensaje WS **emitido por producción**. **Borrar** cuando el claim es de render/UI (imposible headless), cuando la definición no la referencia ningún feature (así sobrevivió años un `Then` de notificación WS que nunca corrió), o cuando repite el título del escenario. Nunca inventar el valor esperado: es el defecto que este gate existe para eliminar.

### El verde no es la pregunta: ¿de dónde viene el valor comparado?

Que un `Then` compare algo **no** significa que compare algo que produjo el sistema. `scripts/check-bdd-assertions.mjs` imprime en cada run el reparto (lee producción / lee solo campos del world / no lee el world), porque el `When` suele llenar el world con valores que sí vienen de producción y eso no se decide leyendo un solo paso: es un **olor**, no un veredicto.

El veredicto es transitivo y sí bloquea: `scripts/bdd-origin-report.mjs` recorre qué paso escribe cada campo que el `Then` lee y marca **huérfano** cuando ningún escritor toca producción (`testCapa1`, `worker.`, `vault.`, `sessionManager`, `getDuel(`, `findMessage(`, `redis`…). En CI corre con `--fail-on-orphan`: un `Then` cuyo valor comparado no tiene escritor de producción es cero tolerado. La lista de fuentes vive en `PRODUCTION` dentro de ese script: si añades una autoridad nueva, añádela ahí o el oráculo la verá como huérfana.

### El estándar ejecutable: un mutante de producción debe matar el escenario

```bash
node scripts/bdd-mutation-probe.mjs --source apps/worker/src/auth/nonce.ts \
  --find 'this.redis.getdel(' --replace 'this.redis.get(' --label 'NonceManager.consume'
```

Rompe una regla del **código de producción** que el escenario dice probar y exige que el suite caiga; restaura el archivo byte a byte. `MUTANTE ELIMINADO` = el escenario está conectado; `MUTANTE SOBREVIVIO` = su verde no proviene de ese código, sea cual sea su color. Es la única respuesta honesta a «¿se cumple el escenario?»: **un escenario no está verificado hasta que un mutante lo mata.** El manifiesto es `specs/bdd-mutation-suite.json` (13 entradas, 2026-11-17; `kind: production` prueba conexión al sistema, `kind: authority` prueba que un `Then` de lógica pura compara contra una regla y no contra una constante) y lo ejecuta `node scripts/bdd-mutation-suite.mjs` (`pnpm test:bdd:mutations`; `pnpm test:bdd:mutation` es la sonda de una sola mutación).

### Doble ≠ contrato

Los escenarios de fondos afirman contra `TestableVault`, un doble que vive en `apps/worker/src/testable-vault.ts`, **no** contra `CryptoDuelsVault.sol`. Un verde ahí dice «el doble se comporta», no «el contrato paga». La verificación on-chain es de Foundry/Hardhat (`forge test`, invariantes); no confundir cobertura de BDD con cobertura del contrato.

### `@capa1` declara la producción, y hay gate

`testCapa1` (estado de producción) lo asigna `specs/support/hooks.ts`. Los pasos que lo necesitan llaman `requireCapa1`, que lanza si no está; el tag `@capa1` es la declaración de que el escenario ejecuta producción (37 tags en `specs/features/02-duel-lifecycle-*.feature`, 2026-11-17).

`scripts/bdd-capa1-tags.mjs` (gate de CI) cruza el JSON del reporte —`match.location` dice qué definición corrió— con los step definitions que llaman `requireCapa1`, y falla si un escenario ejecutó producción sin declararlo; `--apply` inserta los tags que falten. Requiere un `reports/cucumber-report.json` de la misma sesión: sin reporte fresco, el gate no tiene fuente.

Regla al escribir: si tu `When` llama a una clase de producción, el escenario declara `@capa1`; si un `Then` puede pasar sin tocar producción, se declara o se falla.

## Anti-Patrones

| Anti-patrón | Por qué | Correcto |
|---|---|---|
| Import bridge con `../../` | Desde `specs/step-definitions/shared/` resuelve a `specs/apps/...` inexistente; el runner tsx aborta en el primer archivo del glob (bug real CI #891) | `../../../apps/worker/tests/bdd-helpers.js` |
| ✅ Escenario BDD con step definition que llama código production real | El escenario pasa y significa que el feature funciona en el proyecto, no solo en el mock | `When` llama a `matchmaking.addPlayer()`, `Then` verifica el estado del `BDDWorld` |
| Drift de frase entre feature y step | Feature dice "el emparejamiento debe ser del mismo tier" y step registra "de tier" → escenario undefined (bug real #891) | Texto idéntico, con acentos y "del mismo" |
| `{int}`/`{string}` dentro de `(...)` opcional | Cucumber 13.x lanza `CucumberExpressionError` (descubierto en auth-wallet) | Regex separado o un solo patrón con captura |
| Regex ambiguo `===?` junto a `==` | Cucumber reporta duplicate patterns / match ambiguo (descubierto en duel-lifecycle) | Anclar `$` y capturar variantes explícitas |
| `enum` en specs/ | El type stripping de Node ≥22 rechaza TS enum | `as const` + union type |
| `return 'pending'` | Cucumber lo auto-genera; con `strict: true` rompe el run | Implementar el step o eliminar |
| Arrow functions en hooks/steps | Pierden `this` del World → Cannot read state | `function (this: BDDWorld) {}` |
| IO async en Then | Steps Then deben verificar estado observable; IO async los hace flaky y mezcla responsabilidades (corregido en R2 review) | El When ejecuta la acción y guarda snapshot; el Then asevera `this.state` |
| Estado global/static compartido | Fuga entre escenarios → brittle y no aislados | Todo en `this.state` reseteado por el Before hook |
| Paso con texto duplicado | Ambigüedad aunque sea Given vs Then (keywords ignoradas en match) | Frases distintas y no ambiguas |
| `--binary`/`--format` raros o `path` absoluto en cucumber.json | El runner usa paths relativos a la raíz; paths absolutos rompen shards | Mantén cucumber.json como está; usa flags del runner |
| Then no-op con `@skip` permanente | Step vacío que no verifica nada — el scenario passa pero no valida código real. Si `@skip` lleva >1 semana sin resolverse, o es imposible resolverlo en BDD (fakeTimers, concurrencia real), eliminar el scenario y cubrir con unit test Vitest | Implementar el Then O eliminar el scenario; never keep como "recordatorio" |
| Step definition que solo lee `this.state` sin llamar production code | El When setea `this.state.x = valor` y el Then verifica `this.state.x === esperado` — no hay llamada a código real, solo se prueba que el step definition funciona | El When debe llamar al código production (addPlayer, tryMatch, getQueueTimeout, etc.) y el Then verificar el resultado |

## Árbol de Decisión

- ¿Nuevo escenario de un dominio ya cubierto? → Añadir al `.feature` existente del dominio (usar `Scenario Outline` si cambia datos) → verificar que el step ya exista en `step-definitions/<dominio>/`; si no, crearlo.
- ¿Nuevo dominio/feature? → Crear `specs/features/<dominio>/<tema>.feature` + steps en `specs/step-definitions/<dominio>/`; añadir alias en `MODULE_PATHS` de `scripts/run-bdd.mjs` solo si quieres filtrado `--module`.
- ¿Paso reutilizable entre dominios (login, balance, cola, duelo, WS, eventos)? → `specs/step-definitions/shared/`.
- ¿Necesitas estado compartido entre Given/When/Then? → Añadir campo tipado a `BDDWorldState` en `bdd-world-model.ts` y reset en `hooks.ts`.
- ¿Nuevo mock del worker? → Extender `apps/worker/tests/bdd-helpers.ts` (mockPublicClient/mockWalletClient/bootBDDWorker).
- ¿Feature file nuevo y CI no lo detecta? → Verificar que toque `specs/**` (paths del workflow ya lo cubren) y que la tag `@bdd` esté en Feature o Scenario.
- ¿Dudas de sintaxis Gherkin/Expressions? → Ver `references/gherkin-reference.md`.

## Mapa de Contenido

| Archivo | Descripción | Cuando leer |
|---|---|---|
| `references/gherkin-reference.md` | Referencia Gherkin + Cucumber (keywords, step arguments, tags, hooks, Expressions, parallel) | Antes de escribir features/step definitions complejos |
| `references/rules.yaml` | Contrato verificable para `verify-skills` | Ejecutar `verify-skills` |
Living BDD (`specs/features/` + `specs/step-definitions/`)

| `specs/features/<dominio>/<tema>.feature` | Escenario Gherkin por dominio (auth, matchmaking, duels, events, ws) | Al escribir step definitions |
| `specs/step-definitions/<dominio>/` | Step definitions correspondientes | Al implementar la lógica de verificación |
