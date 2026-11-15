# Convenciones de Desarrollo

> **Status: normative** · **Clase N** · Versión **2.1** · 2026-10-27 · Owner: director técnico
>
> **Regla que gobierna este documento:** una convención vive en el sitio donde se puede **hacer
> cumplir**. Si un linter, el compilador o un test pueden comprobarla, se comprueba ahí y **no se
> escribe aquí**. Este documento solo contiene lo que necesita juicio humano.
>
> **Por qué.** Una regla escrita en prosa depende de que alguien la recuerde. Una regla ejecutable
> falla el build cuando se incumple. La diferencia no es de estilo: es de que una se cumple y la otra
> se espera. Prettier lo dice en su propia documentación: *«Prettier is the only "style guide" that is
> fully automatic»*, y ese es el motivo por el que la herramienta sustituyó al documento.
>
> **Cómo se mantiene sin podrirse.** Cada regla de este documento declara por qué **no** es
> ejecutable. Si deja de ser cierto, la regla baja a `biome.json` y desaparece de aquí. El documento
> solo puede encogerse, nunca engordar con reglas que un test podría comprobar.

---

## Las tres capas

| Capa | Qué contiene | Dónde vive | Quién la hace cumplir |
|---|---|---|---|
| **1. Ejecutable** | Formato, imports, tipos, nombres de imports prohibidos, barrels, `console` residual | `biome.json`, `tsconfig.json`, `.commitlintrc.json`, tests | El build. Falla y bloquea |
| **2. Documento** | Lo que necesita juicio: lenguaje, nombres de dominio, diseño visual no medible, proceso | **este archivo** | Revisión humana y del agente |
| **3. Decisión** | Elecciones con alternativas descartadas | `docs/adr/` | Inmutable: no se edita el pasado |

**Antes de añadir una regla aquí, la pregunta obligatoria:** ¿puede un linter o un test comprobarla?
Si la respuesta es sí, se implementa en la capa 1 y no se escribe en este documento.

---

## Capa 1 — Lo que ya está automatizado

Esta sección es un **índice**, no la regla. La regla vive en el config; aquí solo se explica dónde
mirarla. Si hay discrepancia entre esta tabla y `biome.json`, gana `biome.json`.

### `biome.json` — reglas en nivel `error` (bloquean)

| Regla | Qué impide | Por qué existe |
|---|---|---|
| `style/noEnum` | La palabra clave `enum` | Genera código en runtime y no se puede eliminar con tree-shaking. Se usa `as const` + unión de tipos |
| `style/useImportType` | Importar un tipo sin `import type` | Un tipo no debe sobrevivir al build; sin `import type` el bundler puede arrastrarlo. **No aplica a `subgraph/**/*.ts`** (AssemblyScript), ver la nota siguiente |
| `style/useConst` | `let` que nunca se reasigna | Intención explícita: si no cambia, no debe poder cambiar |
| `style/noParameterAssign` | Reasignar un parámetro | Dificulta seguir el flujo y esconde un valor nuevo en el nombre de uno viejo |
| `suspicious/noConsole` | `console.log` (se permiten `error`, `warn`, `info`) | El worker usa logging estructurado JSON. Un `console.log` suelto no llega a los dashboards. En `**/scripts/**` está desactivado a propósito: un script CLI imprime a stdout, es su trabajo |
| `style/noRestrictedImports` | `sonner`, `lucide-react`, `@fortawesome/*` | Sileo y Phosphor son las librerías elegidas. El mensaje del lint dice cuál usar |
| `performance/noBarrelFile` (solo `**/index.ts`) | Archivos `index.ts` que solo re-exportan | Los barrels matan el tree-shaking: importar una función arrastra el módulo entero. Se importa del archivo fuente |

**Nota sobre `noBarrelFile`.** Aplica solo a `**/index.ts` porque la regla, sin acotar, marca
cualquier archivo que re-exporte algo, incluidos módulos con lógica real. Se midió: sin acotar daba
20 falsos positivos sobre 2 barrels auténticos.

### Dos reglas apagadas al subir a Biome 2.6

`complexity/useMathMinMax`: su autofix cambia `a > b ? a : b` por `Math.max(a, b)`, y `Math.max`
lanza `TypeError` con `BigInt`. Aquí el dinero es `BigInt`. Vuelve cuando distinga los tipos.

`correctness/noComponentHookFactories`: deduce «componente» de la mayúscula inicial. Apagada en
tests, `specs/**` y scripts, donde los wrappers de RTL cierran sobre su configuración y `A(...)`
construye JSON; activa en el código de aplicación. Los 25 sitios que sí eran defecto, movidos al
ámbito de módulo: un componente creado dentro de una función es un tipo nuevo en cada llamada.

**Nota sobre AssemblyScript (`subgraph/**/*.ts`).** `useImportType` está **apagada** en ese
directorio, y no por comodidad: `asc`, el compilador de AssemblyScript, **no parsea la sintaxis de
import de solo tipo**. Su autofix convirtió `import { Address } from '@graphprotocol/graph-ts'` en
`import { type Address, … }` y el build del índice murió con `ERROR TS1005: '}' expected` en
`src/mapping.ts(1,10)`. Un `import type` es TypeScript válido y AssemblyScript inválido; en este
directorio los nombres importados se construyen en runtime.

Esto pasó de verdad y llegó a `main` (PR #1551, reparado en #1553) porque ningún gate local ejecutaba
el compilador. Las dos consecuencias normativas son ejecutables:

- El `pre-push` compila el índice cuando un push toca `subgraph/**/*.ts`
  (`pnpm --filter @cryptoduels/subgraph build`). Es el oráculo: cubre toda la familia de daños, no
  solo los imports.
- `scripts/check-assemblyscript-syntax.mjs` rechaza `import type` y `{ type X }` en los archivos que
  `asc` compila, y corre en `pnpm test:hooks`.

Por tanto, la regla `import type` de la tabla rige para **`packages/`, `apps/` y el TypeScript que se
transforma con un bundler**. En `subgraph/` la norma es la inversa: **import de valor, siempre**. Si
alguien «arregla» un import de AssemblyScript para cumplir la tabla, rompe el despliegue del índice.

### `tsconfig.json`

| Regla | Qué impide |
|---|---|
| `strict: true` | Tipos implícitos, `null` sin comprobar, `this` sin tipar |
| `noUncheckedIndexedAccess` | Acceder a un índice sin comprobar que existe |

### `.commitlintrc.json`

| Regla | Qué impide |
|---|---|
| `type-enum` | Tipos fuera de la lista permitida |
| `scope-enum` | Scopes inventados. La lista canónica vive en `.commitlintrc.json`; no se duplica aquí |
| `subject-case` | Sujeto en mayúscula inicial o Title Case |
| `header-max-length` | Cabecera de más de 72 caracteres |

### `scripts/hooks/check-doc-classes.mjs`

| Regla | Qué impide |
|---|---|
| Clase declarada | Un documento sin clase en la cabecera. La taxonomía (N norma / F ficha / R recetario / D ADR) define **qué contrato** se aplica a cada frase, y sin clase no se sabe |
| Cabecera e índice coinciden | Que la cabecera diga una cosa y el índice otra. Uno de los dos está desactualizado |
| Mapa de clases completo | Un documento con su fila en el índice pero ausente del mapa. El mapa es lo primero que se mira, así que un hueco ahí esconde el documento |
| Fechas del índice | Que la columna «Último cambio» sea **anterior** al último commit que tocó el documento. La comparación es **unidireccional** a propósito: si revisas hoy y commiteas mañana, tu revisión fue hoy y el índice debe decir hoy, no mañana |
| ADR excluidos de la fecha | La columna de un ADR es la fecha de la **decisión**, inmutable por definición, no la del último cambio del fichero. Compararla con git daría falsos positivos |
| Constituciones son clase N | Que una constitución (invariante permanente) se degrade a ficha medida |
| Ningún ADR con clase N/F/R | Que un ADR inmutable se presente como norma o ficha |
| Todo documento tiene fila | Un `.md` bajo `docs/` sin fila en el índice. Un documento sin fila es un documento que nadie encuentra, y es la forma más silenciosa de perderlo |
| Git fallido bloquea | Que un fallo de `git log` o `git status` haga que la comprobación se salte. Si no se puede verificar, el gate falla |

Corre en el pre-commit cuando hay documentación staged. **Por qué existe:** la taxonomía se aplica a
mano, y a mano se pudre. Un documento nuevo nace sin clase, el índice y la cabecera se desincronizan, y
alguien lee una foto del código creyendo que es una norma. Ya pasó aquí.

### Lo que está automatizado pero **en nivel `warn`** (deuda declarada)

Estas reglas existen pero no bloquean, porque el código actual las incumple. Se activan como `error`
cuando el contador llegue a cero.

| Regla | Violaciones hoy | Por qué sigue en `warn` |
|---|---|---|
| `suspicious/noExplicitAny` | 46 | La convención dice «`any` prohibido», pero hay 46 usos. Pasar a `error` bloquearía el build sin arreglarlos primero |
| `style/noNonNullAssertion` | 369 | Mismo caso. El `!` esconde un `null` que el compilador ya avisaba |
| `correctness/noUnusedImports` / `noUnusedVariables` | varios | Se limpian con `biome check --write` en un PR dedicado |

**Regla de este documento sobre la deuda:** una regla en `warn` es una regla **no cumplida**, y se
declara como tal. No se presenta como convención vigente.

---

## Capa 2 — Lo que solo puede juzgar una persona

Estas reglas no se pueden automatizar hoy. Cada una declara **por qué**.

### Lenguaje

| Regla | Por qué no es ejecutable |
|---|---|
| Código e identificadores en inglés | Un linter puede detectar caracteres no ASCII, pero no distinguir un identificador legítimo en inglés de una palabra española. Requiere juicio |
| Texto de interfaz en español de España (norma RAE) | Detectar el idioma de un string con fiabilidad exige un modelo de lenguaje, no una regla |
| Sentence case en cabeceras: «Cara o cruz», no «Cara o Cruz» | Distinguir un nombre propio de una mayúscula incorrecta necesita criterio. `CryptoDuels` sí lleva mayúsculas |

### Nombres de dominio

| Regla | Por qué no es ejecutable |
|---|---|
| Terminología de casino prohibida: «bet», «gamble», «wager» | Se puede prohibir una lista de palabras, pero el riesgo real es el uso metafórico. El glosario canónico está en `SPEC.md` §3 |
| Los términos del glosario son los únicos válidos | Un linter detecta la palabra, no si se está usando con el significado correcto |

### Diseño visual

| Regla | Por qué no es ejecutable |
|---|---|
| Sin estética «AI default»: gradientes azul/morado, neones, `#000000` puro | Es una valoración estética. Las reglas medibles (tokens, fuentes, iconos) ya están en la capa 1 |
| Máximo un color de acento, saturación < 80 % | La saturación se puede medir en un token, pero «un solo acento» depende de qué cuenta como acento |
| Sombras tintadas al hue del fondo, nunca `rgba(0,0,0,0.3)` | El gris puro se puede detectar; si el tinte es el correcto necesita ojo |
| Tarjetas solo cuando la elevación comunica jerarquía | Es una decisión de diseño, no una regla sintáctica |
| Tipografía: Outfit para títulos, Geist para cuerpo, prohibido Inter/Roboto/Arial | La fuente se puede comprobar en el token; **la elección** de la fuente es una decisión de diseño |
| Iconos: Phosphor con `strokeWidth` 1.5 | La librería está prohibida por lint; el grosor consistente requiere revisión |
| Sin emojis en interfaz, código ni `alt` | Detectable con una regex, pero se deja en revisión porque un emoji puede ser legítimo en contenido de usuario |
| Datos falsos orgánicos: `47.2 %`, no `99.99 %`; `+1 (312) 847-1928`, no `1234567` | Es un juicio sobre si un dato parece real |
| Sin nombres genéricos: «John Doe», «Acme Corp» | Se puede prohibir una lista, pero la lista nunca está completa |

### Proceso

| Regla | Por qué no es ejecutable |
|---|---|
| Un PR = un cambio lógico | Requiere entender la intención del cambio |
| La descripción del PR explica qué, por qué y cómo se verificó | Es contenido, no sintaxis |
| Speculative abstractions y YAGNI | Un linter ve una clase sin usar; no ve si hay un segundo caso de uso documentado que la justifica |
| Comentarios que explican el **porqué**, no el **qué** | Distinguir ambos exige entender el código |
| Sin TODOs ni placeholders en código commiteado | Un grep lo detecta, pero también marca un TODO legítimo con issue asociado. Se revisa |
| Sin capas técnicas sueltas (`components/`, `services/`, `utils/` en la raíz de `src/`) | Es comprobable con un script; **pendiente de automatizar**. Hoy se revisa |

### Límite de tamaño de archivo

| Regla | Por qué no es ejecutable (todavía) |
|---|---|
| Máximo **400 líneas** de código de producción (`apps/*/src/`, `packages/*/src/`, `contracts/contracts/`) | Es un conteo trivial y **debería estar automatizado**. Hoy lo revisa GGA. Ver «Deuda de automatización» |

Exentos del tope de 400 (cada uno con su razón):
- Tests, specs y mocks: hasta 800. Partir un test largo pierde la linealidad del caso.
- BDD bajo `specs/`: partirlos rompe la correspondencia con el escenario.
- Scripts operativos bajo `scripts/` y `contracts/scripts/`: son lineales por naturaleza.
- Generados (`.d.ts`, tipos autogenerados): no se editan a mano.

---

## Cómo se verifica un cambio de lint

**El comando de verificación es el del CI, no uno más estrecho.** El CI corre `pnpm lint`
(`biome check .`), que cubre **todo** el árbol: `apps/`, `packages/`, `contracts/`, `specs/`,
`scripts/` y `skills/`.

Verificar con `biome check apps packages` deja fuera `specs/` y `contracts/`, que sí se comprueban
en CI. Ese error ya ocurrió una vez: una regla nueva rompió `specs/` y no se detectó hasta el CI,
porque la verificación local usó un alcance menor.

**Dos severidades distintas, y eso es una decisión de este documento.** `pnpm lint` es `biome check .`
**sin** `--error-on-warnings`: falla por **errores**, no por los 91 avisos preexistentes medidos el
2026-10-27 (48 `noUnusedImports`, 23 `useTemplate`, 15 `noUnusedVariables`, 11 `noNonNullAssertion`,
8 `noExplicitAny`, 8 `useLiteralKeys`, 7 `noUnusedFunctionParameters`, 1 `noUndeclaredEnvVars`). El
pre-commit, en cambio, corre `--error-on-warnings` **solo sobre lo stageado**. Efecto: el archivo que
tocas sale limpio de avisos, el legado se quema de uno en uno, y ninguna reforma masiva de 91 puntos
—varios en rutas de dinero del worker— se cuela disfrazada de cambio de lint.

**Regla:** antes de dar por bueno un cambio de lint, ejecutar exactamente:

```
pnpm lint                                           # biome check . — todo el árbol
pnpm exec turbo run type-check --filter=!./contracts
```

Y cuando una regla nueva se activa, comprobar que **dispara**: escribir una violación real y ver que
el lint la marca. Una regla que no se ha visto fallar no está verificada.

---## Capa 3 — Decisiones con alternativas descartadas

Cuando una convención cambia **y había una alternativa razonable**, se registra en `docs/adr/` con el
formato Contexto → Decisión → Consecuencias. El ADR explica el porqué; el linter hace cumplir el qué.

Ver [`docs/README.md`](../README.md) para el índice completo.

---

## Deuda de automatización

Reglas que **deberían** ser ejecutables y todavía no lo son. Esta lista solo puede encogerse.

| Regla | Cómo se automatizaría | Por qué no está hecho |
|---|---|---|
| Máximo 400 líneas de código de producción | Script de CI que cuenta líneas por archivo con la lista de exenciones | Hoy lo revisa GGA en cada commit, que es más caro y menos fiable |
| Sin capas técnicas sueltas en `src/` | Test que comprueba que no existe `src/components`, `src/services`, etc. | No escrito |
| Ningún archivo bajo `domain/` importa infraestructura | Test de imports | Depende de la migración hexagonal, que aún no empezó (`ARCHITECTURE.md`) |
| `any` prohibido | Pasar `noExplicitAny` de `warn` a `error` | 46 usos actuales |
| **Que el lint cubra todo el repositorio** | `scripts/check-lint-scope.mjs` falla si un archivo de código no está cubierto por un patrón positivo o excluido con motivo | **Hecho en parte** (#1551): la lista se amplió y el guard existe; quedan **59 archivos fuera**, declarados con su motivo. Cubrir `e2e-integration` sigue siendo decisión del director |

### El alcance del lint es una lista blanca: cómo se vigila hoy

`biome.json` no lintea «todo menos lo excluido». Lintea **una lista explícita de patrones**, así que
**un archivo fuera de esa lista nunca se comprueba, y nadie se entera**. Eso sigue siendo cierto; lo
que cambió es que ahora hay un guard que lo dice en voz alta.

Medido el 2026-10-27 preguntando al propio biome por archivo (leer una sola lista no basta: un patrón
positivo puede quedar anulado por una negación, y esa anulación es invisible si se consulta una lista
cada vez): **71 archivos de código estaban fuera** antes de tocar nada; **59 siguen fuera** después de
ampliar la lista en #1551. Están fuera con motivo registrado, no en silencio: el guard
`scripts/check-lint-scope.mjs` falla si aparece código nuevo en un directorio que ningún patrón
menciona, o si una exclusión pierde su motivo.

Qué queda fuera y por qué: las dos carpetas de `e2e-integration` (Playwright), `.deepsec/` (workspace
de la herramienta de escaneo, con lockfile propio, fuera del alcance de biome a propósito) y salidas
generadas (`contracts/generated`, `subgraph/generated`). La decisión de cubrir `e2e-integration` es
del director: el guard la exige **por escrito** antes de aceptar una exclusión sin razón.

Por qué importa aunque parezca pequeño: es el mismo fallo que este documento denuncia. Una regla que
parece cubrir todo pero no cubre todo es peor que una regla ausente, porque genera confianza falsa.

---

## Cómo se actualiza este documento

1. **Un error del agente que revela una regla ausente.** Preguntar: ¿un linter podría haberlo
   evitado? Si sí, se añade a `biome.json`. Si no, se escribe aquí con su razón.
2. **Una regla que deja de ser cierta.** Se borra. Un documento que solo crece acaba siendo ficción.
3. **Un cambio con alternativa descartada.** Va a `docs/adr/`, no aquí.

**Nunca** se añade una regla aquí que un test podría comprobar. Ese es el fallo que la v1.0 tenía y
que esta versión corrige.

---

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-31 | Documento único con reglas de UI, TypeScript y proceso. El 80 % eran convenciones visuales. |
| 2.0 | 2026-10-26 | Reorganizado en **tres capas** (ejecutable, documento, decisión). Siete reglas que vivían en prosa pasan a `biome.json` como `error`: `noEnum`, `useImportType`, `useConst`, `noParameterAssign`, `noConsole` (con `error`/`warn`/`info` permitidos y scripts CLI exentos), `noRestrictedImports` (sonner, lucide, fontawesome) y `noBarrelFile` acotado a `**/index.ts`. Se borran dos barrels: uno muerto (`packages/shared/src/types/index.ts`, sin ningún import) y uno con un solo consumidor, que pasa a importar del archivo fuente. Se declara la deuda de las reglas que siguen en `warn` con su contador real. Se añade la sección de deuda de automatización con lo que todavía revisa GGA y debería ser un test. |
| 2.1 | 2026-10-27 | Se documenta la **excepción física de AssemblyScript** a `useImportType` en `subgraph/**/*.ts`, con el error real de `asc` (TS1005) y los dos verificadores que la sostienen (compile gate en `pre-push`, `check-assemblyscript-syntax.mjs` en `pnpm test:hooks`): sin esta nota, la propia tabla invitaba a «arreglar» un import y volver a romper el índice. Se fija la **política de severidad** —`pnpm lint` falla por errores, el pre-commit falla por avisos solo en lo stageado— con los 91 avisos legacy medidos y nombrados. Se reescribe la sección del alcance del lint, obsoleta: describía `abi-check.ts` como vivo (borrado en #1548) y el hueco como «no arreglado» (ampliado y vigilado desde #1551); ahora lleva las cifras medidas (71 fuera, 59 restantes) y la decisión pendiente sobre `e2e-integration`. |
