# Workflow skills: vendor Pocock's process skills and route them by task type

## Specs

S1. **Vendored library.** Matt Pocock's workflow skills (engineering + productivity) live under
    `.pi/workflow/mattpocock/`, outside `.pi/skills/`, so Pi does not auto-discover them and their
    descriptions cost no always-loaded context. The upstream MIT licence and attribution travel with
    them.

S2. **Mandatory routing.** `enforce-skills` carries a routing table: task type → the workflow skill
    that must be read before work starts. A task that matches a row cannot reach the manifest
    without that skill listed. The table is the single source of truth; the vendored files are
    reference, and where this repo already has an equivalent, the repo's skill wins.

S3. **Anti-rot.** Every path named in the routing table is checked to exist by a test, so a renamed
    or deleted workflow file fails CI instead of silently routing nowhere.

S4. **TDD vocabulary.** `test-driven-development` names the *tautological test* anti-pattern and
    requires the test seams to be agreed before the first test is written.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S1 | inline | |
| T2 | S2 | inline | |
| T3 | S3 | inline | |
| T4 | S4 | inline | |

## Log

L1 (verbatim): "Procede con lo aplicable. Creo que puede ser conveniente también descargar sus skills de forma de trabajo y, en enforce-skills, hacer que esas mismas se deban leer/ejecutar según el tipo de tarea"

L2 (verbatim, previous turn's applicable list): "1. Medir cuánto contexto gastan nuestros 130 skills. 2. Adoptar el nombre 'tautológico'. 3. Su regla de costuras acordadas antes de escribir tests."

L3 (measurement): 128 skills, 54 132 bytes of descriptions = **52,9 KB ≈ 13 533 tokens** loaded on every turn. Pi supports `disable-model-invocation: true` (docs/skills.md:53), so the mechanism is available if this ever needs cutting; our skills are domain reference the model must reach, so hiding them wholesale would be wrong.
