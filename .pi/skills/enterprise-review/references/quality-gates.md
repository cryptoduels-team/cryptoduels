# Quality Gates — Métricas Objetivas

"Production-ready" no es un sentimiento. Estos son los umbrales numéricos que cada ronda debe cumplir para avanzar.

## Por qué métricas objetivas

Sin gates numéricos, "tests pasan" se convierte en el único filtro — necesario pero NO suficiente. Un PR puede tener:
- Tests verdes con 30% coverage
- Cyclomatic complexity de 35 en una función
- Mutation score 0% (tests no detectan mutaciones)

Y aún así pasar el gate original. Esos PRs rompen producción.

## Gates por categoría

### Coverage

| Capa | Threshold mínimo (line) | Threshold mínimo (branch) | Razón |
|------|------------------------|---------------------------|-------|
| `contracts/` | 95% | 90% | Fondos reales — coste de regresión = USDC perdido |
| `apps/worker/src/events/` | 90% | 85% | Saga + processor — orden de operaciones crítico |
| `apps/worker/src/ws/` | 85% | 80% | Transport layer — degradación silenciosa = clientes perdidos |
| `apps/worker/` (otros) | 80% | 75% | Resto del worker |
| `apps/web/src/games/` | 85% | 80% | Lógica de juego — bugs visibles al jugador |
| `apps/web/` (otros) | 70% | 65% | UI generales |
| `packages/shared/` | 95% | 90% | Reutilizado — bug se propaga |

**Cómo medir**:
```bash
# contracts
cd contracts && npx hardhat coverage

# worker
cd apps/worker && pnpm vitest run --pool=forks --coverage

# web
cd apps/web && pnpm vitest run --coverage
```

### Cyclomatic Complexity

| Threshold | Acción |
|-----------|--------|
| ≤ 10 | OK — ningún cambio |
| 11-15 | WARN en R3 — recomendar simplificación |
| 16-20 | MEDIUM finding — fix en R2 |
| > 20 | HIGH finding — fix obligatorio en R1 |

**Cómo medir**:
```bash
# TS/JS
npx eslint --rule 'complexity: [error, 10]' {archivo}

# Solidity (Slither incluye complejidad)
slither contracts/{archivo}.sol --print human-summary
```

### Mutation Score (sólo SUTs grade A, scope = diff)

Para módulos en TDD-ROADMAP nivel A, mutation score mínimo:

| Módulo | Mutation Score | Tool |
|--------|----------------|------|
| Contracts | 80% | Vertigo / Sumo |
| Worker A-grade SUTs | 75% | Stryker (Vitest plugin) |
| Web critical paths | 70% | Stryker |

**Scope obligatorio**: mutation testing SÓLO sobre archivos nuevos/modificados en el diff (`git diff --name-only {BASELINE_SHA}...HEAD`), nunca sobre el paquete entero. Stryker/Vertigo aceptan `--mutate` con paths específicos.

**Timeout duro**: 5 minutos. Si la ejecución supera 5 min:
1. Cancelar la ejecución.
2. Marcar gate como `SKIPPED` en el dashboard: `Mutation: SKIPPED (timeout > 5min) — tech-debt/qa/mutation-timeout`.
3. Registrar en Engram: `topic_key: tech-debt/qa/mutation-timeout/{archivo}`.
4. Continuar — el gate no bloquea, pero queda como deuda técnica documentada.

Mutation score 0% indica tests que sólo verifican happy path — invariantes formales del proyecto exigen detectar regresión.

**Excepción**: si el módulo aún no tiene grade A, mutation score no aplica. Se mide post-grade-up.

### Type Coverage

| Threshold | Acción |
|-----------|--------|
| `any` count = 0 | OK |
| `any` count = 1-3 (justificados con comentario) | OK con WARN |
| `any` count > 3 sin comentario | MEDIUM finding |
| `as unknown as` count > 5 en archivo | HIGH finding (signal de tipos mal diseñados) |

**Cómo medir**:
```bash
npx type-coverage --strict --at-least 99 --detail
```

### Code Duplication (DRY — jscpd, candidate-caused)

Gate mecánico en R1 (Paso 1.1d): `pnpm test:dry:gate` — sólo señala clonación
**nueva del PR** (`--baseline-from-ref origin/main --fail-on-new-clones`); la
deuda pre-existente no bloquea. Thresholds e ignores: `.jscpd.json`.

| Condición | Acción |
|-----------|--------|
| 0 clones nuevos | OK |
| Clon nuevo (default) | MEDIUM finding — extraer módulo compartido |
| Clon nuevo en paths críticos o >50 líneas | HIGH finding — fix obligatorio |
| jscpd ausente / sin `origin/main` | SKIP registrado en dashboard (nunca silencioso) |

Escaneo semántico (`pnpm check:semantic`, worker + shared) es advisory en R2
(Paso 2.1c) — nunca bloquea.

### Bundle Size (sólo `apps/web/`)

| Métrica | Threshold | Acción |
|---------|-----------|--------|
| First Load JS (route principal) | ≤ 200 KB | OK |
| First Load JS (rutas secundarias) | ≤ 150 KB | OK |
| Aumento vs main | ≤ +10 KB | OK |
| Aumento vs main | +10 a +30 KB | WARN, justificar en PR body |
| Aumento vs main | > +30 KB | HIGH finding — investigar |

**Cómo medir** — en CI post-merge (la regla global "Never build after changes" prohíbe el `pnpm build` local dentro del flujo automático):
```bash
# CI corre `next build` tras el merge; el umbral de bundle se valida ahí (ship Step 8 / V4).
# Inspección manual puntual, solo con aprobación explícita del director:
#   cd apps/web && pnpm build && cat .next/build-manifest.json | jq '.pages'
```

### Security Posture

| Métrica | Threshold |
|---------|-----------|
| Semgrep ERROR | 0 (bloqueante) |
| Semgrep WARNING | ≤ 2 (cada uno justificado en PR body) |
| Semgrep INFO | sin límite duro, reportar |
| `pnpm audit` HIGH/CRITICAL | 0 (bloqueante, salvo `.audit-allowlist.json` con `reviewDate` < 90 días) |
| Slither HIGH (en `contracts/`) | 0 (bloqueante) |
| Slither MEDIUM | ≤ 1 (con justificación) |

## Gate enforcement por ronda

| Ronda | Gates obligatorios |
|-------|-------------------|
| **R0 (pre-flight)** | Security: Semgrep ERROR = 0, audit HIGH = 0, Slither HIGH = 0 |
| **R1** | Tests verdes + coverage delta no negativo + complejidad ≤ 20 en archivos del diff |
| **R2** | R1 gates + coverage cumple threshold por capa + complejidad ≤ 15 |
| **R3** | R2 gates + mutation score de P11 (si aplica: scope = diff-only SUTs, financiero >= 80% → BLOQUEO, resto >= 70% → WARNING, timeout 5min → SKIPPED con tech-debt) + type coverage 99%+ + bundle size dentro de threshold |

## Reportar en dashboard

```
+====================================================================+
|                       QUALITY GATES — R{N}                          |
+====================================================================+
| Coverage       | line  92.4% / branch 88.1%   | OK (target 90/85)  |
| Complexity     | max 12 (file: x.ts:foo)      | OK (target ≤15)    |
| Mutation       | 78%                          | OK (target 75%)    |
| Type coverage  | 99.2%                        | OK (target 99%)    |
| Bundle delta   | +3.2 KB                      | OK (target ≤10 KB) |
| Semgrep        | 0 ERROR / 0 WARNING / 1 INFO | OK                 |
| Audit          | 0 HIGH / 0 CRITICAL          | OK                 |
+====================================================================+
| GATE STATUS: PASSED                                                 |
+====================================================================+
```

## Excepciones documentadas

Si un gate no se puede cumplir en el alcance del PR:

1. Documentar en el PR body bajo "Excepciones de quality gate"
2. Crear issue en el backlog con etiqueta `tech-debt/{categoría}`
3. Guardar en Engram: `topic_key: tech-debt/{categoría}/{archivo}`
4. Pedir aprobación explícita del usuario antes de avanzar

**No vale "este número es muy estricto" como excepción.** Si el threshold es incorrecto sistemáticamente, ajustarlo en este archivo con justificación, no saltarlo en una ronda.

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| "Tests pasan, ya está" | Tests pasando no implica tests buenos. Mutation score lo demuestra. |
| Coverage 100% sin branch coverage | Líneas ejecutadas ≠ branches cubiertas. La rama del else sin cubrir es donde se esconden bugs. |
| Complejidad alta justificada como "es la naturaleza del problema" | La complejidad es síntoma de mal diseño 95% de las veces. |
| Bundle size + 50 KB con "es necesario" sin justificación | Cada KB es coste de carga para usuarios reales. Sin justificación, no se acepta. |
