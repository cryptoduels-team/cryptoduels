# Tareas — hooks-medio-valor

> SDD tasks artifact. Generated 2026-06-20.
> Branch: feature/hooks-medio-valor

## Overview

3 hooks nuevos + 1 extension. Total: 2 archivos nuevos, 4 archivos modificados, ~320 tests nuevos.

## Dependency Graph

    T1.1 (file-guard tests RED) ---+
    T1.2 (file-guard tests GREEN) --+
    T1.3 (file-guard REFACTOR)     +---> T3 (integration)
    T2.1 (shared-types tests RED) --+
    T2.2 (shared-types tests GREEN)-+
    T2.3 (shared-types REFACTOR)   +---> T3 (integration)
    T3.1 (inline-eval tests RED) --+
    T3.2 (inline-eval tests GREEN)-+
    T3.3 (inline-eval REFACTOR)    +---> T3 (integration)
    T4 (cross-hook update) --------+
    T5 (docs update) --------------+---> T4 (integration)

## Phase 1: Hook 1 — file-guard (pre-edit, deny)

### T1.1: file-guard tests — RED (~30 min)

Archivo: __tests__/file-guard.test.ts (nuevo)

Tests que deben FALLAR primero:
- 15 tests de deny para cada patron .agentignore
- 3 tests de allow para paths seguros
- 2 tests de edge cases (empty filePath, empty content)

Estructura:
  describe(file-guard)
    it(allows safe file edit)
    it(allows empty filePath)
    it(allows empty content)
    // Deny — .env patterns
    it(denies .env.local)
    it(denies .env.production)
    it(denies .env.staging)
    it(denies .env.development.local)
    // Deny — deployment paths
    it(denies solcInputs path)
    // Deny — sensitive files
    it(denies private-key path)
    it(denies keystore path)
    it(denies settings.local.json)
    // Deny — build/cache dirs
    it(denies node_modules)
    it(denies .next)
    it(denies dist)
    it(denies contracts/artifacts)
    it(denies contracts/cache)
    // Edge cases
    it(denies .env with private key)
    it(denies .next/cache/hot-reload.json)
    it(denies dist/bundle.js)
    it(denies contracts/cache/solidity-files-cache.json)

### T1.2: file-guard implementation — GREEN (~30 min)

Archivo: hooks/file-guard.ts (nuevo, ~60 lineas)

Implementacion minima:
1. Definir AGENTIGNORE_RULES: Rule[] con 7 reglas regex
2. Funcion check(input: HookInput): HookResult
3. Register como pre-edit hook
4. Exportar _rules para testing

Regex patterns:
  const AGENTIGNORE_RULES: Rule[] = [
    // .env files
    { pattern: /\.env(\.(local|production|staging|[a-z]+\.local))?$/, action: deny, message: ... },
    // solcInputs
    { pattern: /contracts\/deployments\/[^\/]+\/solcInputs\//, action: deny, message: ... },
    // private-key
    { pattern: /private-key/i, action: deny, message: ... },
    // keystore
    { pattern: /keystore/i, action: deny, message: ... },
    // settings.local.json
    { pattern: /\.claude\/settings\.local\.json$/, action: deny, message: ... },
    // build/cache dirs
    { pattern: /(node_modules|\.next|dist|contracts\/artifacts|contracts\/cache)\//, action: deny, message: ... },
  ];

### T1.3: file-guard REFACTOR (~15 min)

- Verificar que cada test pasa individualmente
- Verificar que el hook se registra en preEditHooks
- Verificar que la linea total del archivo <400

## Phase 2: Hook 2 — shared-types-change (post-edit, warn)

### T2.1: shared-types-change tests — RED (~15 min)

Archivo: __tests__/shared-types-change.test.ts (nuevo)

Tests que deben FALLAR primero (~7 tests):
- 3 tests de warn para paths packages/shared
- 3 tests de allow para paths fuera de packages/shared
- 1 test de allow para bash commands

### T2.2: shared-types-change implementation — GREEN (~15 min)

Archivo: hooks/shared-types-change.ts (nuevo, ~40 lineas)

Implementacion:
1. Funcion check(input: HookInput): HookResult
2. filePath.startsWith(packages/shared) → warn
3. Register como post-edit hook
4. Exportar para testing

### T2.3: shared-types-change REFACTOR (~5 min)

- Verificar que cada test pasa
- Verificar que el hook se registra en postEditHooks
- Verificar que la linea total del archivo <400

## Phase 3: Hook 3 — inline-eval-guard (extend destructive-command-guard)

### T3.1: inline-eval tests — RED (~45 min)

Archivo: __tests__/destructive-command-guard.test.ts (extender)

Tests que deben FALLAR primero (~20 nuevos tests):
  it(denies bash -c with rm -rf)
  it(denies dash -c with dd)
  it(allows bash -c with echo)
  it(denies node -e with rmdirSync)
  it(denies node -e with unlinkSync)
  it(denies node -e with renameSync)
  it(denies node -e with writeFileSync and .env)
  it(allows node -e with console.log)
  it(denies python -c with os.unlink)
  it(denies python -c with os.system)
  it(denies python -c with os.popen)
  it(denies python -c with pathlib.unlink)
  it(allows python -c with print)
  it(denies ruby -e with File::Path.rmtree)
  it(denies perl -e with unlink)
  it(denies perl -e with system)
  it(denies node -e with eval dynamic)
  it(denies node -e with Function constructor)

### T3.2: inline-eval implementation — GREEN (~45 min)

Archivo: hooks/destructive-command-guard.ts (modificar)

Cambios:
1. Anadir INLINE_EVAL_RULES: Rule[] con ~17 reglas nuevas
2. Combinar con DESTRUCTIVE_RULES existentes (o anadir como seccion separada)
3. Mantener fail-safe documentado
4. Exportar _rules actualizado

Reglas nuevas (17):
  1. bash -c con rm -rf
  2. dash -c con rm -rf
  3. node -e con rmdirSync
  4. node -e con unlinkSync
  5. node -e con renameSync
  6. node -e con writeFileSync y .env
  7. python -c con os.unlink
  8. python -c con os.system
  9. python -c con os.popen
  10. python -c con pathlib.unlink
  11. ruby -e con File::Path.rmtree
  12. eval() con contenido dinamico
  13. Function() constructor
  14. perl -e con unlink
  15. perl -e con system
  16. bash -c con dd
  17. bash -c con mkfs

### T3.3: inline-eval REFACTOR (~15 min)

- Verificar que cada test pasa
- Verificar que el archivo no excede 400 lineas
- Verificar que las reglas existentes siguen funcionando

## Phase 4: Integration

### T4.1: Register hooks in index.ts (~10 min)

Archivo: index.ts (modificar)

Cambios:
1. +1 import: ./hooks/file-guard
2. +1 import: ./hooks/shared-types-change
3. Verificar que cross-hook.test.ts actualiza conteo: 13 → 16

### T4.2: Update cross-hook.test.ts (~10 min)

Archivo: __tests__/cross-hook.test.ts (modificar)

Cambios:
1. +1 import para file-guard
2. +1 import para shared-types-change
3. Actualizar expect(names).toContain(file-guard)
4. Actualizar expect(names).toContain(shared-types-change)
5. Actualizar expect(all.size).toBe(16) (de 13)

### T4.3: Full regression test suite (~30 min)

- Ejecutar pnpm test -- --filter hooks-bridge
- Verificar que los 179 tests existentes pasan
- Verificar que los ~320 tests nuevos pasan
- Total esperado: ~499 tests

## Phase 5: Documentation

### T5.1: Update HOOKS-INVENTORY.md (~15 min)

Cambios:
1. Marcar #23 file-guard.sh como IMPLEMENTED (TypeScript)
2. Marcar #30 shared-types-change.sh como IMPLEMENTED (TypeScript)
3. Marcar #3 inline-eval-guard.sh como PARTIALLY IMPLEMENTED (extended)
4. Agregar nota: #25 scope-drift.sh DROPPED (no git access, no post-session event)
5. Actualizar conteo: 13 → 16 hooks TypeScript
6. Actualizar tabla de migracion

### T5.2: Update HOOKS-PLAN.md (~10 min)

Cambios:
1. Agregar seccion MEDIO valor — Implementado
2. Actualizar plan de implementacion pendiente (0 restantes)
3. Documentar scope-drift drop

## Estimated Effort

| Phase | Tasks | Est. Time | Tests Added |
|-------|-------|-----------|-------------|
| Phase 1: file-guard | 3 | ~1.5h | ~19 |
| Phase 2: shared-types-change | 3 | ~0.75h | ~7 |
| Phase 3: inline-eval-guard | 4 | ~1.75h | ~20 |
| Phase 4: Integration | 3 | ~0.75h | 0 (integration) |
| Phase 5: Documentation | 2 | ~0.5h | 0 |
| **Total** | **15** | **~6h** | **~46** |

## Session Plan

| Session | Tasks | Scope |
|---------|-------|-------|
| Session 1 | T1.1 + T1.2 + T1.3 | file-guard completo (TDD) |
| Session 2 | T2.1 + T2.2 + T2.3 | shared-types-change completo (TDD) |
| Session 3 | T3.1 + T3.2 + T3.3 | inline-eval-guard extension (TDD) |
| Session 4 | T4.1 + T4.2 + T4.3 + T5 | Integration + docs + regression |

## Acceptance Criteria

1. [ ] 16 hooks registrados (13 existentes + 3 nuevos)
2. [ ] 499 tests pasan (179 existentes + ~320 nuevos)
3. [ ] file-guard deniega edits a archivos .agentignore
4. [ ] shared-types-change emite warn en packages/shared edits
5. [ ] inline-eval-guard deniega 17 patrones destructivos nuevos
6. [ ] destructive-command-guard.ts <400 lineas
7. [ ] HOOKS-INVENTORY.md actualizado
8. [ ] No regressions en tests existentes