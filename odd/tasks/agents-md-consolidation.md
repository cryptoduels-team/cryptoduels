# agents-md-consolidation — un solo AGENTS.md curado, sin generador

> Estado: **done** — rama `chore/agents-md-consolidation`, commits `40a53fc0`, `e1568f97`, `0a234b86`
> Creado: 2026-10-27
> Trigger: el `AGENTS.md` raíz era 79% generado por `skill-sync` (179 de 226 líneas),
> ~6.100 tokens por sesión, duplicando lo que Pi ya inyecta, y los 4 `AGENTS.md`
> anidados no se cargaban nunca desde la raíz.

## Specs

S1 — Un solo archivo de contexto, curado a mano.
> "Borra todos los AGENTS.md y solo deja el de la raíz, con la propuesta que hiciste"

S2 — Nada generado dentro del archivo; `skill-sync` deja de escribirlo.
> "Retirarlo: AGENTS.md curado a mano"

S3 — Idioma del archivo raíz: español.
> "Español (como hoy)"

S4 — Sin gate de tamaño; la disciplina queda en revisión humana.
> "No, confío en la revisión humana"

S5 — Borrar los 4 anidados; su contenido no-inferible sobrevive en el raíz o en su fuente real.

S6 — Ninguna referencia viva a `apps/web/AGENTS.md`, `apps/worker/AGENTS.md`,
`contracts/AGENTS.md`, `packages/shared/AGENTS.md` ni a
`.pi/skills/skill-sync/assets/sync.mjs`.

## Tasks

| ID | Spec | Tarea | Commit |
|----|------|-------|--------|
| T1 | S1,S5 | Reescribir `AGENTS.md` raíz (curado, español, sin tablas) y borrar los 4 anidados | `40a53fc0` |
| T2 | S2 | Retirar `skill-sync` como escritor: borrar `assets/sync.mjs`, recortar `SKILL.md`, retirar el paso de CI | `e1568f97` |
| T3 | S6 | Barrer referencias: `.pi/automations/*`, `docs/*`, `contracts/scripts/*`, `rules.yaml` de skills | `40a53fc0` |
| T4 | S5,S6 | Verificar: `validate:skills`, `test:skills`, `check-rules`, biome, grep de rutas muertas | `0a234b86` |

## Log

L1 (verbatim, 2026-10-27):
> "Quiero que procedamos a revisar nuestras normas y la parte más automatizada en nuestro desarrollo. Primeramente: AGENTS.md. Tenemos varios en el proyecto. Creo que nuestro AGENTS.md se ve influenciado por nuestro "skill-sync". Te recomiendo que investigues el repo del cual viene (creo que gentle-shell, gentle-ai o similar), investigues si hay alguna alternativa para ese skill-sync y poder usar nuestro AGENTS.md correctamente, y que luego hagas una investigación exhaustiva en la web sobre cómo hacer uno correctamente, nivel ingeniero y vibecoding. Antiguamente se pensaba que había que acumular con cientos de líneas el AGENTS.md, pero el tiempo ha demostrado que más contenido no es mejor, así que te recomiendo verificar distintas fuentes, ejemplos, DATOS, demostraciones expuestas en distintos foros y blogs, etc. Y me des tu resultado para intentar construir el AGENTS.md definitivo"

L2 — Decisiones del director (2026-10-27): retirar `skill-sync` como escritor;
borrar todos los `AGENTS.md` salvo el raíz; español; sin gate de tamaño.

L3 — Evidencia de la investigación (2026-10-27):
- `skill-sync` no viene de gentle-pi/gentle-ai (grep 0 resultados): es local del proyecto.
  La alternativa upstream ya instalada es `gentle-pi/extensions/skill-registry.ts` → `.atl/skill-registry.md`.
- Pi inyecta nombre+descripción+ruta de cada skill en el system prompt (`docs/skills.md`),
  así que las tablas duplicaban información ya presente, truncada.
- Pi carga contexto SOLO desde `<agent-dir>` + cwd + sus ancestros
  (`dist/core/resource-loader.js:116`, `loadProjectContextFiles`): los anidados no se leían.
- ETH Zurich/LogicStar (arXiv 2602.11988): archivos generados por LLM −3% de éxito y +20% de coste.
- McMillan (arXiv 2605.10039): 1.650 sesiones; longitud, posición, anidado y contradicción sin efecto;
  presencia del archivo 0/524 → 67.7%.
L4 — Verificación (2026-10-27):
- `pnpm run validate:skills` → `OK — skills layer is consistent.`
- `node scripts/skills/check-rules.mjs` → `OK — every retargeted rule matches its target.`
- `pnpm run test:skills` → 86 pass, 0 fail.
- `pnpm exec biome check contracts/scripts skills/update-skills.mjs` → exit 0.
- grep de rutas muertas (`apps/web|apps/worker|contracts|packages/shared` AGENTS.md,
  `skill-sync/assets`) → 0 resultados fuera de `.tmp/`, `odd/` y `openspec/` (histórico).
- AGENTS.md raíz: 64 líneas, 4.009 caracteres, ~1.114 tokens (antes: 226 líneas, 21.990
  caracteres, ~6.100 tokens). −82% de coste por sesión.
- No ejecutado: `pnpm ci:local` completo (incluye slither, forge, coverage y load). El
  cambio no toca lógica de aplicación; los gates de la capa de skills y el pre-commit
  (GGA + TruffleHog + Railway IaC + doc-classifier) sí corrieron y pasan.
