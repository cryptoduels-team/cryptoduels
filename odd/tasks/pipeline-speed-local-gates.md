# Feature: Pipeline speed at code level — local CI and git hooks

**Creado:** 2026-11-05
**Rama:** `feat/pipeline-speed-local-gates` (desde `origin/main`; `main` no se toca)
**Origen:** instrucción del director en dos turnos, verbatim en `## Log` L1/L2.
**Alcance excluido por el director:** autoalojar infraestructura, Docker, WSL, runners
self-hosted. Solo código sobre lo que ya existe: `scripts/ci-local.mjs`, `scripts/hooks/*`.

## Specs

**S1.** El objetivo del director es reducir tiempo de pipeline, no copiar la receta de
otro proyecto: *"Creo que puedes analizar todo esto e investigar si es posible optimizar
los tiempos nuestros. Propón"*.

**S2.** Los tres consejos ajenos, evaluados contra nuestro repo (medido 2026-11-05):
lint fuera de pipeline → ya está fuera (biome en pre-commit, ≤20 s de 116 s en
`type-check`); dry-run de integración después → no tenemos pre-flight contra entorno
simulado; **correr solo los tests que toca el diff → ya construido**
(`scripts/check-affected-tests.mjs`, vitest `--related`) pero solo en pre-push local.

**S3.** Restricción del director: *"nada de autoalojar cosas, usar docker o wsl. Hablo,
a nivel de código y con lo que ya tenemos (creo que CI local, hooks y demás), revisar si
podemos hacer lo mismo de forma más eficiente, segura y limpia. Eso es parte de
optimizar"*.

**S4.** Medición de partida del pre-push local (secuencial, esta máquina, 2026-11-05):

| Gate | Tiempo |
|---|---|
| `check-file-size.mjs` | 959 ms |
| `check-trajectory.mjs` | 72 ms |
| `pnpm type-check` | 21 529 ms |
| `check-affected-tests.mjs` | 95 ms |
| `pnpm test:dry:gate` (jscpd) | 2 838 ms |
| `semgrep scan` (árbol completo) | 31 878 ms |
| **Total** | **≈ 57.4 s** |

Semgrep (56 %) y type-check (37 %) dominan; el resto suma 4 s.

**S5.** Los stages de `scripts/ci-local.mjs` son independientes entre sí y hoy corren en
un bucle secuencial (`scripts/ci-local.mjs:13`).

**S6.** `shouldSkip()` de `scripts/ci-local.mjs` no puede detectar la ausencia de
`slither`: `execFile` es asíncrono, así que el `try/catch` nunca atrapa el ENOENT y la
etapa se marca RUN y falla en cualquier máquina sin slither. Verificado con
`node scripts/ci-local.mjs --list` en esta máquina (slither instalado) y por lectura del
código; el `try` envuelve una llamada que no lanza.

**S7.** Un gate paralelo no puede perder señal: el output se reproduce en el orden en que
se añadió y un fallo sigue bloqueando. Patrón ya medido y probado en
`scripts/hooks/gate-ledger-lib.sh` (`gate_batch_*`, 3222 ms → 1995 ms, −38 %).

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | `ci-local.mjs`: capa de decisión pura (qué stages corren y en qué orden) + ejecución con concurrencia acotada + salida en orden + fix de `shouldSkip` | S5, S6, S7 | inline → worker | — |
| T2 | `pre-push.sh`: solapar los gates independientes con `gate_batch_*` ya existente | S4, S7 | worker | — |
| T3 | Informe de las dos decisiones que no son del agente: consolidar el barrido (norma clase N) y el código muerto de selección E2E | S1, S2 | inline | — |

## Log

**L1** (usuario, verbatim): *"C:\Users\chris\AppData\Local\Temp\orca-paste-1793920117266-2b493c31-46ce-420c-a6f3-e403757a6c41.png analiza esta imagen. Es de un proyecto externo, de un dev que la mostró y dijo: Le acabo de reducir el tiempo de una pipeline para una empresa de 1 hora y 48 minutos a 16 minutos. Y aún puede ser más rápida, pero ando justo de tiempo para optimizarla más. Moví muchos checks de lint fuera de la pipeline, y la prueba de dry run de integración se hace después, no antes, porque no tenía sentido probar contra un entorno simulado.. También otra persona añade: El siguiente salto suele venir de correr solo los tests que toca el diff; con el grafo de dependencias bien hecho baja otro buen rato.. Creo que puedes analizar todo esto e investigar si es posible optimizar los tiempos nuestros. Propón"*

**L2** (usuario, verbatim): *"procede con tu recomendación (nada de autoalojar cosas, usar docker o wsl. Hablo, a nivel de código y con lo que ya tenemos (creo que CI local, hooks y demás), revisar si podemos hacer lo mismo de forma más eficiente, segura y limpia. Eso es parte de optimizar"*

**L3** (evidencia, 2026-11-05): barrido de CI medido con la API — 16 jobs reales,
1 702 s de job time, 74 min de reloj (cron escalonado), 420 s de install repetido en 16
jobs, 168 s de build, 10 de 20 workflows en rojo. El reloj lo pone el cron, no el trabajo:
consolidar el barrido es decisión del director (norma clase N,
`docs/runbooks/ci-runners.md`), fuera del alcance de código de esta feature.

**L4** (decisión de alcance, 2026-11-05): T2 y T3 del informe anterior que exigen
infraestructura (remote cache de Turbo) o cambio de norma (un workflow de barrido) quedan
**fuera**, por la restricción S3. Se reportan, no se implementan.

**L5** (evidencia, 2026-11-05): el gate Semgrep del pre-push escanea el árbol completo
(31.9 s). Acotarlo al diff del push sería el mayor ahorro local (31.9 s → segundos), pero
estrechar un gate de seguridad es un trade-off de seguridad: queda como **decisión del
director**, no se implementa aquí.

**L6** (corrección, 2026-11-06): L5 afirmaba que «CI ya lo escanea entero en
`security-audit.yml`». **Era falso**: ese workflow corre `pnpm audit`, SBOM y TruffleHog,
no Semgrep. La cobertura del árbol completo la da la GitHub App de Semgrep Cloud Platform
en cada PR (check `semgrep-cloud-platform/scan`, verificado SUCCESS en #1622; el
`.semgrepignore` de la raíz existe por esa integración). El director autorizó acotar el
gate local al diff en el turno siguiente; la corrección del trade-off vive en
`scripts/hooks/semgrep-gate-lib.sh` y `docs/HOOKS-INVENTORY.md`, commit `287ae946`.

**L7** (decisión del director, 2026-11-06): «push y PR, sin merge». PR **#1622** abierto
sobre `main`, 8 commits, todos los checks en verde.
