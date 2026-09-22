# 0011 — codegraph reemplaza a code-review-graph

**Estado**: Aceptado
**Fecha**: 2026-09-22
**Supersede**: la cláusula del grafo de [ADR 0010](0010-tgrep-code-search.md).
El resto de ADR 0010 (tgrep como única vía de búsqueda textual) sigue vigente.

## Contexto

CryptoDuels usaba `code-review-graph` v2.3.8 (Python/PyPI, CLI + daemon `crg-daemon`, grafo derivado de 174 MB en `.code-review-graph/`) para queries estructurales: call graph, impact radius, community detection (`communities`), cross-community coupling (`architecture`), y dead-code analysis (`detect-changes`, `refactor dead_code`, `large-functions`).

La dirección del proyecto eliminó `code-review-graph` en favor de `codegraph` (`@colbymchenry/codegraph` v1.6.0, npm, MIT, https://github.com/colbymchenry/codegraph). El arnés lo expone como herramienta nativa `codegraph` (extensión `extensions/codegraph-tools.ts` de gentle-pi, declarada además en las allowlists de sus agentes exploradores, con instrucción de preferirla sobre read/grep/find) con operaciones `init` / `query` / `explore`. Subcomandos de la CLI verificados en esta máquina: `init`, `index`, `sync`, `status`, `query`, `explore`, `context`, `node`, `files`, `callers`, `callees`, `impact`, `affected`, `unlock`, `upgrade`, `telemetry`, `install`, `uninstall`, `daemon`.

Medición en este repo: `codegraph init` indexó 1854 archivos, 15.939 nodos, 65.513 aristas en 2,6 s, con un índice de 79,5 MB en `.codegraph/`.

## Decisión

1. **Reemplazar** `code-review-graph` por `codegraph` como herramienta de query estructural primaria para el arnés y las skills.
2. **Mapear** las instrucciones existentes al nuevo subcomando:
   - `code-review-graph query callers_of <sym>` → `codegraph callers <sym>`
   - `code-review-graph detect-changes --brief` (score de riesgo del diff) → sin equivalente numérico: `codegraph affected <files...>` para el conjunto de tests afectados, más revisión del diff
   - `code-review-graph architecture --detail-level` → eliminado (no existe; ver pérdida de señal)
   - `code-review-graph communities` → eliminado (no existe; ver pérdida de señal)
   - `code-review-graph query tests_for` → `codegraph affected <files...>`
   - `code-review-graph refactor dead_code` → `codegraph callers <sym>` (cero callers = dead code)
   - `code-review-graph large-functions` → `pnpm exec biome lint --only=complexity/noExcessiveCognitiveComplexity .` (ya activo en preset `recommended` de Biome, reporta 102 diagnostics en este repo — no necesita cambios en `biome.json`)
   - `code-review-graph query importers_of` → `codegraph callers <sym>` + `tgrep` textual
3. **Documentar** la pérdida de capacidad: `communities` y `architecture` no están disponibles en codegraph. La detección de cohesión de comunidad y el análisis de acoplamiento cross-community se perdieron como capacidad automatizada. Para verificar el Dependency Rule (Regla de Dependencia), los agentes usan `codegraph callers <dominio-símbolo>` para probar que un símbolo de dominio no tiene callers desde una capa externa (ej. `ws/`), y `codegraph impact <símbolo>` para el radio de impacto.
4. **Actualizar** todos los references en las skills listadas.
5. **Eliminar** el índice derivado `.code-review-graph/` (174 MB, regenerable) y usar `.codegraph/` (80 MB, regenerable), con `.gitignore`, `.trufflehogignore` y los excludes de TruffleHog actualizados.

## Consecuencias

### Positivas
- **Índice más pequeño**: 79,5 MB (codegraph) vs 174 MB (code-review-graph) — menos de la mitad.
- **Una dependencia de runtime menos**: desaparece el stack Python y el daemon `crg-daemon` en segundo plano. El tiempo de indexado medido fue 2,6 s en este repo; el de `code-review-graph` nunca se midió, así que no se afirma comparación de velocidad.
- **Herramienta nativa del arnés**: codegraph ya está expuesta como tool del arnés; no se necesitan wrappers MCP ni `crg-daemon` en segundo plano.
- **Subcomandos más explícitos**: `callers`, `callees`, `impact`, `affected` son más intuitivos que las consultas SQL-like `query callers_of`, `query tests_for`.

### Negativas
- **Pérdida de detección de comunidades**: `code-review-graph communities` detectaba clusters de código relacionado y medía cohesión. codegraph no expone ninguna capacidad equivalente. Esto afecta la verificación automática de Screaming Architecture (¿un dominio se fragmenta en muchas comunidades?) y el refactoring plan (¿una comunidad con cohesión baja es candidata a dividirse?).
- **Pérdida de coupling violations**: `code-review-graph architecture` exponía aristas cross-community y warnings de acoplamiento entre comunidades. codegraph no tiene equivalente.
- **Dead code pasa a ser manual**: `refactor dead_code` era un subcomando dedicado; ahora se consulta `codegraph callers <sym>` y se verifica que devuelva cero callers. Equivalente funcional, pero sin barrido dedicado.
- **Función larga sustituida por otra métrica**: `large-functions --min-lines` contaba líneas; el sustituto es la complejidad cognitiva de Biome (`complexity/noExcessiveCognitiveComplexity`, ya activo en el preset `recommended` y con 102 diagnósticos hoy). No es la misma métrica: una función larga y plana no la dispara.
- **Sin pin de versión**: `code-review-graph` estaba instalado con `uv tool` en una versión fija (2.3.8). `codegraph` se instaló con `npm i -g` sin pin, así que la versión puede derivar sin control; debe fijarse explícitamente (`@colbymchenry/codegraph@1.6.0`) al reinstalar o automatizar. A diferencia de tgrep, que usa un binario con digest verificable, `codegraph` no tiene verificación de integridad en la instalación.

### Trade-off
Se sacrifica la detección automatizada de comunidades y coupling violations (señal de alta frecuencia en code-review-graph) por una herramienta más rápida, con menor huella en disco, y nativa del arnés. La señal de Dependency Rule se mantiene vía `codegraph callers` + `codegraph impact`, pero la señal de cohesión/comunidades desaparece — se debe reportar como deuda abierta si es importante.

## Alternativas Consideradas

- **Mantener code-review-graph junto a codegraph**: Rejected — duplica trabajo de mantenimiento, dos grafos en disco (174 MB + 79,5 MB), dos daemons, y confusión sobre cuál usar. El director decidió explícitamente reemplazar.
- **Buscar alternativa de código abierto con communities**: No se exploró — la decisión ya se tomó y el requisito de comunidad no está documentado como requisito crítico. Se puede re-evaluar si el equipo lo identifica como gap funcional.
- **Implementar community detection propio**: Rejected — fuera de alcance para esta migración. Sería un feature nuevo documentado en un ADR separado.