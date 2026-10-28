# Design master → real Pen design system

Feature: `design-master-system-refactor`. Branch: `design/master-system-refactor`.
Scope: only `design/`. No file under `apps/`, `packages/` or `contracts/` changes.

## Specs

S1 — Request (verbatim, 2026-10-28): «ahora vamos con una tarea concreta que merece su
propia rama por si tenemos que retroceder en caso de gravedad: refactorizar todo el diseño
de CryptoDuels. Puedes usar Pen CLI/MCP, que lo tenemos. En la carpeta design tienes el
archivo master con todo el diseño. Aplícalo correctamente usando Pen. Te recomiendo leer
los docs de pen.dev para más información sobre cómo proceder»

S2 — Alcance decidido por el director: el trabajo es el documento `.pen`, no la app. «El
master pasa a ser un design system real: variables usadas de verdad, componentes con
ref/descendants/slots y temas día/noche.» `apps/web` no se toca en esta rama.

S3 — Git decidido por el director: «Sí: trackear design/*.pen en esta rama», porque la rama
existe para poder retroceder ante una gravedad.

S4 — Pen es la única vía de edición. Nada de reescribir el JSON a mano: ids, `ref` y
`descendants` son estructurales y `design/README.md` advierte que una edición manual rompe
referencias sin error de validación. Vía válida: `pen interactive` headless con `execute()`,
o el MCP `pen` si la app de escritorio está conectada.

S5 — Los docs de pen.dev mandan sobre cualquier creencia: orden de lectura aplicado
`read_skill()` → `pen-schema.md` → `execute.md` → `guide/components.md` →
`guide/design-system.md`.

S6 — La entrega textual sigue siendo `design/HANDOFF-v2.md`: es lo que lee un revisor. Si
un token, un componente o una regla cambia, el handoff lo refleja en el mismo commit.

S7 — Defectos medidos que esta rama cierra (cifras de `audit.mjs`, 3.458 nodos sin el
archivo v1):
  a. **0 instancias de componente.** Existen 7 `reusable` en `DS2 — Componentes` (622
     nodos) y las 19 pantallas reconstruyen la misma UI a mano.
  b. **Sin eje de temas.** `themes` no está definido; día y noche se duplican por valor.
  c. **88 hex hardcodeados** que ya son un token declarado (`#0B0F0D` x37 → `$ink-900`,
     `#141A17` x32 → `$ink-800`, …).
  d. **22 fuentes literales** (`Geist Mono` x12, `Archivo` x5, `Geist` x5) que ya tienen
     variable `$font-*`.
  e. **La escala de radios no cubre el uso real**: `cornerRadius: 1` x63, `4` x26, `2` x18,
     `3` x17 frente a `$r-sm/md/lg/xl/pill` = 6/10/16/24/999.

S8 — Bloqueo conocido y no negociable en prosa: `design/cryptoduels-master.pen` pesa
1.962.107 bytes y 52.407 líneas. El gate pre-commit de tokens
(`scripts/hooks/check-staged-token-size.mjs`, límite 20.000 bytes) **no** excluye `*.pen`,
y el gate pre-push F3-G7 (400 LoC diferencial) tampoco. Trackear el archivo sin tocar esos
gates hace imposible el primer commit. Cambiar un gate es un trabajo propio, con su test.

## Tasks

| ID | Spec | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S3, S8 | Copia de seguridad verificada por hash antes de cualquier escritura | done |
| T2 | S8 | Decidir y, si se autoriza, excluir `*.pen` de los dos gates en un work unit propio | pending |
| T3 | S7a, S4 | Instanciar los 7 componentes existentes en las 19 pantallas con `ref` + `descendants` | pending |
| T4 | S7a | Añadir los maestros que faltan en `DS2` (chips de estado/tier, campos, fila de tabla, toast, vacío) | pending |
| T5 | S7b | Eje `themes: { mode: [light, dark] }` y una sola definición de token por clima | pending |
| T6 | S7c, S7d | Sustituir los 88 hex y las 22 fuentes literales por sus variables | pending |
| T7 | S7e | Resolver la escala de radios: decidir si 1/2/3/4 son tokens o errores, y corregir | pending |
| T8 | S6 | Actualizar `design/HANDOFF-v2.md` y `design/README.md` con lo que cambie | pending |
| T9 | S7 | Re-medir con `audit.mjs` y probar que las 5 cifras bajaron a lo esperado | pending |

## Log

L1 (2026-10-28) — Petición original del director: ver S1.

L2 — Respuesta del director al cuestionario de alcance: refactorizar el `.pen` como design
system real; no tocar la app en esta rama.

L3 — Respuesta del director sobre git: trackear `design/*.pen` en esta rama.

L4 — Corrección propia antes de escribir: un primer conteo por regex de shell informó «0
usos de variable». Era falso: el patrón se rompió en el shell. Medición real con
`.tmp/pen/audit.mjs`: las 30 variables se usan, 0 referencias desconocidas. El defecto real
no es la ausencia de variables, es la mezcla (S7c/S7d) y la ausencia de instancias y temas
(S7a/S7b).

L5 — `audit.mjs` se queda en `.tmp/pen/` (ignorado por git). Si la re-medición de T9 debe
sobrevivir a la rama, se mueve a `design/` como herramienta rastreada.