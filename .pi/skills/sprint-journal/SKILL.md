---
name: sprint-journal
description: >
  Genera una entrada de sprint journal tras completar un feature, review o
  sesion de trabajo significativa. Consolida decisiones, hallazgos y metricas
  en un documento unico. Guarda en engram para conocimiento cross-session.
scope: root
auto_invoke:
  - "Generate sprint journal after PR merge, enterprise review, or significant feature completion"
---

# Sprint Journal

## Cuando generar

Despues de completar:
- Un feature PR (merge a main)
- Un enterprise review (3 rondas)
- Un refactor o sesion de hardening significativa

## Formato

```markdown
# Sprint: {title}
Date: {YYYY-MM-DD}
Branch: {branch-name}
PR: #{number}

## Decisions made
- {decision 1 with rationale}

## Findings & fixes
| Severity | Count | Key items |
|----------|-------|-----------|
| CRITICAL | N | {summary} |
| HIGH | N | ... |
| MEDIUM | N | ... |
| LOW | N | ... |

## Scope
- Files planned: N
- Files changed: N
- Scope drift: {clean / +N unplanned / -M missing}

## Security grade
- Semgrep: {0 findings / N findings}
- GGA: {PASSED / N violations fixed}

## Metrics
- Tests: {before -> after}
- TS errors: {before -> after}
- Duration: {estimated time}

## Lessons learned
- {lesson 1}

## Next steps
- {what's left to do}
```

## Como recopilar datos

1. **Branch/PR**: `git branch --show-current`, `gh pr list --head $(git branch --show-current)`
2. **Files changed**: `git diff main --stat`
3. **Decisions**: Revisar el hilo de conversacion y commits
4. **Security**: Resultados de Semgrep y GGA del enterprise review
5. **Tests**: Comparar salida de test antes/despues del cambio
6. **TS errors**: `npx tsc --noEmit 2>&1 | tail -1`

## Como guardar

Guardar el journal en engram:

```
engram save(
  title: "Sprint: {title}",
  type: "decision",
  scope: "project",
  topic_key: "sprint/{branch-name}",
  content: {the full journal markdown}
)
```

Si el sprint cierra un SDD change, tambien actualizar el estado:

```
engram save(
  title: "SDD complete: {change-name}",
  type: "architecture",
  scope: "project",
  topic_key: "sdd/{change-name}/state",
  content: "status: archived\ncompleted: {YYYY-MM-DD}\nsprint: sprint/{branch-name}"
)
```

## Ejemplo de invocacion

Despues de mergear PR #42 en branch `feature/coin-flip-game`:

```markdown
# Sprint: coin flip game
Date: 2026-03-28
Branch: feature/coin-flip-game
PR: #42

## Decisions made
- VRF seed modulo 2 para cara/cruz (simplicidad sobre fairness perfecta — bias < 0.0001%)
- AnimatePresence para transicion entre fases del juego

## Findings & fixes
| Severity | Count | Key items |
|----------|-------|-----------|
| CRITICAL | 0 | - |
| HIGH | 1 | VRF callback sin check de duel.status |
| MEDIUM | 2 | Missing mutex en matchmaking, hex literal en componente |

## Scope
- Files planned: 12
- Files changed: 14
- Scope drift: +2 unplanned (test fixtures, shared types)

## Security grade
- Semgrep: 0 findings
- GGA: 1 violation fixed (VRF status check)

## Metrics
- Tests: 23 -> 31
- TS errors: 0 -> 0
- Duration: ~4h

## Lessons learned
- Ronin VRF puede tardar >1 bloque — siempre verificar status antes de resolver

## Next steps
- Dice game (reutilizar infra de coin flip)
- E2E test con 2 clientes WS simultaneos
```
