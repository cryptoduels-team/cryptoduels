# AGENTS.md — Skill Registry

<!-- skill-sync:begin -->

## Skills — Auto-invocacion

Skills ubicadas en `.pi/skills/` (registro del proyecto). Pi las carga via `.pi/settings.json` ("skills": [".pi/skills"]) y expone los pipelines como slash commands en `.pi/prompts/`.

### Meta-skills (orquestacion)

| Accion | Skill | Trigger |
|--------|-------|---------|
| agregar nuevo juego P2P | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de... |
| Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing | `agent-browser` |  |
| Use when relevant: Add Agentation visual feedback toolbar to a Next.js project | `agentation` |  |
| Use when the user asks to \"critique this page,\" \"add design annotations,\" \"review the UI,\" \"self-driving mode,\" \"auto-annotate,\" or wants an AI agent to autonomously add design feedback annotations to a web page via the browser | `agentation-self-driving` |  |
| Use when cloning a new repo, onboarding, or evaluating third-party libraries | `analyze-new-repo` | analyze repo, new repo, repo walkthrough, onboard, what does this repo do, ar... |
| security audit | `bountyforge` | audit, bug bounty, check for vulns, find bugs, security review, CVSS, HackerO... |
| revisar diff multidimension | `code-review` | revisar codigo o PR de forma agnostica al agente |
| implementar juego con elección del jugador | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para V... |
| Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\" | `deploy-to-vercel` |  |
| iniciar tarea compleja | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de imp... |
| review PR enterprise | `enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests | `github-pr` |  |
| specs no claras | `grill-with-docs` | cuando las specs no esten claras, antes de empezar un feature nuevo, o necesi... |
| investigar tema nuevo | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Use when relevant: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels | `next-upgrade` |  |
| Use when relevant: Overrides default LLM truncation behavior | `full-output-enforcement` |  |
| Deploying apps/worker/ to Railway | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Run comprehensive security audit before mainnet deploy or after significant contract changes | `self-security-audit` |  |
| crear nueva skill | `skill-creator` | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| despues de crear o modificar una skill | `skill-sync` | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills, au... |
| Generate sprint journal after PR merge, enterprise review, or significant feature completion | `sprint-journal` |  |
| Setting up a subgraph for Ronin contracts | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| buscar codigo en el repo | `tgrep-exploration` | tgrep, code search, buscar codigo, explorar codigo, grep, ripgrep, indexar repo |
| Setting up or modifying turbo.json | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| actualizar skill existente | `update-skills` | cuando necesites actualizar skills existentes con informacion nueva |

### Contratos (scope: contracts)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when relevant: Run Cyfrin Aderyn static analysis as a second opinion to Slither | `aderyn-analysis` | aderyn, cyfrin, second opinion security, centralization risk, aderyn mcp, ade... |
| Use when relevant: GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity) | `blockchain-game-security` |  |
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| revisar seguridad de contratos | `contract-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, end... |
| deploy en Saigon/mainnet | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o hagas po... |
| Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge | `foundry-fuzz-testing` | fuzz, invariant test, forge test, foundry test, property testing, fuzzing sol... |
| Deploying or configuring Gnosis Safe on Ronin | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| run slither on contracts | `slither-analysis` | slither, static analysis, security scan solidity, vulnerability scan contract... |
| escribir contratos Solidity | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| escribir tests de contratos | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Writing UUPS upgradeable contracts | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |

### Backend (scope: worker, ws)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when relevant: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management | `chess-anti-cheat` | chess, anti-cheat, cheating, engine detection, Stockfish, ACPL, timing analys... |
| Implementing per-player mutex or locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Structuring worker services with dependency injection | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Designing internal event flow in the worker | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Implementing or modifying matchmaking queue logic | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing operator transaction sending | `operator-wallet-management` | cuando se implementa el operator wallet, se gestionan transacciones del backe... |
| Working with Redis data structures | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Implementing circuit breaker for RPC calls | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, inicialización d... |
| Implementing multi-step duel creation flow | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Implementing SIWE authentication flow | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Writing or debugging worker tests with Vitest | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| configurar servidor WebSocket | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backe... |
| testing WS security | `ws-security-testing` |  |

### Frontend (scope: frontend, lobby, games, wallet)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens | `accessibility` |  |
| diseño premium o tipo Apple | `apple-experience-design` | cuando diseñes UI premium, animaciones con física o spring, micro-interaccion... |
| Use when relevant: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics | `industrial-brutalist-ui` |  |
| diagnosticar Core Web Vitals | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Implementing game animations (coin flip, dice, higher/lower) | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| animar con GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, o animaciones scroll en la landing page |
| optimizar animación GSAP | `gsap-performance` | cuando optimices rendimiento de animaciones GSAP o investigues jank/fps |
| SplitText | `gsap-plugins` | cuando trabajes con plugins GSAP como SplitText, Flip, DrawSVG, MorphSVG, Mot... |
| integrar GSAP con React | `gsap-react` | cuando integres GSAP con React o Next.js, o configures animaciones GSAP en co... |
| ScrollTrigger | `gsap-scrolltrigger` | cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page |
| gsap.utils | `gsap-utils` | cuando uses utilidades matemáticas de GSAP para calcular valores de animación |
| construir landing page | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| crear paginas/layouts Next.js | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route... |
| Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag | `next-cache-components` |  |
| implementar rate limiting API | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| migrar a Next.js 16 | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI | `playwright-best-practices` |  |
| Setting up PWA for mobile users | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| verificar UI antes de ship | `qa-visual` | cuando hagas QA visual, smoke testing, visual regression, o verificacion de U... |
| Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.3 App Router | `react-component-testing` |  |
| Run react-doctor scan after editing React code in apps/web to catch correctness, performance, Next.js, and architecture regressions before commit; abort if score drops below the 95/100 floor | `react-doctor` |  |
| Use when relevant: Upgrades existing websites and apps to premium quality | `redesign-existing-projects` |  |
| instalar componentes shadcn/ui | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Rad... |
| Showing toast notifications to users | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| Use when relevant: Teaches the AI to design like a high-end agency | `high-end-visual-design` |  |
| inicializar Tailwind v4 + shadcn | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme in... |
| Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination | `tanstack-query` |  |
| Use when relevant: TanStack Table v9 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination | `tanstack-table` |  |
| Use when relevant: Senior UI/UX Engineer | `design-taste-frontend` |  |
| Use when relevant: Patrones de composicion React que escalan | `vercel-composition-patterns` |  |
| Use when relevant: Guia de optimizacion de rendimiento para React 19.2.8 y Next.js 16.3.0 basada en las directrices de Vercel Engineering | `vercel-react-best-practices` |  |
| revisar UI/UX | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |

### Shared (scope: shared)

| Accion | Skill | Trigger |
|--------|-------|---------|
| disenar API REST/GraphQL/tRPC | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/... |
| escribir feature Gherkin | `bdd-gherkin` | cuando escribas features Gherkin, step definitions Cucumber, o escenarios BDD... |
| implementar clean architecture | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| escribir codigo limpio | `clean-code` | cuando escribas codigo nuevo, revises calidad, o refactorices para claridad |
| check RGPD and CRA compliance status | `compliance-check` | cuando revises cumplimiento RGPD o CRA o actualices docs/compliance.md |
| Defining WebSocket message schemas | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| planificar estrategia de deploy | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, progressive rollout... |
| implementar tests E2E Playwright | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o estable... |
| implementar error handling | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| should we add this package | `evaluate-dependency` | cuando evalúes añadir o rechazar una librería/dependencia nueva |
| Use when relevant: Run adversarial browser tests against code changes | `expect-cli` |  |
| crear workflows GitHub Actions | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees te... |
| implementar idempotencia | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once se... |
| production is degraded, run the playbook | `incident-response` | cuando ocurra un incidente en producción o escribas un postmortem |
| implementar structured logging | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured lo... |
| Security audit of MCP server integration | `mcp-security` | cuando se integra, configura o audita servidores/clientes MCP |
| Designing WebSocket message format | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| manejar USDC/precision decimal | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| configurar error tracking | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produc... |
| Defining SLIs and SLOs for the platform | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| configurar load tests k6 | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, stress tests... |
| auditar seguridad RAG | `rag-security` | cuando analices RAG, vector stores, embeddings, semantic search, prompt injec... |
| gestionar secrets CI/CD | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Configuring security headers for Next.js | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| configurar Sentry | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o... |
| implementar state machine | `state-machine-patterns` | cuando implementes state machines, transitions, guards, lifecycle management ... |
| regenerate the docs index | `sync-project-docs` | cuando regeneres el índice de docs o marques vigencia documental |
| debuggear bugs | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de ... |
| implementar feature nueva | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| escribir tests unitarios/integracion | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| update the STRIDE threat model | `threat-model` | cuando modelices amenazas STRIDE o actualices el threat model del sistema |
| crear branded/nominal types | `typescript-advanced-types` | cuando implementes branded types, conditional/mapped types, APIs type-safe, A... |
| resolver issues complejos de TypeScript | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o t... |
| verificar antes de commit | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| analizar vulnerabilidades OWASP | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, SBOM, SLSA, S... |
| write a new ADR | `write-adr` | cuando escribas o registres un ADR en docs/adr/ |
| Trigger: When using Zod for validation - breaking changes from v3 | `zod-4` |  |

### Other (web3)

| Accion | Skill | Trigger |
|--------|-------|---------|
| conectar wallet con Tanto/Wagmi | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o jue... |
| verificar resultado de duelo contra blockchain | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelRe... |
| Displaying player addresses in lobby or duel screens | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Integrating Ronin Stash (Waypoint) keyless wallet | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint/Stash o se configura Gas Sponsoring |
| implementar approve USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobacion USDC, deposit flow, allowance, approve+transfe... |
| crear o modificar useWebSocket hook | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión aut... |

### Other (design)

| Accion | Skill | Trigger |
|--------|-------|---------|
| improve SEO | `seo` |  |

### Other (fullstack)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Implementing Redis caching for the worker | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |

### Other (all)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Verifying skill compliance against codebase | `verify-skills` | cuando se quiere verificar que el proyecto cumple lo documentado en las skills |

<!-- skill-sync:end -->

### Zonas (AGENTS.md anidados)

Cada zona tiene su propio AGENTS.md con reglas + tabla de skills específica:

| Zona | Archivo | Scope |
|------|---------|-------|
| Contratos | `contracts/AGENTS.md` | Solidity, UUPS, VRF, Ronin |
| Frontend | `apps/web/AGENTS.md` | Next.js 16, React 19, Tailwind v4 |
| Backend | `apps/worker/AGENTS.md` | WebSocket, Redis, SIWE, matchmaking |
| Shared | `packages/shared/AGENTS.md` | Types, constants, validation |

Cargados nativamente por Pi (AGENTS.md anidados por zona).

## Cuándo detenerse y preguntar al humano

Un agente actúa sin consultar mientras el trabajo sea reversible y el alcance esté autorizado. Estas son las excepciones:

| Situación | Qué se hace | Regla |
|---|---|---|
| Piden investigar, explicar, comparar, revisar o proponer | Solo-lectura: no se escribe hasta que se autorice el cambio | Harness (system prompt, `agent-routing`) |
| Tarea SUSTANCIAL (4+ archivos o cross-cutting) | Grill antes de implementar: una pregunta a la vez al director | `enforce-skills` §Paso 6.5 |
| Aparece un problema mayor que este PR en un archivo que se toca | ASK con coste estimado; si se difiere, se registra la deuda | `enforce-skills` §anti-aplazamiento |
| `enterprise-review` aplica un AUTO-FIX-SAFE o AUTO-FIX-REVIEW | Se aplica en silencio con sanity check y audit trail en Engram: **no** interrumpe | `enterprise-review/references/auto-fix-policy.md` |
| `enterprise-review` marca un finding ASK-CRITICAL o ASK-HIGH | Bloqueo síncrono: la decisión es del director antes de escribir | `enterprise-review/references/auto-fix-policy.md` |
| Duda entre un hecho y una decisión | El hecho del código se averigua; la decisión de producto se pregunta | `enforce-skills` §Paso 6.5 (item 4) |
| Secreto, path protegido o push a `main` | Denegación dura de `hooks-guard` (no pregunta) | `docs/HOOKS-INVENTORY.md` |
| Comando destructivo (`reset --hard`, `clean -fd`, force-push) | Diálogo ASK del host: el humano concede o deniega | `docs/HOOKS-INVENTORY.md` |

## Gentle-AI (integrado)

El CLI `gentle-ai` (v2.9.1) gobierna el lifecycle de review y el presupuesto de intentos SDD. Lo provee el paquete `gentle-pi` como binario package-local, en `~/.pi/agent/npm/node_modules/gentle-pi/.gentle-ai/<version>/gentle-ai.exe`: el instalador oficial no lo expone en el PATH ni instala un `gentle-ai` global, **asi que el comando desnudo `gentle-ai` no resuelve**. El paquete fija **una sola** version (`scripts/gentle-ai-installer.mjs`; queda registrada en `.gentle-ai/<version>/integrity.json`), asi que no hay version que elegir: **no uses `ls ... | tail -1`**, que ordena lexicograficamente y eligiria `v2.9.1` sobre `v2.10.0`. Invocalo por ruta: `GA="$(ls -d "$HOME"/.pi/agent/npm/node_modules/gentle-pi/.gentle-ai/*/gentle-ai.exe)"; "$GA" review mode status`. En Pi el dueno nativo es la extension (slash `/gentle:*` y tools `gentle_review`). Mantener al dia con `pi update npm:gentle-pi` y despues `"$GA" sync`. El flujo de review nativo (`review status → start → capture-result` → cierre automatico en el ultimo capture-result; `finalize` retirado en rc.1) lo ejecuta `enterprise-review`; el presupuesto de apply/verify lo ejecuta `enforce-skills` via `sdd-attempt acquire/settle`. Delivery = política ordinaria del repo (receipts retirados en rc.1). Kill switch del usuario: `"$GA" review mode enable|disable|status`; el scope `clone` solo puede **vetar**, nunca encender — para activar RDD hace falta `--scope global`.
