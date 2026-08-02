# Proposal: daily-review-2026-08-01

## Intent

Corregir 7 hallazgos del Daily Review #908 en dos dominios independientes:

1. **hooks-bridge tooling** (4 cambios): endurecer seguridad del guard run-loop (fail-closed para security guards), fijar regex de npm publish, mejorar deteccion XSS de innerHTML, y sincronizar lookbehind de git push.
2. **backend worker matchmaking** (3 cambios): tipar `DuelEntry.partner` como `0x${string}`, añadir log-warn para tier desconocido, y documentar invariante gameType.

## Scope

### Incluido

- **Hooks 1 — `hook-runner.ts` fail-closed**: En `runHooks()`,检查 `config.isSecurityGuard` en catch block — devolver `deny` para security guards, mantener `allow` para no-security hooks.
- **Hooks 2 — `destructive-command-guard.ts`**: Cambiar regex npm publish a `/^npm\s+publish\b(?!\s+--dry-run\b)/` y action a `deny`.
- **Hooks 3 — `secrets-guard.ts`**: Strengthen innerHTML regex para catching `innerHTML = fn()` pattern.
- **Hooks 4 — `git-conventions-guard.ts`**: Sincronizar lookbehind con `destructive-command-guard`: `(?:(?<=origin\/)|(?<![\w/]))`.
- **Worker 5 — `DuelEntry.partner`**: `string` → `` `0x${string}` `` en `interfaces.ts:42`.
- **Worker 6 — `waitingTime-helpers.ts`**: `logger.warn('waiting-time-unknown-tier', { tierId })` antes del fallback 1.
- **Worker 7 — `interfaces.ts` JSDoc**: Añadir comentario de invariante `gameType: undefined` como convention para instant-mode.

### No incluido

- Marcar hooks existentes con `isSecurityGuard: true` — eso es un follow-up post-proposal (los hooks individuales se marcan después de que el runner soporte el flag).
- Tests nuevos para los regex changes — se cubren con existing guard tests que se actualizaran.

## Capabilities

### Modified Capabilities
- `security-guards`: `isSecurityGuard` ya wire en runner; ahora fail-closed.
- `destructive-command-detector`: npm publish regex ampliada a deny, incluir scoped y --tag patterns.
- `xss-detection`: innerHTML regex ampliada a function-call patterns.
- `git-convention-checker`: lookbehind sincronizado con destructive-command-guard.
- `matchmaking-contracts`: tipado de `partner` y JSDoc del invariante gameType.
- `tier-observability`: logger.warn en tier desconocido.

## Approach

Changes son mínimos (~35-40 lines across 7 files):

1. `hook-runner.ts` catch block: `if (config.isSecurityGuard) return { action: 'deny', message: ... }`
2. `destructive-command-guard.ts`: un regex y cambiar action a `deny`
3. `secrets-guard.ts`: regex innerHTML mas general
4. `git-conventions-guard.ts`: lookbehind alternation
5. `interfaces.ts:42`: type narrow partner
6. `waitingTime-helpers.ts`: 3 lineas logger.warn
7. `interfaces.ts` JSDoc: comentario gameType invariant

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `.opencode/plugins/hooks-bridge/lib/hook-runner.ts` | Modified | Wire isSecurityGuard → fail-closed |
| `.opencode/plugins/hooks-bridge/hooks/destructive-command-guard.ts` | Modified | npm publish regex + deny |
| `.opencode/plugins/hooks-bridge/hooks/secrets-guard.ts` | Modified | innerHTML regex strengthen |
| `.opencode/plugins/hooks-bridge/hooks/git-conventions-guard.ts` | Modified | lookbehind sync |
| `apps/worker/src/infra/interfaces.ts` | Modified | DuelEntry.partner type + gameType JSDoc |
| `apps/worker/src/matchmaking/waitingTime-helpers.ts` | Modified | Unknown tier warning |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| npm publish `deny` rompe builds existentes que usan publish | Bajo | Ya era `warn` — los publishes existentes ya se permitian con warning. Ahora se bloquean, lo cual es el comportamiento esperado. |
| innerHTML regex catch false positives | Bajo | Regex ya detectaba `innerHTML = var`; la extension a `fn()` es conservative — call patterns son inherentemente peligrosos. |
| fail-closed rompe hooks de terceros | Bajo | Solo afecta hooks marcados `isSecurityGuard: true`; hooks existentes sin el flag mantienen fail-safe. El flag es opt-in. |
| `DuelEntry.partner` type breaks existing test | Bajo | `dual-entry-partner-type.test.ts` usa `string` literal — se actualiza a `0x${string}`. Todos los callers ya normalizan con `normalizeAddress()`. |
| Unknown tier warning spams si hay config broken | Bajo | Solo una vez por tier desconocido; el fallback seguro (1) se mantiene. |

## Rollback Plan

- Cada change es independiente y revertible via PR revert o cherry-pick.
- El rolback de `hook-runner.ts` es revertir el catch block a `{ action: 'allow' }` original.
- El rolback de `destructive-command-guard.ts` es volver a regex anterior + `warn`.
- Los type/logging changes son 0-impact revert (no breaking).

## Success Criteria

- [ ] `runHooks()` devuelve `deny` cuando un security guard (isSecurityGuard=true) throw exception
- [ ] `npm publish --tag beta` y `npm publish @scope/pkg` son `deny` via regex
- [ ] `innerHTML = getValue()` es detectado por secrets-guard
- [ ] `git push origin/main` es bloqueado por git-conventions-guard (consistency)
- [ ] `DuelEntry.partner` es tipado como `0x${string}` en TypeScript
- [ ] Unknown tier en waitingTime-helpers emite `logger.warn` con `waiting-time-unknown-tier`
- [ ] Type-check (`pnpm typecheck`) pasa sin errores