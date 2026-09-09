# Triage Policies — Default Autonomous

Reglas para decidir qué hacer con PRs hermanos automáticamente. El triage del ship sigue siendo autónomo por defecto; sólo escala al usuario en casos ambiguos.

## Por qué default autonomous

El skill original requería decisión humana por cada PR hermano. Con 5-10 PRs eso fricciona: el usuario espera leer descripciones largas para decidir trivialidades. Las default policies cubren los casos comunes; sólo se escala lo que realmente requiere juicio.

## Reglas de decisión (en orden, primera que matchea gana)

| Regla | Trigger | Acción auto | Justificación |
|-------|---------|-------------|---------------|
| **R1: Identidad sospechosa** | `author.login` no es exactamente `dependabot[bot]` o `app/dependabot` con badge GitHub App, pero el título pretende serlo | **ESCALAR** al usuario | Campaña activa 2026 de PAT impersonation |
| **R2: Cambio sospechoso de bot** | Dependabot/Renovate añade nuevo paquete (no bump) o toca archivos fuera de `package.json`/`pnpm-lock.yaml` | **ESCALAR** | Vector de supply-chain |
| **R3: Cooldown crítico** | Bump apunta a versión publicada hace < cooldown del tier (ver `supply-chain-tiers.md`) | **ESPERAR** + comentar PR con fecha de re-evaluación | Evita Axios/Trivy-style attacks |
| **R4: Conflicto con HEAD recién mergeado** | `mergeable: CONFLICTING` tras merge del actual | **REBASE auto** + esperar CI verde + reintentar | Resolver fricción mecánica sin humano |
| **R5: CI rojo** | `statusCheckRollup` contiene FAILED | **SKIP** + reportar en resumen final | Necesita fix por el autor del PR, no por el ship |
| **R6: Stale > 30 días sin actividad** | `updatedAt` > 30 días + no es Dependabot/Renovate activo | **CLOSE** con comentario "stale, reabrir si sigue relevante" | Limpieza de backlog |
| **R7: Stale > 7 días Dependabot/Renovate con bump menor** | Bot, `updatedAt` > 7 días, semver patch o minor | **CLOSE** (Dependabot/Renovate regenera) | Reabren solos si siguen aplicando |
| **R8: Bump major sin breaking changes documentados** | semver major, body del PR no enlaza migration guide | **ESCALAR** | Major siempre necesita revisión |
| **R9: Action workflow modificado** | `.github/workflows/*.yml` añadido/modificado sin SHA-pinning | **ESCALAR** | Trivy 2026 demostró force-push de tags |
| **R10: PR del autor sobre su propia rama** | `author.login` matches usuario de git config local | **ESCALAR** | Tu propio PR — no decidir por ti |
| **R11: Fresh + CI verde + sin conflictos** | Bot/auto-tooling, < 7 días, semver patch, CI verde | **MERGE auto** con `--squash --delete-branch` | Path feliz puro, sin riesgo |
| **R13: Stack nativo de GitHub** | `stack` en PR metadata, o `gh pr view {N} --json stackState` revela que el PR es parte de un stacked PRs nativo (no `gh-stack` extension, sino feature nativa de GitHub) | **GROUP** — tratar todos los PRs del stack como un solo cambio. Aplicar R11/R12 al stack completo, no individualmente. | Stack de 5 PRs = 1 cambio unitario ordenado. No triage individual. |
| **R14: Stack `gh-stack` extension** | PRs hermanos con títulos que indican dependencia (e.g., `[stack/3/5]`), o author usa `gh-stack` | **REBASE auto** + aplicar R11-R12 por capa individual. Verificar que el stack completo tenga CI verde antes de merge. | `gh extension install github/gh-stack` — PRs interdependientes con target chain. |
| **R12: Default** | Cualquier otro caso | **ESCALAR** con recomendación | Cuando duda, pregunta |

## Flags

| Flag | Efecto |
|------|--------|
| `--triage-policy=auto` | Default. Aplica las reglas R1-R14 sin preguntar para los matches no-ESCALAR |
| `--triage-policy=interactive` | Modo legacy: cada PR pasa por checkpoint humano (incluso los path feliz) |
| `--triage-policy=conservative` | R7 y R11 también ESCALAN. Sólo R4 y R5 auto. |
| `--skip-triage` | Sin triage de PRs hermanos |

## Audit trail

Cada decisión auto se registra en Engram:

```
engram save(
  title: "Triage decision — PR #{N} — {action}",
  topic_key: "ship/{branch}/{HEAD-SHA-7}/triage/PR-{N}",
  type: "decision",
  content: |
    PR: #{N} — {title}
    Author: {author.login}
    Rule matched: R{X}
    Action: {MERGE | CLOSE | REBASE | WAIT | SKIP | ESCALATED}
    Reason: {1-2 frases}
    CI status: {state}
    Cooldown: {N/A | tier | hours since publish}
)
```

Esto permite auditar post-mortem qué decisiones tomó el ship sin humano.

## Cuándo ESCALAR (resumen)

El ship se detiene y pregunta sólo cuando:

1. Sospecha de impersonation o supply-chain anómalo (R1, R2).
2. Bump major sin contexto migración (R8).
3. Workflow CI modificado sin SHA-pinning (R9).
4. PR del propio usuario (R10).
5. Caso no cubierto (R14).

En cualquier otro caso, el ship aplica la regla, registra y continúa.

## Cuándo NO escalar (incluso si parece dudoso)

- CI rojo que NO toca código de producción → SKIP, no ESCALATE. El autor del PR lo arregla.
- Conflictos mecánicos resolubles → REBASE, no ESCALATE.
- Bumps patch de Dependabot fresh con CI verde → MERGE, no ESCALATE.

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| Escalar TODOS los PRs "para estar seguro" | Convierte el ship en bottleneck humano — se elimina el valor del autonomous mode |
| Auto-merge sin verificación de CI | Aunque el ship sin CI sea común en CryptoDuels actual, la regla sigue siendo "no mergees sobre rojo" |
| Auto-close sin comentario explicativo | Pierde audit trail y frustra al autor del PR |
| Aplicar R7 a PRs humanos (no-bot) | Cerrar PR de humano sin escalar es agresivo y rompe colaboración |
| `--triage-policy=conservative` permanente | Te lleva al modo legacy fricccionado — defeats the purpose |
