# Diseño — hooks-medio-valor

> SDD design artifact. Generated 2026-06-20.
> Branch: feature/hooks-medio-valor

## Architecture Decisions

### AD-01: file-guard usa pre-edit con matchString

file-guard sigue el patrón exacto de secrets-guard.ts:
- Usa la misma función matchString de lib/patterns.ts
- Misma estructura Rule con pattern (RegExp), action, message, fileFilter opcional
- Misma firma de hook: check(input: HookInput): HookResult
- Misma estrategia: deny on match, allow otherwise

Razón: Consistencia con hooks existentes reduce la curva de aprendizaje y el riesgo de bugs en el patrón de match.

### AD-02: Patrón .agentignore como regex, no como glob

Los patrones de .agentignore (21 líneas, 6 líneas de patrones) se convierten a RegExp compilados en tiempo de carga del módulo:

| Patrón .agentignore | RegExp |
|---|---|
| .env, .env.local, .env.production, .env.staging, .env.*.local | /\.env(\.(local|production|staging|[a-z]+\.local))?$/ |
| contracts/deployments/**/solcInputs/ | /contracts\/deployments\/[^\/]+\/solcInputs\// |
| **/private-key* | /private-key/i |
| **/keystore/ | /keystore/i |
| .opencode/settings.local.json | /\.claude\/settings\.local\.json$/ |
| node_modules/, .next/, dist/, contracts/artifacts/, contracts/cache/ | /(node_modules|\.next|dist|contracts\/artifacts|contracts\/cache)\// |

Razón: No hay shell access desde el plugin. path.match/RegExp es la alternativa más cercana a bash glob matching.

Tradeoff: Regex es menos flexible que glob (no soporta ** anidada arbitrariamente), pero para los 6 patrones de .agentignore, las regex arriba cubren el 100% de casos.

### AD-03: shared-types-change usa path prefix simple

El hook usa filePath.startsWith('packages/shared') para detectar cambios:

    function check(input: HookInput): HookResult {
      const filePath = input.filePath ?? '';
      if (!filePath.startsWith('packages/shared')) return { action: 'allow' };
      if (input.tool === 'bash') return { action: 'allow' };
      return {
        action: 'warn',
        message: 'packages/shared modificado. Verificar consumers: apps/web, apps/worker.',
      };
    }

Razón: Simple, predecible, menos de 40 líneas. No necesita grep ni filesystem access.

Tradeoff: Lista estática de consumers en el mensaje, no detección dinámica. Si aparecen nuevos consumers, se actualiza el mensaje.

### AD-04: inline-eval-guard extiende DESTRUCTIVE_RULES

Se añaden reglas a la array existente DESTRUCTIVE_RULES en destructive-command-guard.ts:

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
12. eval() con contenido dinámico
13. Function() constructor
14. perl -e con unlink
15. perl -e con system
16. bash -c con dd
17. bash -c con mkfs

Razón: Reutiliza el mismo motor de matchString, same hook, same event. Mantiene inline-eval-guard como sub-conjunto de destructive-command-guard.

Tradeoff: DESTRUCTIVE_RULES crecerá de 10 a ~27 reglas. Cada regla debe ser testable individualmente. El archivo no excederá 400 líneas (estimado: ~260 líneas).

### AD-05: Fail-safe crash→allow documentado

El HookRunner ya implementa fail-safe (try/catch → allow). Esto se documenta explícitamente en inline-eval-guard:

    // @fail-safe: hook throws → allow (never blocks editor)
    // This is a deliberate design tradeoff: a crashing hook should never
    // prevent the user from editing files or running commands.

Razón: El plugin es un helper del editor, no un firewall. Si falla, el usuario sigue trabajando.

Contraste con bash original: El bash original era fail-closed (si el script fallaba, el hook deny). TS es fail-open (si el hook falla, allow). Documentar esta diferencia en HOOKS-INVENTORY.md.

## File Structure

### Nuevos archivos

| Archivo | Líneas estimadas | Evento | Acción |
|---|---|---|---|
| hooks/file-guard.ts | ~60 | pre-edit | deny |
| hooks/shared-types-change.ts | ~40 | post-edit | warn |

### Archivos modificados

| Archivo | Cambios | Líneas finales estimadas |
|---|---|---|
| hooks/destructive-command-guard.ts | +17 reglas a DESTRUCTIVE_RULES | ~260 |
| index.ts | +2 imports, +2 registrations | ~118 (actual 114, +4) |
| __tests__/file-guard.test.ts | Nuevo | ~200 |
| __tests__/shared-types-change.test.ts | Nuevo | ~100 |
| __tests__/destructive-command-guard.test.ts | +20 nuevos tests | ~300 (actual 276, +24) |
| __tests__/cross-hook.test.ts | Actualizar conteo: 13→16 | ~90 |

### Total

- Archivos nuevos: 2 hooks + 2 test files = 4
- Archivos modificados: 4 (destructive-command-guard, index, cross-hook test, inline-eval test)
- Líneas totales nuevas: ~400 (2 hooks + tests)
- Líneas modificadas: ~24 (nuevas reglas) + 4 (imports)
- Tests nuevos: ~320 (200 + 100 + 24)
- Tests existentes: 179
- Tests totales después: ~499

## Test Strategy

### file-guard.test.ts

Direct invocation pattern (como secrets-guard.test.ts):

    describe('file-guard')
      it('allows safe file edit')
      it('allows empty filePath')
      it('allows empty content')
      // Deny — .env patterns
      it('denies .env.local')
      it('denies .env.production')
      it('denies .env.staging')
      it('denies .env.development.local')
      // Deny — deployment paths
      it('denies solcInputs path')
      // Deny — sensitive files
      it('denies private-key path')
      it('denies keystore path')
      it('denies settings.local.json')
      // Deny — build/cache dirs
      it('denies node_modules')
      it('denies .next')
      it('denies dist')
      it('denies contracts/artifacts')
      it('denies contracts/cache')
      // Edge cases
      it('denies .env with private key')
      it('denies .next/cache/hot-reload.json')
      it('denies dist/bundle.js')
      it('denies contracts/cache/solidity-files-cache.json')

### shared-types-change.test.ts

    describe('shared-types-change')
      it('warns on packages/shared/types/duel.ts edit')
      it('warns on packages/shared/lib/matchmaking.ts edit')
      it('warns on packages/shared/schema/duel.ts edit')
      it('allows apps/web/src/components/DuelTable.tsx')
      it('allows apps/worker/src/matchmaking/queue.ts')
      it('allows bash commands')
      it('allows empty filePath')

### destructive-command-guard.test.ts (extension)

    describe('destructive-command-guard — inline eval extension')
      it('denies bash -c with rm -rf')
      it('denies dash -c with dd')
      it('allows bash -c with echo')
      it('denies node -e with rmdirSync')
      it('denies node -e with unlinkSync')
      it('denies node -e with renameSync')
      it('denies node -e with writeFileSync and .env')
      it('allows node -e with console.log')
      it('denies python -c with os.unlink')
      it('denies python -c with os.system')
      it('denies python -c with os.popen')
      it('denies python -c with pathlib.unlink')
      it('allows python -c with print')
      it('denies ruby -e with File::Path.rmtree')
      it('denies perl -e with unlink')
      it('denies perl -e with system')
      it('denies node -e with eval dynamic')
      it('denies node -e with Function constructor')

## Hook Ordering

### preEditHooks (orden actual + file-guard)

1. secrets-guard (deny) — secrets en contenido
2. solidity-guard (deny) — Solidity security
3. file-guard (deny) — .agentignore protection (NUEVO)

### postEditHooks (orden actual + shared-types-change)

1. code-hygiene (warn)
2. solidity-guard (warn)
3. design-tokens (warn)
4. format-on-save (allow)
5. auto-test-runner (allow)
6. dependency-watch (warn)
7. shared-types-change (warn) NUEVO

### preBashHooks (orden actual, inline-eval extendido dentro del mismo hook)

1. destructive-command-guard (deny) — incluye inline-eval extendido
2. git-conventions-guard (deny)
3. commit-quality (deny)
