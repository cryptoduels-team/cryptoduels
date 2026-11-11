# PR Body Template — Ship

Plantilla enterprise para PRs creados por el ship pipeline.

```markdown
## Qué problema ataca

{1-2 párrafos en español sobre el problema. Enlazar advisories CVE, issues, o decisiones de arquitectura.}

## Qué solución aplica

{1-2 párrafos describiendo la solución en prosa. Mencionar archivos clave y el razonamiento. Si hay tradeoffs, nombrarlos.}

## Soluciones enterprise-grade aplicadas

- **{Patrón/técnica}** — {por qué se aplicó y qué mitiga}
- ...

(Ejemplos: Enterprise Review R0..RN, TDD RED→GREEN→REFACTOR, Slither/Aderyn/Semgrep limpio, invariantes formales, checks-effects-interactions, custom errors, idempotencia, property-based tests, circuit breaker, etc.)

## Validación

{Prosa compacta. Tests verdes por paquete + builds + audits + post-merge verification (V1..V5).}

Evidencia del autor por cambio principal: cómo se ejecuta (comando o ruta de clics), qué se
observa (exit code, log, mensaje, fila en DB) y qué artefacto queda (captura, test, salida).
Sin eso, `enterprise-review` bloquea en R0 paso 0.0.

## Plan de rollback

{Obligatorio. Cómo revertir si algo falla post-merge:
- Comando exacto: `git revert {merge-commit-sha}` o `gh pr revert {N}`
- Estado a verificar tras revert
- Riesgos del rollback (e.g., proxy upgrade rollback requiere consideraciones extra)
- Quién aprueba el rollback}

## Riesgos residuales

{Si hay alguno, describirlo. Si no: "Ninguno identificado."}

## Excepciones documentadas

{Sólo si aplica:
- Audit moderate sin fix → cuál y por qué
- Cooldown override → razón
- Review skip → razón}

## Post-deploy signals

Qué señales observar tras el deploy de ESTE cambio — obligatorio si el diff toca contracts/ o apps/worker/ (métricas/logs/alertas concretas (error tracking, SLI/SLO, invariantes de accounting)), opcional en frontend. Incluye el plan de rollback específico si la señal se degrada.

---
```

## Reglas del PR body

- Prosa explicando el **por qué** de cada decisión.
- Tablas sólo si comparan alternativas o muestran diffs de valores.
- Enlaces a advisories, issues, commits, documentación.
- Plan de rollback **obligatorio** — sin él el PR queda en draft.
- Sin emojis en headers (✅/❌ puntuales en prosa si aportan claridad).
- Sin firma AI ni atribución de herramienta — el PR body es del autor, no del generador.
