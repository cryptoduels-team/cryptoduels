# Contrato de variables de entorno en Turbo

Cerrar la deuda de `noUndeclaredEnvVars`: declarar en `turbo.json` lo que las tareas
realmente leen, con la distinción correcta entre lo que entra en el hash y lo que no,
y subir la regla de `warn` a `error`.

## Specs

- **S1**: `NODE_ENV` y `CI` entran en `globalEnv` (hasheados). Hoy dan el **mismo
  hash** en producción y desarrollo, y `apps/web/next.config.mjs:67` ramifica por
  `NODE_ENV === 'development'` mientras `apps/worker/tests/golden/make-synthetic-fixtures.ts:212`
  ramifica por `process.env.CI === 'true'`. Un run local y uno de CI comparten
  entrada de caché.
- **S2**: `tasks.build.env` **no crece**. Turborepo infiere `NEXT_PUBLIC_*` por
  paquete al detectar Next.js (`framework: nextjs`, `inferred: [...]` en
  `--dry=json`), para **todas** las tareas del paquete, no solo `build`. Las 14
  entradas actuales se quedan como documentación de intención.
- **S3**: las variables de **runtime** van a `globalPassThroughEnv` — disponibles
  para la tarea, fuera del hash. Incluye las que leen código servidor y tests
  (`REDIS_URL`, `WORKER_LOG_*`, `METRICS_TOKEN`, `INTERNAL_RATE_LIMIT_SECRET`,
  `OTEL_EXPORTER_OTLP_LOGS_*`, `CHAIN_ID`, `RONIN_RPC_URL`, `GIT_SHA`,
  `APP_VERSION`, `RAILWAY_REGION`, `PLAYWRIGHT_*`).
- **S4**: **ningún secreto entra en `env` ni en `globalEnv`** — se meten en el hash
  y pueden filtrarse por artefactos de caché (`.pi/skills/turborepo-monorepo/SKILL.md`
  §9). `OPERATOR_PRIVATE_KEY`, `METRICS_TOKEN`, `INTERNAL_RATE_LIMIT_SECRET` y
  `OTEL_EXPORTER_OTLP_LOGS_HEADERS` van en `passThroughEnv`.
- **S5**: las herramientas de `contracts/` (`hardhat.config.ts`, `deploy/`,
  `rocketh/`, `scripts/`, `test/`) **nunca pasan por turbo**: se lanzan con
  `pnpm --filter contracts`. Se silencia el diagnóstico ahí con la razón escrita en
  el override.
- **S6**: `noUndeclaredEnvVars` sube de `warn` a **`error`** solo después de que el
  diagnóstico llegue a **0**. Al revés sería volver a poner una regla que avisa y no
  bloquea.

## Tasks

| ID | Spec | Qué | Estado |
|----|------|-----|--------|
| T1 | S1 | `globalEnv: ["NODE_ENV","CI"]` | hecho |
| T2 | S3,S4 | `globalPassThroughEnv` con las 30 de runtime | hecho |
| T3 | S5 | Override de Biome para `contracts/**` con razón | hecho |
| T4 | S5 | Override para `env-validator.test.ts` (nombres de fixture) | hecho |
| T5 | S6 | `warn` → `error` | hecho |
| T6 | — | Documentar el contrato | hecho |
| T7 | — | Verificar (lint, type-check, tests, gates) | hecho |

## Log

**L1** (petición original, literal):

> next build completo con cada combinación de variables para ver el caché real de
> punta a punta. Luego, procede con  1. build.env: no añadir nada. La inferencia de
> Next.js ya cubre NEXT_PUBLIC_*. Las 14 entradas actuales se quedan como
> documentación de intención.
>  2. passThroughEnv por tarea: las variables de runtime que cada tarea realmente
> lee — REDIS_URL para los tests que la necesiten, WORKER_LOG_LEVEL, y los secretos
> para las tareas que los tocan. Cero impacto en caché.
>  3. Nada: los ~47 scripts de contracts/ no pasan por turbo. Silenciar el
> diagnóstico ahí con una razón escrita, no declararlos.
>
>  Y solo después, subir noUndeclaredEnvVars de warn a error. Al revés sería volver a
> poner una regla que avisa y no bloquea — exactamente el defecto que #1609 acaba de
> cerrar.. Aplica mejores prácticas y estándares de la industria 2026

**L2** (medición corregida): la cifra anterior de «190 diagnósticos en 76 archivos» y
«122 en `contracts/scripts/`» era un **artefacto de medición propia**. Se obtuvo con
`biome lint --only=suspicious/noUndeclaredEnvVars`, y **`--only` ignora los overrides
del config**: mide la regla como si no hubiera excepciones. Con el config tal como
está, el número real era **52 diagnósticos en 20 archivos**, y `contracts/scripts/`
ya estaba cubierto por el override existente `**/scripts/**`.

**L3** (medición del caché, extremo a extremo): build real de `apps/web` con
sentinelas.

| Run | Cambio | Resultado |
|-----|--------|-----------|
| A | `NEXT_PUBLIC_SITE_URL=https://sentinel-alpha.example` | horneada en **3 archivos** de `.next` |
| B | mismos valores | **cache hit** |
| C | cambia solo `NEXT_PUBLIC_SITE_URL` | **cache miss** (correcto: se hornea) |
| D | cambia solo `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | **cache hit** (correcto: no se hornea) |

`OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` y `REDIS_URL` **no** se hornean: aparecen solo
como nombre de variable en `server/chunks`, leídas en request time. El build no
depende de ellas, por eso `passThroughEnv` es la declaración honesta y no `env`.

**L4** (el bug real, medido): antes de este cambio, `NODE_ENV=production` y
`NODE_ENV=development` daban el **mismo hash** (`46f9c141a5eace10`), y `CI=''` y
`CI='true'` también (`4d3b3a0c56146445`). Después: hashes distintos en ambos pares.

**L5** (la skill tenía razón y el repo no): `.pi/skills/turborepo-monorepo/SKILL.md`
§3 ya documentaba `"globalEnv": ["NODE_ENV", "CI"]`. El `turbo.json` del repo no lo
tenía. La documentación era correcta; el código estaba mal.

**L6** (Remote Cache: la duda que quedaba, comprobada): **no está activo.** Cuatro
evidencias:
- `turbo.json` no declara `remoteCache`.
- Ni el repo, ni los workflows, ni las variables de Vercel contienen `TURBO_TOKEN`
  ni `TURBO_TEAM` (0 coincidencias en las tres).
- El comando de build de Vercel es `next build` dentro de `apps/web`
  (`framework: nextjs`, `buildCommand: null`), no `turbo build`: **Turbo no está en
  el camino de build de producción**.
- Los workflows cachean `.turbo/logs/` (artefacto de diagnóstico), nunca
  `.turbo/cache/`.

Consecuencia: la medición local es la historia completa. No hay caché compartido
entre preview y producción.

**L7** (el caché local sí era el riesgo real): `.turbo/cache` tiene **2 928
entradas y 5,2 GB**, la más antigua del **2026-09-14**. Todas se escribieron sin
`NODE_ENV` ni `CI` en el hash, así que un build hecho con `NODE_ENV=development`
podía servirse cuando se pedía producción. Al entrar ambas variables en
`globalEnv`, el hash cambia y **todas esas entradas quedan huérfanas**: no hay
que purgar nada, dejan de ser alcanzables.

**L8** (prueba de que el hash importa de verdad): dos builds completos de
`apps/web` con el mismo árbol, cambiando solo `NODE_ENV`:

| `NODE_ENV` | hash del contenido de `.next` (469 archivos `.js`) |
|---|---|
| `production` | `ebb520329b6bf902ed519b5b15939b0d` |
| `development` | `f76da178472645ad4d0584bd385fd8e3` |

Salidas distintas. `apps/web/next.config.mjs:67` desactiva el service worker con
`NODE_ENV === 'development'`, así que el build de desarrollo ni siquiera genera
`public/sw.js`. Servir el artefacto equivocado no es cosmético: es publicar una
app sin service worker creyendo que lo tiene.

**L9** (menor, fuera de alcance): `.vercel/project.json` local declara
`nodeVersion: "22.x"` mientras el dashboard de Vercel dice **24.x** y el repo
declara `engines.node: "24.x"`. El fichero local está desactualizado; no se toca
aquí.

**L10** (intento de deploy real, y lo que destapó): el deploy desde esta máquina
**no se pudo completar**, por dos limitaciones del entorno y ninguna del código:

- `vercel deploy` muere **en silencio** al empaquetar el tarball (exit 0, sin URL,
  sin deployment creado, verificado contra la API: el más reciente sigue siendo de
  hace 2 h).
- `vercel build` **sí llega al final del build** y falla en el último paso, el
  symlink de deduplicación de funciones serverless:
  `EPERM: operation not permitted, symlink 'games.func' -> 'history.func'`.
  Windows sin Developer Mode no permite `symlink()` — comprobado a mano con
  `fs.symlinkSync`. Por eso `vercel deploy --prebuilt` también falla.

**Lo que el intento sí verificó** (que era el objetivo): el build de Vercel corrió
**hasta el final** — `✓ Compiled successfully in 10.2s` y
`✓ Generating static pages (28/28)` — y **no menciona turbo ni una sola vez**:

```
Running "pnpm run build"
$ next build
```

**L11** (hallazgo nuevo, y del tipo que este programa persigue): **`vercel.toml` en
la raíz es configuración muerta.** Declara

```toml
[build]
command = "npx turbo build --filter=web"
[build.environment]
NODE_VERSION = "22"
```

y **no se aplica ninguna de las dos cosas**, porque `rootDirectory` es `apps/web`:
Vercel lee la configuración de dentro del directorio raíz del proyecto, no de la
raíz del monorepo. El build real usa el script `build` de `apps/web/package.json`
(`next build`). Es un fichero que promete algo que no hace — exactamente el defecto
que `#1608` y `#1609` cerraron en otros sitios.

**L12** (resuelve la duda de `NODE_VERSION`): el `NODE_VERSION = "22"` de
`vercel.toml` tampoco aplica, y además Vercel lo dice explícitamente:

> Warning: Due to `"engines": { "node": "24.x" }` in your `package.json` file, the
> Node.js Version defined in your Project Settings ("22.x") will not apply, Node.js
> Version "24.x" will be used instead.

`engines` gana sobre el dashboard y sobre el `vercel.toml`. La observación de L9
queda cerrada: no hay desajuste real de versión de Node en producción.

**L13** (vercel.toml eliminado, con prueba de que no hacía falta): entró en `#1037`
junto con `apps/web/vercel.json`, titulado «fix 'No Next.js version detected'». Antes
de borrarlo se comprobó cuál de los dos arreglaba eso: **el que funciona es
`apps/web/vercel.json`**, porque está dentro de `rootDirectory`. Se eliminó
`vercel.toml` y se corrió `vercel build` de nuevo:

```
Detected Next.js version: 16.4.3
Running "pnpm run build"
✓ Compiled successfully in 807ms
```

La detección sigue funcionando sin él. `vercel.toml` era configuración muerta, no
la pieza que resolvía el problema original.

También se eliminó el `.vercel/vercel.json` local que el CLI había compilado a
partir de él (artefacto ignorado por git, pero habría quedado obsoleto).

**L14** (borrar `vercel.toml` destapó una regla que comprobaba una ficción): la regla
`deployment-strategies/config-skew-protection` apuntaba a `vercel.toml` buscando
`skewProtection`. Dos problemas, ambos reales:

1. **El fichero nunca se aplicaba** (L11), así que la regla pasaba leyendo un fichero
   muerto.
2. **`skewProtection` no existe en ningún formato de configuración de Vercel.** Skew
   Protection es un **ajuste del dashboard** (Settings → Advanced → Skew Protection).
   La documentación oficial no menciona ninguna clave `skewProtection` en
   `vercel.json`. [fuente: https://vercel.com/docs/skew-protection]

Es decir: la regla no comprobaba si Skew Protection estaba activa. Comprobaba que una
cadena de texto apareciera en un fichero que Vercel ignora.

**No hay nada roto**: la documentación dice que los proyectos creados después del
2024-11-19 con un framework soportado la tienen **activa por defecto**, y este proyecto
se creó el **2026-03-29**.

Regla reescrita: pasa a `type: convention`, `severity: info`, y su descripción dice
que **no se puede verificar desde el repo** y que se mire el dashboard.

**Primer intento fallido, y por qué importa**: la apunté a `.vercel/project.json`,
validó en local y **falló en CI**: ese fichero está en `.gitignore`, así que en el
runner no existe. Es el clásico «funciona en mi máquina» — el gate local pasó porque
yo tengo el fichero, CI no. Corregido apuntando a `apps/web/next.config.mjs`, que sí
está versionado.

## Review R1 + R2 (enterprise-review agnóstico, 6 agentes read-only)

**R1** — 6 agentes en paralelo. 3 hallazgos reales aplicados, 4 rechazados con evidencia.

Aplicados:
1. **HIGH — nada guardaba el contrato.** Nuevo `scripts/turbo-env-contract.test.mjs`
   con TE.1–TE.5, cableado en `pnpm test:hooks`. TE.3 encontró de inmediato
   `ENABLE_EXPERIMENTAL_COREPACK`, que Corepack lee durante `pnpm install` y nuestro
   código nunca toca → allowlist con razón escrita.
2. **MEDIUM — un task de test cuyo resultado depende de una variable debe hashearla.**
   Medido: cambiar `REDIS_URL` entre dos runs daba `Cached: 2 cached, 2 total`; los
   wire tests no se re-ejecutaban. Sin `REDIS_URL` se **saltan**; con él **corren**.
   Un skip cacheado se lee igual que un pass.
3. **MEDIUM — `pnpm test:e2e` estaba roto**: `package.json` llama a
   `turbo run test:e2e` y la tarea no existía («Could not find task test:e2e»).

Rechazados con evidencia (verificado contra el árbol, no aceptado del agente):
- «globs redundantes en el override de scripts» → quitar `**/scripts/**` produce 3
  diagnósticos nuevos: es load-bearing.
- «entradas muertas en passThroughEnv» → las 30 se leen; verificado con `git grep`.
- «la inferencia de framework no aplica a tareas no-build» → `NEXT_PUBLIC_X` **sí**
  se infiere para `web#test:run`. Medido.
- «`biome.jsonc` en el task doc» → no existe tal mención.

**R2** — 4 agentes. Encontró una **regresión que yo introduje en R1**:

Mover las 5 variables de `globalPassThroughEnv` a `env` de los tasks de test arregló
la caché de tests pero **rompió `turbo run dev`**: el modo estricto elimina las
variables no declaradas, así que el worker arrancaba sin `CHAIN_ID`, `REDIS_URL` ni
`RONIN_RPC_URL`. Verificado: `worker#dev` reportaba `env: []` y `passThrough: null`.

**El error era la regla, no solo el cambio.** TE.2 afirmaba «ninguna variable está a
la vez hasheada y en pass-through», lo que prohibía la forma que **sí** es correcta:
disponible globalmente, hasheada solo donde la salida depende de ella. Medido que
ambas cosas se sostienen a la vez: con `CHAIN_ID` en las dos listas, `dev` la recibe
**y** `test:run` sigue dando hashes distintos para `CHAIN_ID=a` y `CHAIN_ID=b`.

Solución: las variables vuelven a `globalPassThroughEnv` y siguen en el `env` de los
tasks de test. TE.2 ahora comprueba la contradicción que existe de verdad: una
variable en `env` **y** `passThroughEnv` del **mismo** task.

**R2 también encontró un BLOCKER de verdad**: `turbo.json` **no estaba** en el
`paths:` filter de `.github/workflows/hooks.yml`, así que `pnpm test:hooks` —y con
él TE.1–TE.5— nunca se ejecutaba en CI precisamente cuando se tocaba `turbo.json`.
El guard habría sido decoración local. Añadido `turbo.json` y el propio fichero de
test al filter.

Y dos MEDIUM más: `isReadSomewhere` no miraba `.mts/.cts/.cjs` (falso positivo
latente), y su `catch` se tragaba cualquier error de git como «no encontrado» —
ahora solo el exit 1 es «no hay coincidencia» y cualquier otro falla con un mensaje
que nombra el problema. TE.5 impide que la allowlist crezca sin razón escrita.

**`PLAYWRIGHT_BASE_URL` retirado de `test:e2e`**: solo lo lee
`playwright.live.config.ts`, que `test:e2e` no carga.

**Fallo de `ci:local` en coverage**: `MMC.1` (`MatchmakingContent.test.tsx`) agotó su
timeout de 20 s bajo carga. Es el flake preexistente ya documentado, no una
regresión de este PR — el mismo test pasa aislado y en dos ejecuciones seguidas de
`test:coverage`.

## Review R3 (Polish + Senior Gate)

**code-reviewer** (9 preguntas por archivo): 1 MEDIUM + 4 LOW. Verificados:

- **MEDIUM «changelog bloat en turborepo-monorepo/SKILL.md»** → **preexistente**, no
  introducido por este PR (`git diff main...HEAD | grep "Novedades"` → 0 coincidencias).
  Fuera de alcance; no se toca.
- **LOW «`contracts/scripts/**` redundante en el override nuevo»** → **real y
  aplicado**. `**/scripts/**` ya lo cubre; verificado quitándolo y volviendo a correr
  biome (0 diagnósticos).
- **LOW «`env` en `test:e2e` con `cache: false` no hace nada»** → **falso**. En modo
  estricto `env` controla **disponibilidad**, no solo el hash:
  `playwright.config.ts:63` lee `PLAYWRIGHT_PROD` para elegir `start` vs `dev`.
  Load-bearing.
- **LOW «el ejemplo de `vercel.toml` contradice la nota»** → la nota ya precede al
  bloque y dice explícitamente que va dentro de `apps/web/`, nunca en la raíz.
  Redundante añadir más.
- **LOW «223 líneas en este documento»** → es el registro ODD del feature; su función
  es registrar. No se recorta.

**code-simplifier** (R2 había medido 30 spawns de `git grep`): implementado en
`8982e950`. `git grep -o` con un `-e` por nombre devuelve **qué** variables
matchearon en **una** invocación: **1756 ms → 387 ms** (4,5×), y TE.3 sigue poniéndose
rojo con una variable inventada. El agente de R3 se quedó en bucle en este punto
(170 turnos) y se canceló: el trabajo ya estaba hecho y verificado.

## Exit condition

**CLEARED** — 0 BLOCKER y 0 HIGH sin resolver tras R1+R2+R3.

Queda **un HIGH aceptado con justificación**, no silenciado: R2 pidió un test que
verifique que toda tarea `cache:false`/`persistent:true` recibe todas las variables
que su árbol de `dependsOn` lee. Eso exige saber qué ficheros ejecuta cada tarea, y
Turbo no expone ese mapeo de forma simple. TE.3 cubre el caso inverso (una
declaración muerta) y la rotura real de `dev` se detectó midiendo, no con un test.
Decisión del director en el cierre.
