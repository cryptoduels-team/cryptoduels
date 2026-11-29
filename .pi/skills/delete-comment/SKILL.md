---
name: delete-comment
version: "1.0.0"
verified: 2026-11-29
description: >-
  Protocol /delete-comment: audita los comentarios de código de un área,
  los clasifica en 4 categorías (tautología, excusa, desactualizado,
  registro de decisión), aplicando la acción correcto a cada uno. El gate
  `check-comments` congela la densidad: nuevos comentarios de prosa bloquean
  el push salvo baseline explícita. Usar como /delete-comment <área>.
trigger: "delete-comment, comment audit, revisar comentarios, limpiar comentarios, comment budget, comment gate"
scope: shared
auto_invoke: false
---

# /delete-comment — auditoría de comentarios de código

> Origen del protocolo: decisión del director (2026-11-29), inspirada en la
> práctica emergente "delete your code comments" (agent-harness-construction).
> Verificado contra el estado real del repo en el primer run (rama
> `chore/comment-audit`): el corpus de producción resultó ~90 % registro de
> decisión, 0 excusas puras.

## El presupuesto (el hallazgo central)

Los comentarios **no son un recurso ilimitado**: son un presupuesto. El repo
arranca con el que tiene. El gate `scripts/check-comments.mjs` (corre en
pre-push) hace ese presupuesto permanente:

- Un fichero de producción **no puede ganar líneas `//` de prosa** por encima
  de su baseline (merge-base con origin/main).
- Quitar comentarios siempre está permitido: el presupuesto solo puede bajar.
- Las directivas de tooling no cuentan como prosa: `biome-ignore`,
  `eslint-disable`, `Stryker disable/restore`, `@ts-ignore`/`@ts-expect-error`,
  `shortcut:` (marcador de deuda de ponytail).
- Exentos: tests, `__tests__/`, `.d.ts`, `generated/`, JSDoc público
  (`/** */` con `@param`/`@returns`) en
  exports, y markdown cualquiera. Las exenciones canónicas viven en
  `EXEMPT` y `DIRECTIVE_RE` de `scripts/check-comments.mjs` — esta skill
  apunta, no duplica.

Si de verdad necesitas un comentario nuevo y es un registro de decisión, es
legítimo: sube la baseline de ese fichero en
`scripts/check-comments-baseline.json` con su entrada `{ max, why }` — la
justificación es el campo `why` de la propia entrada, y el gate falla una
entrada sin ella. Un override sin porqué es una excusa disfrazada.

## Las 4 categorías (clasificación exacta)

| Categoría | Cómo se reconoce | Acción |
|---|---|---|
| **Tautología** | Repite lo que la línea de código siguiente ya dice (`// Set the flag`, `// Import hooks`, `// Return result`, headers de sección vacíos como `// Derived state`) | **Borrar** |
| **Excusa** | Justifica una chapuza: "por ahora así", "hack", "no tocar esto", "porque el compilador se queja", disfraza un bug de feature, preserva código muerto | **Borrar + issue** del fix de fondo (la excusa es la deuda, no el arreglo) |
| **Desactualizado** | Menciona funciones, variables o comportamiento que ya no existen ("usa X" cuando X fue removido) | **Borrar** |
| **Registro de decisión** | Explica un porqué no evidente: trade-offs, invariantes de seguridad (fondos, permisos), lógica de negocio, referencias a ADR/docs/revisiones | **Conservar**; si la decisión de fondo merece un ADR y no existe, moverla a un ADR nuevo y dejar en el código solo el puntero (`// ver ADR-00NN`) |

Solo hay cuatro categorías. Si un comentario no encaja, es tautología o
registro de decisión por descarte — decide leyendo si quemarías algo
irrestituible al borrarlo.

## Fuera de alcance (no auditar)

Tests (`*.test.*`, `*.spec.*`, test-support) — la skill `writing-tests`
los permite y fomenta. NatSpec en `.sol` y JSDoc público de paquetes.
Directivas de tooling y `shortcut:` (eso es el ledger de deuda de
ponytail, se lista con /ponytail-debt, no se borra aquí).

## Proceso gradual (así corre en cada iteración)

1. **Inventario**: ficheros del área con más densidad `//` (rg | wc -l por
   fichero, producción sin tests).
2. **Barrido de marcadores de excusa/desactualización** (hack, workaround,
   por ahora, no tocar, deprecated, ya no, fixme) — en este repo el primer
   barrido dio cero; espera lo mismo y desconfía si sale algo.
3. **Lectura 1 a 1** de los comentarios de los ficheros top de densidad, con
   contexto ±1 línea. Clasifica y aplica la acción en el mismo pase.
4. **Verifica**: suite del área tocada verde + `pnpm check:comments` = 0.
5. **Registra**: en el resumen, cuántas líneas por categoría y qué issues
   de fondo abrió (si los hay).

Nunca lo intentes al revés: clasificar desde el diff de un PR ajeno
pierde el contexto y convierte registros de decisión en excusas.

## Salidas permanentes (permanencia ladder — AGENTS.md)

- **Rediseño** (cuando aplique): si la excusa venía de un defecto de diseño,
  el fix de fondo va PRIMERO y el comentario se borra con él.
- **Gate**: `scripts/check-comments.mjs` + `pnpm check:comments` + test
  `pnpm test:comments` — es la salida que este repo ya tiene para que el
  proceso no dependa de memoria del agente.
- **Regla escrita**: esta skill. La fuente de estilo sigue siendo
  `clean-code` (§ "comentar solo el POR QUÉ"): esta skill no la reemplaza,
  la hace cumplir.
