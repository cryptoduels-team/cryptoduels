# Propuesta — hooks-medio-valor

> SDD proposal artifact. Generated 2026-06-20.
> Branch: feature/hooks-medio-valor

## Intent

Implementar 3 hooks TypeScript-native para el plugin hooks-bridge que cubren gaps restantes del sistema de hooks original (.opencode/hooks/):

1. **file-guard**: Proteger archivos sensibles definidos en .agentignore contra ediciones/escrituras
2. **shared-types-change**: Alertar cuando se modifican archivos en packages/shared
3. **inline-eval-guard**: Extender destructive-command-guard con 17 patrones destructivos faltantes

Estos hooks completan la migración bash→TypeScript del sistema de hooks, elevando el total de 13 a 16 hooks.

## Scope

### Incluido

- **Hook 1: file-guard** — Nuevo archivo hooks/file-guard.ts (~60 líneas)
  - Evento: pre-edit
  - Acción: deny en match con patrón .agentignore
  - 7 reglas de patrón derivadas de .agentignore (21 líneas en repo root)
  - Path matching con path.normalize para Windows

- **Hook 2: shared-types-change** — Nuevo archivo hooks/shared-types-change.ts (~40 líneas)
  - Evento: post-edit
  - Acción: warn (siempre allow, nunca bloquea)
  - Verificación: filePath.startsWith('packages/shared')
  - Mensaje genérico de advertencia

- **Hook 3: inline-eval-guard** — Extensión de hooks/destructive-command-guard.ts
  - Evento: pre-bash (mismo hook existente)
  - Acción: deny (nuevas reglas)
  - Añadir ~17 reglas nuevas a DESTRUCTIVE_RULES
  - Cobertura de bash -c, dash -c, rmdirSync, unlinkSync, os.system, eval(), Function(), perl -e

### No incluido (explicitamente descartado)

- **scope-drift (#25)**: Comparar archivos planeados vs. cambiados. Descartado porque:
  - El plugin no tiene acceso al sistema de archivos git para leer diffs
  - No hay evento post-session disponible en OpenCode
  - No hay manera de leer el plan SDD desde el plugin
  - El valor es bajo comparado con el esfuerzo de integración

- **pre-read event**: No disponible en OpenCode. file-guard solo protege writes/edits, no reads.

- **CI scripts**: No es responsabilidad del plugin hooks-bridge.

## Approach

### file-guard

`
Módulo file-guard.ts:
  1. Definir AGENTIGNORE_RULES: Rule[] con 7 reglas regex
  2. Cada regla: pattern (RegExp), action: deny, message (descriptivo)
  3. Función check(input):
     - Si !input.filePath → allow
     - Si !input.content → allow
     - matchString(input.content, AGENTIGNORE_RULES, input.filePath)
     - Si match → deny con mensaje
     - Si no match → allow
  4. Register como pre-edit hook
`

Patrón .agentignore → regex:
- .env, .env.local, .env.production, .env.staging, .env.*.local → /\.env(\.(local|production|staging|[a-z]+\.local))?$/
- contracts/deployments/**/solcInputs/ → /contracts\/deployments\/[^\/]+\/solcInputs\//
- **/private-key* → /private-key/
- **/keystore/ → /keystore/
- .opencode/settings.local.json → /\.claude\/settings\.local\.json/
- 
ode_modules/, .next/, dist/, contracts/artifacts/, contracts/cache/ → /\/(node_modules|\.next|dist|contracts\/artifacts|contracts\/cache)\//

### shared-types-change

`
Módulo shared-types-change.ts:
  1. Función check(input):
     - Si !input.filePath → allow
     - Si !input.filePath.startsWith('packages/shared') → allow
     - Si input.tool === 'bash' → allow (no aplica)
     - Si match → { action: 'warn', message: 'packages/shared modificado...' }
  2. Register como post-edit hook
`

### inline-eval-guard

`
Extensión de destructive-command-guard.ts:
  1. Añadir secciones a DESTRUCTIVE_RULES:
     - bash -c / dash -c con operaciones destructivas
     - rmdirSync, unlinkSync, renameSync en node -e
     - writeFileSync con .env en node -e
     - os.unlink, os.system, os.popen en python -c
     - pathlib.*.unlink en python -c
     - File::Path.*rmtree en ruby -e
     - eval() con contenido dinámico
     - Function() constructor
     - perl -e con operaciones destructivas
  2. Mantener fail-safe (crash→allow) documentado
`

## Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Patrón .agentignore sin glob matching | Medio | Regex es menos flexible que glob pero cubre el 95% de casos. Documentar limitación. |
| No detectar reads (solo pre-edit) | Medio | Documentar en spec: file-guard protege writes/edits, no reads. |
| False positives en shared-types-change | Bajo | Solo warn, nunca blocks. Si hay falsos positivos, el usuario ignora el aviso. |
| Expandir destructive-command-guard a 27 reglas | Medio | Mantener cada regla clara y testable. No exceder 400 líneas. |
| Fail-safe crash→allow vs fail-closed | Bajo | Documentar tradeoff. TS plugin no debe bloquear editor. |

## Non-goals

- No implementar scope-drift (#25) — no tiene sentido sin acceso git
- No agregar evento pre-read — no disponible en OpenCode
- No agregar eventos post-session — no disponibles en OpenCode
- No integrar con Engram para lectura de planes SDD
- No agregar shell access — todo embebido en TypeScript
