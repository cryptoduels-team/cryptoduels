# clean-architecture — reference material

## Code Intelligence for Architecture Verification

SOLID principles and Screaming Architecture alone are not verifiable at build time without tooling. LLMs do not understand call graphs natively (Thoughtworks, "Code intelligence as agentic tooling", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/code-intelligence-as-agentic-tooling)); they need AST-based semantic tools. CryptoDuels uses **code-review-graph** for this — it builds a structural code knowledge graph with Tree-sitter, detects communities, cross-community edges, and coupling violations at graph level, not just regex.

### architecture-drift (RULE — enforce in PR review)

Thoughtworks Radar Vol 34 ("Architecture drift reduction with LLMs", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)) describes combining static analysis (Spectral/ArchUnit) with LLM assistance. CryptoDuels' equivalent:

| Comando | Qué verifica | Trigger |
|-------------|---------------|---------|
| `code-review-graph communities` | Detecta clusters de código relacionado; si un dominio se fragmenta en muchas comunidades pequeñas → Screaming Architecture se está rompiendo | pre-commit o PR |
| `code-review-graph query callers_of <nombre-cualificado>` | Verifica que las dependencias solo apunten inward; si `duels/` tiene callers de `ws/` → violación del Dependency Rule | revisión de arquitectura |
| `code-review-graph architecture --detail-level standard` | Expone las aristas cross-community y los warnings de acoplamiento entre comunidades | weekly review |
| `code-review-graph communities --sort cohesion` | Ordena por cohesión; una comunidad con cohesión baja es candidata a dividirse o a ser chokepoint | refactor plan |

```bash
# Quick architecture check pre-commit
code-review-graph communities
# Expected: domains map roughly 1:1 with worker domains (matchmaking, duels, operator, events, auth, ws, app)
```

### LLM-Assisted Architecture Review

When reviewing a PR that touches cross-domain code, run code-review-graph's impact analysis as a second opinion (complements Slither/Aderyn for contracts → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)).

```bash
# Detecta si un PR viola Screaming Architecture (crear folder técnico)
code-review-graph detect-changes --brief

# Muestra si el diff crea dependencies que apuntran outward
code-review-graph query callers_of <nombre-cualificado>
```

> **Instalación**: `code-review-graph` es un CLI **Python** (PyPI), no un paquete npm — `npx code-review-graph` no funciona. Instalar con `uv tool install code-review-graph` (o `pipx install code-review-graph`); el binario queda en PATH. Construir el grafo con `code-review-graph build`.
>
> **Dos capacidades que el CLI no expone**: `get_surprising_connections` (acoplamiento arquitectónico inesperado) y `get_bridge_nodes` (chokepoints por betweenness centrality) **siguen existiendo** como tools MCP del servidor (`code-review-graph serve`, v2.3.8), pero **no tienen subcomando en el CLI**. Este repo usa el CLI, así que la señal de acoplamiento sale de `architecture --detail-level standard` (aristas cross-community + warnings) y `communities --sort cohesion`. Si hiciera falta el cálculo exacto de betweenness, hay que ir a la superficie MCP.
>
> **Frescura**: el grafo vive en `.code-review-graph/` (gitignored, derivado). `status` avisa si se construyó en otro branch o en otra raíz; tras mover el repo o cambiar de rama, reconstruir con `code-review-graph build`.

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
