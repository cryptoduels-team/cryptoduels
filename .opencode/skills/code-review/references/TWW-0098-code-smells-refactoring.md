# Mapping code smells to refactoring techniques

**Fuente**: https://www.thoughtworks.com/radar/techniques/mapping-code-smells-to-refactoring-techniques
**Publicada**: 2026-04-15 · Technology Radar Vol 34
**Estado**: Trial

## Concepto clave

Mapear cada code smell a una tecnica de refactoring especifica en lugar de instrucciones genericas. Integrado con linting tools para feedback deterministico.

## Mapeo smell → tecnica

| Code smell | Tecnica de refactorizacion | Dimension |
|-----------|---------------------------|-----------|
| Feature envy |Extract Method → Extract Class | D2 |
| Long parameter list | Replace parameters with object, Split parameter, Preserve whole object | D2 |
| Long method | Extract Method, Extract Method (guard clauses), Decompose conditional | D2 |
| Large class | Extract Class, Extract Subclass, Move Method, Move Field | D2 |
| Data clumps | Extract Class, Introduce record | D2 |
| Duplication | Extract Method, Form template method, Extract class | D2 |
| Feature coupling | Extract Method, Replace method with method object, Extract class | D2 |
| Primitive obsession | Replace primitive with object, Replace data value with object | D2 |
| Dead code | Remove dead code, Remove parameter, Delete method, Delete class | D2 |
| Long comment | Rename variable, Extract method, Extract class | D2 |
| Low cohesion | Move Method, Move Field, Extract method (invariant), Extract class | D2 |
| Inconsistent interface | Rename, Parameterise method | D2 |
| Generic type references | Replace generic type with proper type | D4 |
| Any/unknown by convenience | D4 type guard pattern | D4 |
| State code (boolean flags) | Replace conditionals with state machine | D4 |
| Null handling | Null Object, Optional pattern | D3 |
| Silent fallback | Replace silent default with explicit error, Fail loudly | D3 |
| Deep nesting | Guard clauses, Early return, Extract method | D2 |
| Nested conditionals | Guard clauses, Extract method, Decompose conditional | D2 |
| Exception swatting | Replace silent catch with error handler, Fail loudly | D3 |
| Inappropriate static | Replace static with instance, Extract class | D2 |
| Unhandled exceptions | Fail loudly / Fail closed — zero tolerance | D3 |
| Magic numbers | Replace magic number with constant, Named constant | D2 |

## Referencias externas

- Martin Fowler, "Refactoring" (https://martinfowler.com/books/refactoring.html)
- Code smells y refactorings: https://martinfowler.com/refs/twofaces.html