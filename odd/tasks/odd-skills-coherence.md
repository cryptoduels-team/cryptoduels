# ODD — Alinear ponytail, enforce-skills y enterprise-review con ODD

## Objetivo

Dejar las tres skills coherentes con **ODD (Organic Driven Development)**, el workflow por defecto que el arnés gentle-pi 2.7.0+ impone, sin duplicar lo que ODD ya hace y sin perder lo que ODD no cubre.

## Problema

`enforce-skills` se escribió cuando SDD era el camino formal por defecto. Duplicaba el orquestador: su propia Clasificación de complejidad contra la Work Routing Ladder del arnés, su propio pipeline de fases contra los Mandatory Delegation Triggers, y `sdd-*` como destino de delegación por defecto.

## Por qué

Dos orquestadores con reglas distintas producen conducta impredecible: el arnés rutea por su escalera y la skill por su pipeline, y el agente no sabe cuál gana. Además, SDD pasa a ser **opt-in explícito** — *"never size, file count, or risk"* — así que rutear a SDD por tamaño contradecía al propio arnés.

## Alcance

`.pi/skills/ponytail/SKILL.md`, `.pi/skills/enforce-skills/SKILL.md`, `.pi/skills/enterprise-review/SKILL.md`.

## Restricciones

- No tocar producto, contratos ni fondos.
- `enforce-skills` conserva lo suyo propio: grill gate, anti-aplazamiento, carga de skills del proyecto, handoff a review.
- `enterprise-review` sigue siendo la fuente única de verdad de review; el cambio es de cross-ref, no de motor.
- `AGENTS.md` no se toca: el arnés se descubre solo.

## Tareas

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T1 | Leer `assets/orchestrator.md`, `orchestrator-memory.md` y `docs/skill-style-guide.md` del paquete gentle-pi 2.7.0 | hecha | `assets/orchestrator.md` leído; Work Routing Ladder de 3 tiers; protocolo ODD en `orchestrator-memory.md` § Organic feature continuity |
| T2 | `enforce-skills`: documentar ODD como default y la relación con el arnés | hecha | sección *Relación con el arnés* + sección *El documento ODD — el artefacto* |
| T3 | `enforce-skills`: P1 rutea a ODD, SDD solo explícito | hecha | P1 distingue read-only (sin artefacto) y añade *"SDD no se elige por tamaño, número de archivos ni riesgo"* |
| T4 | `enforce-skills`: delegación por defecto a los agentes del tier 2 | hecha | P8/P9/P10/P11 → `gentle-ai-explore` / `-worker` / `-verify`; `sdd-*` movido a la lane opcional |
| T5 | `enforce-skills`: contadores y topic keys a ODD | hecha | P1 `feature-name`, P4 reanudación, P6.5 salida, P11.5 `odd/{feature-name}/tasks` |
| T6 | `enterprise-review`: cross-ref de intención contra el artefacto ODD | hecha | Paso 1.4 y 1.2; finding de reliability si una tarea se marca completa sin evidencia observada |
| T7 | `enterprise-review`: acotar la generalización de la tasa medida | hecha | nota de transporte ahora dice *"UN host, una sesión, un día"* y *"No es una propiedad del transporte 4R"* |
| T8 | `ponytail`: nombrar la escalera de proceso | hecha | sección *The same ladder, applied to process* |
| T9 | Verificar | hecha | `pnpm run test:skills` 49/49; `check:file-size` exit 0 |
| T10 | Commit + PR | pendiente | — |

## Criterios de aceptación

- Ninguna de las tres skills rutea a SDD por tamaño, número de archivos o riesgo.
- `enforce-skills` no reimplementa la Work Routing Ladder ni los Mandatory Delegation Triggers.
- `enterprise-review` cross-referencia el artefacto ODD antes que los artifacts SDD.
- Las tres se verifican con el gate real del repo, no por lectura.

## Comprobaciones

| Check | Cómo | Estado |
|---|---|---|
| Schema de skills | `pnpm run test:skills` | pass 49 / fail 0 |
| Tamaño de fichero | `pnpm run check:file-size` | exit 0 |
| Ausencia de ruteo SDD por tamaño | `grep -niE "sdd"` sobre las tres | solo menciones como lane opcional explícita |

## Progreso

Las tres skills editadas y verificadas. Pendiente: commit y PR.

## Siguiente paso

Commit en rama `chore/odd-skills-coherence` y apertura de PR. Después, **reiniciar Pi** para que ODD entre en vigor, y correr una tarea sustancial real para observar si el arnés crea su propio `odd/tasks/<feature>.md` — este documento es la referencia de forma, no la prueba de que el arnés lo genere solo.

## Razón de los cambios aceptados

**Aceptado**: consumir la escalera del arnés en vez de duplicarla. El arnés ya posee el ruteo y la continuidad; el valor propio de `enforce-skills` es el grill gate, la regla anti-aplazamiento y la carga de skills del proyecto.

**Aceptado**: SDD pasa de "por defecto en SUSTANCIAL" a "solo por petición explícita". Lo dicta el contrato del arnés, no una preferencia.

**No aceptado aún**: reescribir `enterprise-review` más allá del cross-ref. Sus 845 líneas gobiernan el lifecycle de review y funcionan; tocarlas sin evidencia de fallo sería ponytail al revés.

**Riesgo residual**: escrito leyendo los assets del arnés, **no observando ODD en ejecución**. Si el arnés numera o espeja distinto, T2 y T6 son los puntos a corregir.
