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
