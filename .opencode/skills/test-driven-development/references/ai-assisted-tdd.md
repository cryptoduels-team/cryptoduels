# AI-Assisted TDD (Vibe Coding Guardrails)

> Verificado: 2026-07-21
> Crítico para CryptoDuels: 100% del código es AI-driven (vibe coding). TDD es el guardrail principal contra hallucinations.

## Por qué importa en CryptoDuels

El director NO escribe código directamente. Toda implementación pasa por LLM. Sin TDD, los riesgos son:
- **Hallucinations silenciosas**: el LLM inventa una API que no existe (chess.js method, viem function, etc.)
- **Regresión por contexto contaminado**: el LLM no distingue working code vs broken code en su context window — todo es "input"
- **Drift de specs**: el LLM "interpreta" el requisito de forma distinta cada sesión sin un test fijo
- **Bugs de borde**: el LLM optimiza por "código que compila", no por "código que cumple invariantes"

**Tests son la única especificación que el LLM no puede negociar.**

## Empirical Findings (2026)

### TDD mejora calidad de código LLM

Experimentos sobre MBPP, HumanEval, CodeChef muestran que **incluir tests en el prompt resuelve significativamente más problemas** que solo dar el problem statement (validado con GPT-4 y modelos posteriores). Áreas con mayor delta:
- Fórmulas matemáticas/geométricas
- Manipulación de strings y regex
- Lógica de validación con edge cases

> Fuente: arxiv 2402.13521 — "Test-Driven Development for Code Generation"

### Testing AI-generated code — specialty 2026

- **70% de developers** reportan reescribir/refactor output de AI. Los tests TDD previos reducen la reescritura al detectar errores temprano. — [testmatick.com, 2026-02-10](https://testmatick.com/top-10-software-testing-trends-in-2026-the-future-of-quality-assurance/)
- **Autonomous AI testing agents** diseñan, ejecutan y mantienen tests con reinforcement learning — reducen effort manual 40-45%. Pero requieren human-in-the-loop. — [testmatick.com, 2026-02-10](https://testmatick.com/top-10-software-testing-trends-in-2026-the-future-of-quality-assurance/)
- **76% de enterprises** implementaron review humano explícito para AI outputs. Tests TDD + revisión humana = doble filtro contra hallucinations. — [testmatick.com, 2026-02-10](https://testmatick.com/top-10-software-testing-trends-in-2026-the-future-of-quality-assurance/)

### TDD Prompting Paradox (TDAD, 2026)

**Hallazgo contraintuitivo**: prescribir TDD procedural ("primero escribe el test, luego el código") en agentes LLM pequeños AUMENTA regresiones en ~9.94%.

La razón: modelos más pequeños se benefician de **información contextual** ("estos tests deben pasar, este es el output esperado") más que de **instrucciones procedurales** ("sigue red-green-refactor").

**Implicación para CryptoDuels**:
- Cuando delegues a sub-agente: pásale los tests como contexto + esperado
- NO le digas "haz TDD" — dile "estos tests deben pasar: <test_code>"
- Para Opus/Sonnet sí funciona el procedural; para modelos chicos, prioriza contexto

> Fuente: arxiv 2603.17973 — "TDAD: Test-Driven Agentic Development"

### Hard Reset on Failure

**Patrón obligatorio en vibe coding**: si una iteración del LLM produce código que rompe tests, hacer **hard reset al último commit working** ANTES de pedir otra iteración.

```bash
git reset --hard HEAD  # o al commit verde anterior
```

**Por qué**: el LLM no distingue entre código working y broken en su context window. Si dejas el código roto en context y le pides "arregla esto", existe alta probabilidad de que copie patrones del código roto en la siguiente iteración (context contamination).

Mantener el contexto del LLM **siempre apuntando a código verde** es preventivo, no reactivo.

## Workflow CryptoDuels: TDD + AI

```
1. Director describe feature/bug en lenguaje natural
2. LLM (o director) escribe TESTS primero — describiendo behavior esperado
3. Verify RED — los tests fallan correctamente (no por typo)
4. LLM implementa minimal code para pasar tests
5. Verify GREEN — todos los tests pasan
   ├─ Si SÍ: commit, continúa
   └─ Si NO: HARD RESET → vuelve a paso 4 con prompt mejorado
6. REFACTOR (LLM o director) — manteniendo tests verdes
```

**No hay paso "skip TDD just this once"** — sin tests, no hay forma de validar que el LLM hizo lo correcto.

## Anti-Patterns con AI

| Anti-pattern | Por qué falla | Fix |
|---|---|---|
| Pedir "implementa X" sin tests | LLM inventa interpretación, ningún criterio objetivo | Define tests primero, luego pide implementación |
| Dejar código roto en context y pedir "arréglalo" | Context contamination — LLM copia patrones rotos | Hard reset, vuelve a último commit verde |
| Aceptar primera iteración sin verify RED | LLM puede generar tests que pasan sin código real | Siempre `pnpm test` antes de aceptar |
| Tests generados por LLM sin revisar | LLM puede testear `mock.toBeCalled()` en lugar de behavior real | Revisa los tests con el filtro de testing-anti-patterns.md |
| Pedirle al LLM "agrega más tests" para subir coverage | Genera tests redundantes/triviales que no atrapan bugs | Usa mutation testing (Stryker) para medir test quality real |

## Patrones recomendados

### 1. Test-as-Spec Prompt

En lugar de:
> "Implementa una función que valide depósitos USDC"

Usa:
> ```typescript
> // Esperado:
> test('rejects deposits below 1 USDC', () => {
>   expect(validateDeposit(500_000n)).toEqual({ ok: false, error: 'MIN_AMOUNT' });
> });
> test('accepts 1 USDC exactly', () => {
>   expect(validateDeposit(1_000_000n)).toEqual({ ok: true });
> });
> // Implementa validateDeposit que pase estos tests.
> ```

El LLM tiene un objetivo medible. Si genera código que falla, lo sabes inmediatamente.

### 2. Triangulate via Examples

Cuando el LLM "obvious-implementa" demás (caso del Transformation Priority Premise), añade 2-3 ejemplos más para forzar la generalización correcta. Esto es especialmente útil para fee math, game resolvers, validaciones de tier.

### 3. Property Tests para invariantes críticos

Los LLMs son malos en edge cases (BigInt overflow, unicode raro, arrays vacíos). Property tests con fast-check generan los inputs que el LLM no pensaría manualmente.

Ver `references/property-based-testing.md`.

### 4. Mutation Testing como auditor del LLM

Coverage 100% no significa nada cuando el LLM genera tests. Stryker mide si los tests realmente atrapan cambios — si no, el LLM generó tests "happy path" sin filo crítico.

Ver `references/mutation-testing.md`.

## Multi-Agent TDD (2026 — patrón emergente)

La tendencia en agentic engineering 2026 es usar **dos agentes separados** en el ciclo RED-GREEN:
- **Agente escritor de tests**: solo escribe specs y tests (no implementa). Context limpio.
- **Agente implementador**: recibe los tests como contexto, implementa minimal code para pasar.

Esto elimina el "context pollution" natural del agente único que escribe tests y código en el mismo contexto.

**Para CryptoDuels**: el patrón ya existe vía SDD. `sdd-apply` recibe las specs + tests como input y solo implementa. El director escribe o revisa los tests primero, `sdd-apply` implementa. NO usar un único LLM para ambas fases en el mismo contexto.

Fuentes: [Simon Willison — Agentic Engineering Patterns: Red/Green TDD](https://simonwillison.net/guides/agentic-engineering-patterns/red-green-tdd/), [alexop.dev — Forcing Claude Code to TDD](https://alexop.dev/posts/custom-tdd-workflow-claude-code-vue/)

## Cross-References

- `references/property-based-testing.md` — fast-check 4.7+ para invariantes
- `references/mutation-testing.md` — Stryker 9.6+ para validar test quality
- `testing-anti-patterns.md` — qué NO hacer al revisar tests generados por LLM
- Skill `systematic-debugging` — root cause antes de pedir el fix al LLM
- Skill `verification-before-completion` — **Failing Tests Policy** (§ "No `.skip` sin issue") — verificar antes de declarar "done"
