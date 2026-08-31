# Shared Package — Types and Constants Only

## Constraints

- Solo tipos, constantes, schemas de validacion transversal (zod) y state machines compartidas (xstate) usadas por varias apps.
- NEVER logica de negocio de dominio ni dependencias que solo sirva a una app.
- Exportar tipos con `type` keyword explicito.

## Skills

Las skills transversales (clean-code, testing-patterns, data-validation-patterns, money-decimal-handling, etc.) estan en el AGENTS.md raíz bajo "Skills — Shared".
