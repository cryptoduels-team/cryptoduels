# clean-architecture — reference material

## Code Intelligence for Architecture Verification

SOLID principles and Screaming Architecture alone are not verifiable at build time without tooling. LLMs do not understand call graphs natively (Thoughtworks, "Code intelligence as agentic tooling", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/code-intelligence-as-agentic-tooling)); they need AST-based semantic tools. CryptoDuels uses **code-review-graph** for this — it builds a structural code knowledge graph with Tree-sitter, detects communities, cross-community edges, and coupling violations at graph level, not just regex.

### architecture-drift (RULE — enforce in PR review)

Thoughtworks Radar Vol 34 ("Architecture drift reduction with LLMs", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)) describes combining static analysis (Spectral/ArchUnit) with LLM assistance. CryptoDuels' equivalent:

| Herramienta | Qué verifican | Trigger |
|-------------|---------------|---------|
| `code-review-graph list_communities` | Detecta clusters de código relacionado; si un dominio se fragmenta en muchas comunidades pequeñas → Screaming Architecture se está rompiendo | pre-commit o PR |
| `code-review-graph query_graph_tool — pattern "callers_of"` | Verifica que las dependencias solo apunten inward; si `duels/` tiene callers de `ws/` → violación del Dependency Rule | revisión de arquitectura |
| `code-review-graph get_surprising_connections` | Detecta acoplamientos inesperados entre comunidades (cross-community coupling) | weekly review |
| `code-review-graph get_bridge_nodes` | Identifica chokepoints arquitectónicos (single points of failure structural) | refactor plan |

```bash
# Quick architecture check pre-commit
npx code-review-graph list_communities --detail-level minimal
# Expected: domains map roughly 1:1 with worker domains (matchmaking, duels, operator, events, auth, ws, app)
```

### LLM-Assisted Architecture Review

When reviewing a PR that touches cross-domain code, run code-review-graph's impact analysis as a second opinion (complements Slither/Aderyn for contracts → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)).

```bash
# Detecta si un PR viola Screaming Architecture (crear folder técnico)
npx code-review-graph detect_changes_tool --include_source false

# Muestra si el diff crea dependencies que apuntran outward
npx code-review-graph query_graph_tool --pattern "callers_of" <target_function>
```

> **Nota**: Los LLMs no reemplazan herramientas AST — las complementan. Un LLM puede ejecutar las herramientas y reportar violaciones, pero las herramientas proporcionan los datos estructurales reales (llamadas reales, tipos, herencia). Combinar ambos es la práctica recomendada por Thoughtworks Radar.

## References

- **[references/hexagonal-architecture.md](references/hexagonal-architecture.md)** — Ports & adapters detallado, layer structure, testing strategy
- **[examples/nextjs-clean-architecture.md](examples/nextjs-clean-architecture.md)** — Complete example with DI wiring, use cases, and WebSocket adapter

## Related Skills

| Skill | Relationship |
|-------|-------------|
| `dependency-injection-node` | DI without frameworks — constructor injection and composition root. Directly implements the Dependency Inversion principle used here. Worker's `index.ts` is the composition root that wires all port implementations. |
| `event-driven-architecture` | Internal event bus, domain events (`duel:resolved`, `matchmaking:paired`), CQRS lite, and event sourcing lite for startup recovery. Handlers implement SRP — one side effect per handler. |
| `state-machine-patterns` | `DuelStateMachine` is the canonical domain model for state transitions — pure logic, no infrastructure. |
| `resilience-patterns` | Retry and circuit-breaker wrappers implement the same port interfaces — transparent to domain code. |
| `testing-patterns` | Unit tests for pure domain models (no mocks), integration tests mock port interfaces via DI. |
