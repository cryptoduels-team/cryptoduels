# Enterprise review — verification loop (G1-G6)

Cierra el bucle entre `enforce-skills` paso 5 (cómo se prueba) y `enterprise-review`
(quién lo verifica), siguiendo el proceso publicado por el equipo de Claude Code.
Solo documentos y prompts de agente: sin código de producto.

## Specs

S1. **Puerta de evidencia del autor (G1).** *«un Paso 0.0 que consuma la evidencia del
author (comando + salida observada + captura) y bloquee con nombre si falta»*.

S2. **Refutación de hallazgos (G2).** *«para cada finding ≥ HIGH, un refuter read-only
que lea solo la evidencia citada y el archivo, con veredicto `CONFIRMED / REFUTED /
UNKNOWN` y default REFUTED si la cita no se sostiene»*.

S3. **Registro de escapes (G3).** *«un registro con 4 campos por escape — síntoma, causa
raíz, qué lente/agente lo tenía en scope y no lo vio, regla que lo habría atrapado — y
que ese registro sea la fuente de `Paso 3.4`»*.

S4. **Riesgo por consecuencia (G4).** *«extender la regex y, para SUBSTANTIAL, exigir
plan de rollback de producción + SLI a vigilar»*.

S5. **Re-enfoque obligatorio (G5).** *«al entrar en R4, el primer paso no es otra ronda de
fixes, es una nota de re-enfoque (por qué siguen saliendo hallazgos, qué cambia de
estrategia). Y el senior gate de R3 añade "¿el enfoque es correcto?" a sus 9 preguntas.»*

S7. **Skills para resolver.** *«Al igual que enforce-skills, se deben leer las skills que procedan para resolver. Y siempre se aplica de manera transversal las skills de clean-code y ponytail.»*

S6. **Tres números por PR (G6).** *«3 números por PR en el sprint journal (rondas usadas,
findings por severidad, revertidos/escapes posteriores)»*.

## Tasks

| ID | Spec | Cambio | Commit |
|---|---|---|---|
| T1 | S1 | `enterprise-review/SKILL.md` Paso 0.0; `references/verification-loop.md`; `.github/PULL_REQUEST_TEMPLATE.md`; `ship/references/pr-body-template.md` | U1 `f117167d` |
| T2 | S4 | Clasificación por consecuencia en `SKILL.md`; nota de alcance en `references/rollback-protocol.md` | U1 `f117167d` |
| T3 | S2 | `.pi/agents/finding-refuter.md`; Paso 1.2b en `SKILL.md` | U2 `bb10a25e` |
| T4 | S3 | `docs/escaped-defects.md`; Paso 3.4 en `SKILL.md`; índice en `docs/README.md` | U3 `39c8a2de` |
| T5 | S5 | R4 re-enfoque + pregunta de enfoque en el senior gate | U4 `816931cb` |
| T6 | S6 | F.0 con los tres números | U4 `816931cb` |
| T7 | S7 | «Carga de skills para resolver» en `SKILL.md` (clean-code + ponytail siempre) | U6 |

## Verificación

- `node scripts/hooks/check-doc-classes.mjs` — verde (índice y clases coherentes).
- `pnpm validate:skills` — verde: 128 skills, 0 targets muertos, 0 vacíos.
- `pnpm check:token-size` — verde en los tres archivos nuevos.
- `pnpm test:hooks` — 566 tests, 0 fallos.

## Log

L1 (verbatim):

> Me gustaría que revises enterprise-review y luego leas esto: "Claude escribe cerca del
> 90% del código de Claude Code. ¿cómo revisan todo eso antes de mandarlo a producción?
> el equipo publicó su proceso y hay varias cosas para llevarse: (1) la revisión empieza
> antes del PR. le piden al agente que ejecute tests, compile o pruebe la app. tiene que
> mostrar evidencia de que funciona. después, otro subagente revisa los cambios con
> contexto fresco. (2) cada PR pasa por una revisión con IA. varios agentes buscan bugs y
> otros validan los hallazgos para reducir falsos positivos. también corren controles de
> seguridad, tests y checks automáticos. (3) la revisión humana depende del riesgo.
> cambiar un texto requiere menos controles que tocar facturación o el sistema de
> actualizaciones. siempre hay una persona responsable de lo que llega a producción. (4)
> despliegan por etapas y preparan cómo volver atrás. primero prueban internamente, usan
> feature flags y monitorean para detectar errores rápido. (5) cada incidente sirve para
> evaluar al reviewer. guardan los bugs que se le escaparon y comprueban si las
> siguientes versiones logran encontrarlos. también cuentan que un agente programador y
> otro reviewer estuvieron más de 50 rondas corrigiéndose durante una noche (!). tuvieron
> que frenarlos manualmente. ahora, después de 3 rondas, el sistema pide reevaluar el
> enfoque. entre junio y septiembre, + duplicaron los PRs mergeados y la proporción que
> tuvieron que revertir cayó más del 40%. cuando delegás tanto código, una parte enorme
> del trabajo pasa a ser diseñar cómo verificarlo (verification loop)." ¿Crees que
> podemos sacar alguna mejora de aquí? Solo dime sin construir

L2 (verbatim): «Procede con con g1 a g6»

L4 (verbatim): «Ah, otra mejora, por si no está. Al igual que enforce-skills, se deben leer las skills que procedan para resolver. Y siempre se aplica de manera transversal las skills de clean-code y ponytail. Puedes leer enforce-skills para ver cómo está ahí aplicado y llevarlo a enterprise-review»

L3: G1-G6 se definieron en la respuesta previa y se autorizaron con L2; las Specs
reproducen esas definiciones literalmente. Se descartó browser-use como driver de
verificación (categoría distinta: agente no determinista frente a driver reproducible).
