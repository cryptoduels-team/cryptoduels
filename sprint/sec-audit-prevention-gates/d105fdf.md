# Sprint Journal — enterprise-review PR #1740 (sec/audit-prevention-gates)

Fecha: 2026-11-21 · Review head: d105fdfed (branch) · Complejidad: SUBSTANTIAL (38 archivos, 21 paths críticos)

## review-metrics: rounds=3 findings=3/12/23 escapes=0

Refuters: 3 confirmed / 0 refuted / 0 unknown (los 3 HIGH de R1, todos confirmados).
Fix commits: a60472a1f (R1, 22 findings) · 224419b24 (R2, 7) · 4c66e278a (R3, 9) · d105fdfed (zod muerto, 1).
Gate final: ci:local 19 etapas exit 0 (18 pass + slither skip Windows) · pins 52/52 · wiring 16/16.

## Decisiones

1. **Refutación antes de clasificar**: los 3 HIGH pasaron por finding-refuter con evidencia aislada — los tres confirmados sin ajuste de severidad. El costo (3 subagentes) fue menor que una ronda de fixes sobre un falso positivo.
2. **Fixes en 3 writers con superficies disjuntas** (gates / worker / docs-ci) — un solo commit por ronda para el audit trail.
3. **F2 como experimento-con-rollback**: regla de co-ocurrencia implementada detrás del scan, corrida contra el árbol real, KEPT (0 falsos positivos). En R3 se ancló el marcador a queue receivers.
4. **La pregunta invalidante del senior gate** se respondió por mecanismo: los tres cierran su familia de defectos con los fixes R3 aplicados. El residual honesto documentado: el parity gate valida contra el artefacto commiteado, no contra la cadena viva (esa pata es disciplina de deploy); el nonce gate no ve destructuring renombrado (shortcut: con trigger AST).
5. **zod de specs removido** (no baselineado) — el fix R1 (ack-twin) dejó la dep muerta; el pre-push knip gate la atrapó en el push. Ejemplo exacto de la filosofía del gate: remove or wire up.

## Hallazgos por severidad (post-refutación, dedupe por root cause)

- **HIGH (3)**: gate nonce ciego a referencias capturadas (el propio PR introdujo el patrón) · wiring bootstrap→oracle sin test que lo pine (premisa del allowlist) · floors fail-soft (3.5M gas / 20 gwei) sin tests.
- **MEDIUM (12)**: mentira de tipos nonceQueue? · evaluateParity partial-stale/side-flip · --reason "" · factory default sin warn · selector dup · mocks gemelos + readContract deshonesto · claims 550 vivos en 2 docs · flips BDD sin registro · hop bootstrap-background sin pin · as-cast invisible · F2 marker amplio · reaper queue-less silencioso en runtime.
- **LOW/NIT (23)**: ack twin, comments fósiles, truncation, order pins, RED-record, subsumption, index dates, PR body accuracy, etc.

## Meta-tema de la review

Los gates nuevos certificaban premisas que nada verificaba (el detector no veía alias; el wiring que justificaba el allowlist no estaba pineado; los floors que protegen fondos no tenían tests). La review convirtió cada premisa en: test que la pinea, warn que la haga visible, o tipo que la exija.

## Security grade

Semgrep 0 · Slither 0 HIGH / 0 nuevos vs baseline · pnpm audit 0 · 4 allowlist entries verificadas contra código · ningún secreto en el diff. CI type-check remoto bloqueado por billing de GitHub Actions (job nunca ejecutó — environment issue, no código; tsc local verde en el gate).

## Pendiente del director (fuera de la review)

1. Billing de GitHub Actions (el CI del PR no corre hasta resolverlo).
2. Merge del PR (squash; 13 commits en la rama).
3. Las 3 irreversibles: redeploy coordinator, rotación ATTESTOR (A24), INTERNAL_RATE_LIMIT_SECRET.
4. Follow-up recomendado: hacer `nonceQueue` requerido en los 4 tipos de deps (cierra la familia "fallback opcional" en el editor vía tsc, sin gates).

## Judgment Day (post-review, ronda completa)

Target congelado 583997c56 → fixes 7895c4fd8 (r1) + 02182dcd9 (r2). Ronda 1: 2 CRITICAL confirmados por ambos jueces (build roto repo-wide: keeper-saigon + fix-reaper sin 8º arg, el mío sin commitear e importando vitest al path Cucumber; slot ERC-1967 erróneo que descartaba el proxy-admin de la matriz A24). Ronda 2: 1 CRITICAL fix-caused confirmado por ambos (mi spec del stub r1 usaba fn(0) — los jueces cazaron mi propio defecto de especificación). Veredicto terminal: **APPROVED** tras re-juzgamiento final limpio de ambos jueces.

Ledger informativo no corregido (por diseño del protocolo): S1 parity gate selector-only vs bytecode (decisión de diseño abierta del director); I1 pino dropea error-función en oracle-submit (pre-existente movido); I2 flips BDD v-validation (decisión abierta structural-debt L7); B-final: blockTag latest vs pending en el nonce del e2e (divergencia confinada al timeout de receipt, sin pérdida de fondos).

review-metrics final: rounds=2 · confirmed=3 (C1,C2,R2-1) · suspect=1 · info=4 · escapes=0
