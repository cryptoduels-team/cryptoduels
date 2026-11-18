# clean-architecture — reference material

## Code Intelligence for Architecture Verification

SOLID principles and Screaming Architecture alone are not verifiable at build time without tooling. LLMs do not understand call graphs natively (Thoughtworks, "Code intelligence as agentic tooling", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/code-intelligence-as-agentic-tooling)); they need AST-based semantic tools. CryptoDuels uses **codegraph** for this — it builds a structural code knowledge graph with Tree-sitter, cross-community edges, and coupling violations at graph level, not just regex.

### architecture-drift (RULE — enforce in PR review)

Thoughtworks Radar Vol 34 ("Architecture drift reduction with LLMs", abr 2026 → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)) describes combining static analysis (Spectral/ArchUnit) with LLM assistance. CryptoDuels' equivalent:

| Comando | Qué verifica | Trigger |
|-------------|---------------|---------| 
| `codegraph callers <nombre-cualificado>` | Verifica que las dependencias solo apunten inward; si `duels/` tiene callers de `ws/` → violación del Dependency Rule | revisión de arquitectura |
| `codegraph impact <symbol>` | Impact radius de un símbolo (cuántas unidades afecta) | revisión de impacto |

Nota: las capacidades `communities` (detección de clusters/cohesión) y `architecture` (aristas cross-community, warnings de acoplamiento) **ya no están disponibles** — codegraph no expone detección de comunidades ni detección de coupling violations. Para Screaming Architecture se usa `codegraph callers <dominio-símbolo>` para probar que un símbolo de dominio no tiene callers desde una capa externa (ej. `ws/`), y `codegraph impact <símbolo>` para el radio de impacto. La señal de cohesión de comunidad se degradó.

```bash
# Verificar que un dominio no recibe llamadas de capas externas
codegraph callers matchmaking/JobMatcher
# Zero callers desde ws/, operator/, events/ → Dependency Rule cumple
```

### LLM-Assisted Architecture Review

When reviewing a PR that touches cross-domain code, run codegraph's impact analysis as a second opinion (complements Slither/Aderyn for contracts → [fuente](https://www.thoughtworks.com/radar/techniques/architecture-drift-reduction-with-llms)).

```bash
# Verifica si un símbolo del diff tiene callers desde capas externas
codegraph callers <nombre-cualificado>

# Impact radius de un símbolo
codegraph impact <symbol>
```

> **Instalación**: `codegraph` es un paquete **npm** (`@colbymchenry/codegraph`, v1.6.0, MIT, https://github.com/colbymchenry/codegraph). Exponen la herramienta del arnés `codegraph` con operaciones `init` / `query` / `explore`; la CLI expone `init`, `index`, `sync`, `status`, `query`, `explore`, `context`, `node`, `files`, `callers`, `callees`, `impact`, `affected`, `unlock`, `upgrade`, `telemetry`, `install`, `uninstall`, `daemon`. Construir el grafo con `codegraph init`.
>
> **Capacidades no expuestas**: `communities` (detección de clusters), `architecture` (aristas cross-community y warnings de acoplamiento), `detect-changes`, `refactor dead_code`, `large-functions` **no existen** en codegraph. La detección de cohesión de comunidad se perdió como capacidad — no hay equivalente. Para Screaming Architecture: `codegraph callers <símbolo>` prueba que un símbolo de dominio no tiene callers desde capas externas; `codegraph impact <símbolo>` da el radio de impacto.
>
> **Frescura**: el grafo vive en `.codegraph/` (gitignored, derivado). `codegraph status` avisa si el índice es stale; reconstruir con `codegraph init` tras mover el repo o cambiar de rama.
>
> **Nota Pi**: en Pi no hay watcher ni daemon — el arnés expone solo `init`, `query` y `explore`, nunca `sync`. `codegraph status` puede responder `✓ Index is up to date` mientras los archivos han quedado desalineados (medido: `sync` corrigió `Modified: 9 — 127 nodes` después de que `status` informara de que no había nada pendiente). Un `codegraph sync` (o `init`) manual por CLI es necesario después de cualquier edición antes de confiar en el grafo.

> **Nota**: Los LLMs no reemplazan herramientas AST — las complementan. Un LLM puede ejecutar las herramientas y reportar violaciones, pero las herramientas proporcionan los datos estructurales reales (llamadas reales, tipos, herencia). Combinar ambos es la práctica recomendada por Thoughtworks Radar.

## References

- **[references/hexagonal-architecture.md](references/hexagonal-architecture.md)** — Ports & adapters detallado, layer structure, testing strategy
- **[examples/nextjs-clean-architecture.md](examples/nextjs-clean-architecture.md)** — Complete example with DI wiring, use cases, and WebSocket adapter

## Related Skills

| Skill | Relationship |
|-------|-------------|
| `dependency-injection-node` | DI without frameworks — constructor injection and composition root. Directly implements the Dependency Inversion principle used here. Worker's `bootstrap.ts` is the composition root that wires all port implementations. |
| `event-driven-architecture` | Internal event bus (`apps/worker/src/infra/event-bus.ts`: `DuelResolved`, `DuelCreated`, `MatchmakingPaired`), CQRS lite, and event sourcing lite for startup recovery. Handlers implement SRP — one side effect per handler. |
| `state-machine-patterns` | `DuelStateMachine` (`packages/shared/src/types/duel-state-machine.ts`) is the canonical domain model for state transitions — pure logic, no infrastructure; la variante con guardas vive en `apps/worker/src/duels/domain/`. |
| `resilience-patterns` | Retry and circuit-breaker wrappers implement the same port interfaces — transparent to domain code. |
| `testing-patterns` | Unit tests for pure domain models (no mocks), integration tests mock port interfaces via DI. |
