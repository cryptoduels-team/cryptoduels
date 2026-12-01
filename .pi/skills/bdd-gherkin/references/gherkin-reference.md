# Referencia Gherkin + Cucumber (deep)

Fuente: documentación oficial Cucumber (cucumber.io/docs), verificada 2026-11-17.

## 1. Keywords Gherkin

| Keyword | Uso | Nota |
|---|---|---|
| `Feature` | Alta descripción + agrupa scenarios | Debe ser el primer keyword; solo uno por archivo |
| `Rule` (Gherkin 6+) | Agrupa scenarios de una regla de negocio | Opcional; puede tener Background propio |
| `Example` / `Scenario` | Ejemplo concreto que ilustra una regla | Sinónimos |
| `Given` | Contexto inicial (escena, pasado) | Evitar hablar de interacción de usuario |
| `When` | Evento/acción | Ocultar detalles de implementación |
| `Then` | Outcome esperado, observable | Usar assertion; no mirar base de datos |
| `And` / `But` | Continuaciones de Given/Then/When | Mejor legibilidad |
| `*` | Cualquier keyword (listas) | Para steps tipo bullet |
| `Background` | Givens comunes a todos los scenarios | Máx. 1 por Feature/Rule; mantener corto (≤4 líneas) |
| `Scenario Outline` / `Scenario Template` | Template con `<param>` | Se ejecuta 1 vez por fila de Examples |
| `Examples` / `Scenarios` | Tablas de datos para Outline | Obligatorio si hay Outline |

- **Colon**: algunos keywords llevan `:` (`Feature:`, `Scenario:`) y otros no (`Given`, `And`). Añadir dos puntos donde no toca hace que se ignore el test.
- **Indentación**: 2 espacios recomendados (tabs también válidos).
- **Comentarios**: `#` al inicio de línea. Desde Gherkin 42 (incluido en cucumber-js ≥12.0.0; el repo corre 13.3.0) también se aceptan dentro de la descripción libre de `Feature`, `Rule`, `Example` y `Scenario Outline`. No hay block comments. Ver [CHANGELOG gherkin](https://github.com/cucumber/gherkin/blob/main/CHANGELOG.md).
- **Descripciones libres**: bajo `Feature`, `Example`, `Scenario Outline`, `Rule` (Markdown permitido, aparece en reportes).
- **Localización**: keywords traducidos a 70+ idiomas vía header `# language: xx` (default `en`). El proyecto usa keywords en inglés + dominio en español.

## 2. Steps

- Se ejecutan en secuencia; un resultado `undefined`/`pending`/`failed` hace que el resto se marque `skipped`.
- **Matching**: Cucumber busca el step definition cuyo regexp matchea el texto; los capture groups se pasan como argumentos. El `Given/When/Then` del registro se ignora — solo importa el texto.
- **Resultados**: passed / undefined / pending (`return 'pending'`) / failed (throw) / skipped / ambiguous (2+ matches).
- **3-5 steps por escenario** recomendado (más pierde poder expresivo).

## 3. Step Arguments

### Doc Strings

```gherkin
Given a blog post named "Random" with Markdown body
  """
  Some Title, Eh?
  Here is the first paragraph.
  """
```

- Delimitador `"""` o triple backtick; indentation interior dedented al abrir.
- Tipo opcional tras el abridor: `"""markdown`.
- Se pasa como ÚLTIMO argumento del step definition automáticamente.

### Data Tables

```gherkin
Given the following users exist:
  | name   | email              |
  | Aslak  | aslak@example.com  |
  | Julien | julien@example.com |
```

- Se pasa como ÚLTIMO argumento (`DataTable`). Escapar `\|`, `\\`, `\n`.
- JS soporta `DataTable` directo; Cucumber puede convertir a `List<List<String>>`, `List<Map<String,String>>`, etc.

## 4. Tags

- Se colocan sobre: `Feature`, `Rule`, `Scenario`, `Scenario Outline`, `Examples`. NO sobre Background ni steps.
- **Herencia**: Feature → Rule/Scenario/Outline/Examples. Outline → Examples.
- **Expresiones**: `@fast`, `@wip and not @slow`, `@smoke and @fast`, `@gui or @database`, paréntesis para precedencia.
- **Filtro CLI**: `--tags "@smoke and not @slow"`. En el proyecto: config base en `specs/cucumber.json` y en el runner — `(@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @auth-siwe or @chess or @game-resolution) and not @skip`; override con `node scripts/run-bdd.mjs --tags "..."` (el flag se añade después del filtro base, así que lo sustituye).

## 5. Hooks

| Hook | Cuándo | Uso típico |
|---|---|---|
| `Before` | Antes de cada escenario | Reset de estado, boot, setup DB |
| `After` | Después de cada escenario (aunque falle) | Cleanup, screenshots |
| `BeforeAll` | Una vez, antes de todo | Setup global |
| `AfterAll` | Una vez, después de todo | Teardown global |
| `BeforeStep` | Antes de cada step | Telemetría |
| `AfterStep` | Después de cada step | Captura de estado |

- **Condicionales**: `Before({ tags: '@browser and not @headless' }, fn)`.
- **`option.where`** (Cucumber 13.2+): forma extendida de aplicar hooks condicionales a nivel global con `option.where: [{ matcher }]`. Útil para hooks que se aplican solo en ciertas condiciones complejas. Ver [PR #2880](https://github.com/cucumber/cucumber-js/pull/2880).
- **JS**: `Before(async function () {...})` — NUNCA arrow function (pierde `this` del World).
- Orden de `Before` = orden de declaración.
- Preferir `Background` explícito sobre `Before` cuando el setup debe ser legible; usar `Before` solo para lógica de bajo nivel (boot, limpieza).
- **`BeforeAll`/`AfterAll` siempre se ejecutan** (v13.0.0 breaking): ya no se detiene al primer error de hook. Asegurar que los hooks manejen estado incompleto de hooks previos. [Breaking #2710](https://github.com/cucumber/cucumber-js/pull/2710).

## 6. Cucumber Expressions

### Parámetros built-in

| Tipo | Matchea | Conversión |
|---|---|---|
| `{int}` | `71`, `-19` | 32-bit signed |
| `{float}` | `3.6`, `.8`, `-9.2` | 32-bit float |
| `{word}` | `banana` (sin espacios) | string |
| `{string}` | `"banana split"`, `'x'` | string (sin quotes) |
| `{}` | cualquiera (`/.*/`) | string |
| `{bigdecimal}` | float | BigDecimal |
| `{double}` | float | 64-bit |
| `{biginteger}` | int | BigInteger |
| `{byte}`/`{short}`/`{long}` | int | 8/16/64-bit |

- **Exponente** (`cucumber-expressions` 20.1.0): `{float}`, `{double}` y `{bigdecimal}` aceptan `E+`/`E-` (`1.5E+3`, `2E-4`). Antes no matcheaban y el step salía `undefined`. Ver [CHANGELOG](https://github.com/cucumber/cucumber-expressions/blob/main/CHANGELOG.md) y la [guía oficial](https://cucumber.io/docs/cucumber/cucumber-expressions/).
- **20.0.0 es ESM puro** (breaking): nada de `require('@cucumber/cucumber-expressions')`; `import` o `.mjs`. Aquí lo absorben `tsx` + `module: NodeNext` en `specs/tsconfig.json`. Ver [CHANGELOG](https://github.com/cucumber/cucumber-expressions/blob/main/CHANGELOG.md).

### Sintaxis especial

- **Texto opcional**: `I have {int} cucumber(s)` — paréntesis = opcional, NO capture group (a diferencia de regex).
- **Alternativa**: `belly/stomach` — sin espacios entre alternativas.
- **Escaping**: `\(`, `\{`, `\/` para literales.

### Custom parameter types

```ts
import { defineParameterType } from '@cucumber/cucumber';
defineParameterType({
  name: 'color',
  regexp: /red|blue|yellow/,
  transformer: (s: string) => new Color(s),
});
```

Args: `name`, `regexp` (puede tener capture groups), `type`, `transformer` (async permitido), `useForSnippets`, `preferForRegexpMatch`.

## 7. State / World (JS)

- **Entre escenarios**: NO compartir estado (globals/statics prohíbidos; limpiar en `Before`). Escenarios deben poder correr en aislamiento.
- **Entre steps**: Cucumber-JS usa `World` — nueva instancia por escenario. `this` en steps = World.
- **CryptoDuels**: `BDDWorld` extiende `World`; `state: BDDWorldState` tipado con players, balance, match, tier, saga, wsMessages, onChainEvents, duelState, inQueue/inDuel, queueEmpty, eventLog, worker. Getters tipados: `queue`, `duelCreatorInstance`, `getActiveWorker()` (lanza error si no hay worker booteado).
- `setWorldConstructor(BDDWorld)` en `hooks.ts`.

## 8. Configuración (cucumber-js)

- CLI: `cucumber-js --require-module tsx --require specs/support/... --require specs/step-definitions/**/*.ts ...`
- Config JSON: `$schema`, `strict`, `format` (`progress`, `json:path`, `html:path`, `junit:path`), `tags`, `parallel`, `timeout` (ms), `order` (`defined`), `retry: {limit, filter}`, `requireModule`, `require`.
- **`Cli` removido** (v13.0.0): la clase `Cli` ya no se exporta. Para ejecutar Cucumber programáticamente, usar `runCucumber` de la JavaScript API (`npm i`) en vez de instanciar `Cli`. El runner del proyecto (`scripts/run-bdd.mjs`) usa CLI, no se ve afectado. [Breaking #2820](https://github.com/cucumber/cucumber-js/pull/2820).
- **Ambiguous colons en formats** (v13.0.0): paths con `:` en `format` (ej. `html:file://hostname/report.html`) ahora deben ir entre comillas dobles clave-value para evitar ambigüedad: `"html":"file://hostname/report.html"`. Verificad cucumber.json — si tiene `file://` o `://` en paths de formatter, añadir comillas. [UPGRADING](https://github.com/cucumber/cucumber-js/blob/main/UPGRADING.md#ambiguous-colons-in-formats).
- **`SummaryFormatter` / `ProgressFormatter` deprecatos** (v13.0.0): nueva arquitectura de formatters subyacente. Los formatters por defecto (progress, junit, html) siguen funcionando como wrappers; no cambiad config a menos que tengais formatters custom que las extiendan directamente.
- **Invalid installation**: Cucumber es stateful — si se importan 2 instancias (dependencia duplicada o instalación global) falla con "You're calling functions on an instance of Cucumber that isn't running". Diagnosticar con `npm why @cucumber/cucumber`.
- **Parallel**: `--parallel N`; workers usan `worker_threads` (no `child_process`), comparten memoria con el hilo principal. Si hay OOM, dar más memoria a Node. [PR #2710](https://github.com/cucumber/cucumber-js/pull/2710). En CryptoDuels está **desactivado**: `scripts/run-bdd.mjs` parsea `--parallel` pero no lo reenvía (CWD roto de `worker_threads` en Windows con `tsx`); el paralelismo son los shards `--shard i/4`, y el chequeo de pass-rate del runner lee `report.stats`, que el JSON de Cucumber no tiene, así que no se evalúa.

## 9. Troubleshooting

| Síntoma | Causa probable | Fix |
|---|---|---|
| Steps undefined en amarillo | Texto del feature ≠ regexp del step (drift, acentos, "del mismo") | Copiar texto exacto del feature al step |
| `CucumberExpressionError` | `{int}`/`{string}` dentro de `(...)` opcional (Cucumber 13.x) | Regex separado o patrón sin opcional con parámetro |
| Ambiguous step definitions | 2+ regexp matchean el mismo texto | Anclar con `$`, frases distintas |
| "isn't running" en bootstrap | Instalación inválida (doble instancia) | `npm why @cucumber/cucumber`, dedupe/peer dep |
| Cannot find module al requerir steps | Import bridge con niveles incorrectos (`../../` en vez de `../../../`) | Revisar ruta relativa desde el archivo del step |
| TS enum rejected | Node 22 strip-only no soporta enum | `as const` + union |
| `this.state` undefined | Arrow function en step/hook | `function (this: BDDWorld)` |
| `Cli is not a constructor` / "Cli export not found" | `Cli` removido en Cucumber 13.0.0 | Usar `runCucumber` de la JS API |
| Formatter falla con paths que tienen `:` | Ambiguous colons (v13.0.0) | Usar comillas dobles `"<key>":"<value>"` en config |
| Workers mueren inesperadamente en parallel | Worker exit handling (v13.1.0 fix) | Actualizar a ≥ 13.1.0; ver [PR #2878](https://github.com/cucumber/cucumber-js/pull/2878) |
| OOM en parallel | Workers comparten memoria (worker_threads, no child_process) | Dar más memoria a Node, reducir `parallel` |
