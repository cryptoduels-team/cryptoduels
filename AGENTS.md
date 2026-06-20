# AGENTS.md — OpenCode Skill Registry

## Skills — Auto-invocacion

Skills ubicadas en `.claude/skills/`. Para otros agentes, ejecutar `./skills/setup.sh --all` para crear symlinks.

### Meta-skills (orquestacion)

| Accion | Skill | Trigger |
|--------|-------|---------|
| agregar nuevo juego P2P | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de... |
| Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing | `agent-browser` |  |
| Use when the user asks to "critique this page," "add design annotations," "review the UI," "self-driving mode," "auto-annotate," or wants an AI agent to autonomously add design feedback annotations to a web page via the browser | `agentation-self-driving` |  |
| Use when relevant: Add Agentation visual feedback toolbar to a Next.js project | `agentation` |  |
| Use when cloning a new repo, onboarding, or evaluating third-party libraries | `analyze-new-repo` |  |
| revisar diff multidimension | `code-review` | revisar codigo o PR de forma agnostica al agente, sin plugins de Claude Code |
| implementar juego con elección del jugador | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para V... |
| Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment" | `deploy-to-vercel` |  |
| iniciar tarea compleja | `deprecated-enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de imp... |
| review PR enterprise | `deprecated-enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| iniciar tarea compleja | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de imp... |
| review PR enterprise | `enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests | `github-pr` |  |
| investigar tema nuevo | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Use when relevant: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels | `next-upgrade` |  |
| Use when relevant: Overrides default LLM truncation behavior | `full-output-enforcement` |  |
| Deploying apps/worker/ to Railway | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Run comprehensive security audit before mainnet deploy or after significant contract changes | `self-security-audit` |  |
| crear nueva skill | `skill-creator` | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| despues de crear o modificar una skill | `skill-sync` | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills, au... |
| Generate sprint journal after PR merge, enterprise review, or significant feature completion | `sprint-journal` |  |
| Setting up a subgraph for Ronin contracts | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Setting up or modifying turbo.json | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| actualizar skill existente | `update-skills` | cuando necesites actualizar skills existentes con informacion nueva |

### Zonas (AGENTS.md anidados)

Cada zona tiene su propio AGENTS.md con reglas + tabla de skills específica:

| Zona | Archivo | Scope |
|------|---------|-------|
| Contratos | `contracts/AGENTS.md` | Solidity, UUPS, VRF, Ronin |
| Frontend | `apps/web/AGENTS.md` | Next.js 16, React 19, Tailwind v4 |
| Backend | `apps/worker/AGENTS.md` | WebSocket, Redis, SIWE, matchmaking |
| Shared | `packages/shared/AGENTS.md` | Types, constants, validation |

Cargados automaticamente via `opencode.json` instructions glob patterns.

### Shared (scope: shared)

| Accion | Skill | Trigger |
|--------|-------|---------|
| disenar API REST/GraphQL/tRPC | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/... |
| implementar clean architecture | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| escribir codigo limpio | `clean-code` | cuando escribas codigo nuevo, revises calidad, o refactorices para claridad |
| Defining WebSocket message schemas | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| planificar estrategia de deploy | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, progressive rollout... |
| implementar tests E2E Playwright | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o estable... |
| implementar error handling | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| Use when relevant: Run adversarial browser tests against code changes | `expect` |  |
| crear workflows GitHub Actions | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees te... |
| implementar idempotencia | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once se... |
| implementar structured logging | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured lo... |
| Designing WebSocket message format | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| manejar USDC/precision decimal | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| configurar error tracking | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produc... |
| Defining SLIs and SLOs for the platform | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| configurar load tests k6 | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, stress tests... |
| gestionar secrets CI/CD | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Configuring security headers for Next.js | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| configurar Sentry | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o... |
| implementar state machine | `state-machine-patterns` | cuando implementes state machines, transitions, guards, lifecycle management ... |
| debuggear bugs | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de ... |
| implementar feature nueva | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| escribir tests unitarios/integracion | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| crear branded/nominal types | `typescript-advanced-types` | cuando implementes branded types, conditional/mapped types, APIs type-safe, A... |
| resolver issues complejos de TypeScript | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o t... |
| verificar antes de commit | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| analizar vulnerabilidades OWASP | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, SBOM, SLSA, S... |
| Trigger: When using Zod for validation - breaking changes from v3 | `zod-4` |  |

### Other (all)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Verifying skill compliance against codebase | `verify-skills` | cuando se quiere verificar que el proyecto cumple lo documentado en las skills |

### Other (fullstack)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Implementing Redis caching for the worker | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
