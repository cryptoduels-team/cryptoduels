# Cada corrección es permanente

Un escape repetido ya obliga a un gate. **Todo finding aplicado** —aunque sea la primera vez— pasa
por la misma pregunta antes de cerrar la ronda: *¿qué regla mecánica impide que un agente lo
vuelva a escribir?* Arreglar el archivo corrige el síntoma; la regla corrige la clase. Sin esa
pregunta, la review produce parches que el siguiente agente deshace.

| Si el defecto… | Se convierte en | Dónde |
|---|---|---|
| lo detecta un patrón de sintaxis | regla de Biome en nivel `error` | `biome.json` |
| lo detecta un patrón de texto | entrada `rules.yaml` del área | `.pi/skills/<área>/references/rules.yaml` |
| necesita lógica (varios archivos, JSON, git) | script + su test | `scripts/check-*.mjs` |
| escapó a producción | entrada del registro | `docs/escaped-defects.md` |

**La regla entra en este mismo PR.** Una regla prometida para después es una regla que no
existe; el diff de la review es el único momento en que el defecto está fresco.

**Verificar que dispara**, no solo que existe: escribir la violación real y ver que el lint
lo marca (regla del propio repo en `docs/product/CONVENTIONS.md` §«Cómo se verifica un
cambio de lint»). Una regla que nunca se ha visto fallar es una regla no verificada.

**Si nada puede computarlo** —juicio, diseño, producto, prioridad— no se escribe una regla
en prosa suelta: se propone ADR y se dice por qué es incomputable. La prosa no se recuerda;
un ADR al menos se cita, y el trajectory gate bloquea un `biome-ignore` sin razón declarada.
