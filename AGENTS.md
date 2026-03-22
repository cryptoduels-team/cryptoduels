# AGENTS.md — Coding Standards for GGA Review

## General

- Code and identifiers in English. UI text in Spanish.
- Max 400 lines per file.
- No over-engineering. Only add what's directly requested.
- No unnecessary comments, docstrings, or type annotations on unchanged code.
- Prefer editing existing files over creating new ones.

## TypeScript / JavaScript

- `strict: true` always. No implicit `any` — use `unknown` + type guards.
- Prefer `interface` for object shapes, `type` for unions/complex types.
- No barrel exports (`index.ts` re-exporting everything) — causes bundle bloat.
- Use `satisfies` for constraint validation preserving literal types.
- Exhaustive checks with `never` in switch statements.
- No `as` casting without justification — prefer discriminated unions.

## React / Next.js

- Default to Server Components. Only `'use client'` when interactivity needed.
- Push `'use client'` boundaries as far down as possible.
- Use Server Actions for mutations, Route Handlers only for public APIs/webhooks.
- All request APIs are async: `await cookies()`, `await headers()`, `await params`.
- Use `proxy.ts` not `middleware.ts` (Next.js 16).
- Always `next/link` for internal navigation, never `<a href>`.
- No `dangerouslySetInnerHTML` with user data.
- Wrap `useSearchParams()` in `<Suspense>`.

## Solidity (Ronin)

- Custom errors only, no `require` with strings.
- Checks-effects-interactions pattern always.
- `initialize()` not constructor (UUPS proxy).
- No `selfdestruct`, no `returnbomb`.
- Only UUPS proxy — TransparentProxy broken on Ronin.
- Re-verify balances atomically in `createDuel()` (race condition with `withdraw()`).
- Verify `duel.status == ACTIVE` in VRF callback (late callbacks).
- `withdraw()` and `cancelDuel()` must NEVER be paused.

## Security

- No hardcoded secrets or API keys.
- Input validation at system boundaries (user input, external APIs).
- No command injection, XSS, SQL injection (OWASP Top 10).
- USDC: always BigInt, never floating point. `parseUnits`/`formatUnits` for display.
- Exact USDC approval (never unlimited).

## Naming

- No casino terminology: never "bet/gamble/wager". Always "duel/challenge/entry fee/prize pool".
- Fee wallets `feeReceiverRON` and `feeReceiverTreasury` are IMMUTABLE.

## Testing

- Bug fix: test that fails FIRST, then fix.
- Tests must hit real database/blockchain, not mocks (for integration tests).
- `loadFixture` for Hardhat test setup.

## Git

- Conventional Commits required.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.

---

## Skills — Auto-invocacion

Skills ubicadas en `.claude/skills/`. Para otros agentes, ejecutar `./skills/setup.sh --all` para crear symlinks.

### Scope: root

| Accion | Skill | Trigger |
|--------|-------|---------|
| Agregar nuevo juego P2P | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo |
| Modificar GameResolver.sol | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo |
| Crear plugin de juego | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo |
| Extender tipos de duelo | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo |
| Iniciar tarea compleja | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar |
| Cargar skills antes de implementar | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar |
| Verificar skills relevantes | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar |
| Review PR enterprise | `enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| Validar production-ready | `enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| Auditar calidad de codigo | `enterprise-review` | cuando hagas review de PR enterprise o necesites validacion production-ready |
| Investigar tema nuevo | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Crear skill de produccion | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Generar conocimiento con Context7/web | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Deploying apps/worker/ to Railway | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Configuring Railway services or networking | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Setting up Railway CLI or GitHub integration | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Troubleshooting Railway deployments or logs | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Crear nueva skill | `skill-creator` | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| Documentar patron repetitivo | `skill-creator` | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| Agregar instrucciones de agente | `skill-creator` | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| Despues de crear o modificar una skill | `skill-sync` | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills |
| Regenerar tablas auto-invoke en AGENTS.md | `skill-sync` | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills |
| Sincronizar skills entre agentes | `skill-sync` | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills |
| Setting up a subgraph for Ronin contracts | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Building leaderboards or duel history features | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Writing GraphQL queries for indexed data | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Deploying subgraph to The Graph Studio | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Setting up or modifying turbo.json | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| Configuring workspace dependencies | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| Running selective builds with --filter | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| Setting up CI/CD for monorepo | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| Actualizar skill existente | `update-skills` | cuando necesites actualizar skills existentes con informacion nueva |
| Detectar drift de versiones | `update-skills` | cuando necesites actualizar skills existentes con informacion nueva |
| Sincronizar best practices | `update-skills` | cuando necesites actualizar skills existentes con informacion nueva |
| Ejecutar shipping pipeline completo | `ship` | /ship, shipping pipeline |
| Invocar `/ship` para release | `ship` | /ship, shipping pipeline |

### Scope: contracts

| Accion | Skill | Trigger |
|--------|-------|---------|
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Testing accounting balance invariants | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Fuzz testing VRF callback edge cases | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Setting up Foundry invariant test suite | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Preparing contracts for external security audit | `contract-security-audit-prep` | cuando se prepara el proyecto para auditoría de seguridad externa |
| Writing NatSpec documentation for audit | `contract-security-audit-prep` | cuando se prepara el proyecto para auditoría de seguridad externa |
| Running pre-audit automated security checks | `contract-security-audit-prep` | cuando se prepara el proyecto para auditoría de seguridad externa |
| Selecting audit firm and defining scope | `contract-security-audit-prep` | cuando se prepara el proyecto para auditoría de seguridad externa |
| Revisar seguridad de contratos | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Analizar vulnerabilidades DeFi | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Preparar auditoria | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Hardening de smart contracts | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Ejecutar Slither/Mythril/Echidna | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Deploy en Saigon/mainnet | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2 |
| Verificar en Sourcify | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2 |
| Configurar post-deploy (setTier, ownership) | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2 |
| Preparar migration L2/OP Stack | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2 |
| Deploying or configuring Gnosis Safe on Ronin | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Transferring contract ownership to multisig | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Executing UUPS upgrades via Safe | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Setting up multisig governance for contracts | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Escribir contratos Solidity | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Deploy en Ronin/Saigon | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Integrar VRF | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Proxy UUPS con hardhat-deploy | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Verificar en Sourcify | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Escribir tests de contratos | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Configurar coverage/gas report | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Testear upgrades UUPS | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Crear fixtures y mocks | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Ejecutar hardhat test | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Writing UUPS upgradeable contracts | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |
| Deploying proxy contracts with hardhat-deploy | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |
| Executing contract upgrades | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |
| Checking storage layout compatibility | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |

### Scope: backend

| Accion | Skill | Trigger |
|--------|-------|---------|
| Implementing Redis caching for the worker | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Caching player balances or game configurations | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Setting up cache invalidation strategies | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Optimizing repeated RPC queries with caching | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Implementing per-player mutex or locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Preventing matchmaking race conditions | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Bounding concurrent operator transactions | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Using Redis distributed locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Structuring worker services with dependency injection | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Creating testable services with injected dependencies | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Setting up the composition root (main entry point) | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Defining interfaces for external dependencies | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Designing internal event flow in the worker | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Implementing domain events with side effects | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Separating commands from queries (CQRS) | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Reconstructing state from on-chain events | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing event listener with reconnection | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Processing DuelCreated/DuelResolved events | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Recovering missed events after worker restart | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing operator transaction sending | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Managing nonces for concurrent transactions | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Handling stuck or failed transactions | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Monitoring operator wallet balance | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Rotating operator keys | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Working with Redis data structures | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Building leaderboards with sorted sets | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Implementing pub/sub for multi-instance workers | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Optimizing Redis operations with pipelining | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Implementing per-player rate limiting in the worker | `redis-rate-limiting` | cuando se implementa rate limiting en el backend worker |
| Choosing rate limiting algorithm for WebSocket messages | `redis-rate-limiting` | cuando se implementa rate limiting en el backend worker |
| Writing Redis Lua scripts for atomic rate checks | `redis-rate-limiting` | cuando se implementa rate limiting en el backend worker |
| Configuring message-type-specific rate limits | `redis-rate-limiting` | cuando se implementa rate limiting en el backend worker |
| Implementing circuit breaker for RPC calls | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Adding timeout and retry logic to external calls | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Setting up graceful shutdown for the worker | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Designing health check endpoints | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Implementing worker startup initialization sequence | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Implementing multi-step duel creation flow | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Handling VRF timeout with compensation | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Designing rollback for failed transactions | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Persisting saga state for crash recovery | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Implementing SIWE authentication flow | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Setting up WebSocket authentication | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Managing nonces and session tokens | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Validating Ronin Waypoint JWT tokens | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Configurar servidor WebSocket | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Implementar auth SIWE | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Manejar heartbeat/reconnect | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Suscribir eventos on-chain | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Implementar matchmaking real-time | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Implementing or modifying matchmaking queue logic | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Adding or changing duel pairing algorithm | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Handling player disconnect/reconnect in queue | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Preventing double-match or double-join races | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Transitioning from queue state to active duel | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Writing or debugging worker tests with Vitest | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Mocking viem clients or contract interactions in tests | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Mocking ws WebSocket server or connections in tests | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Testing heartbeat, queue timeouts, or reconnect with fake timers | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Detecting async leaks or unclosed handles in tests | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Implementing nonce assignment for concurrent operator transactions | `nonce-management` | cuando se gestionan nonces del operator wallet o se recuperan transacciones atascadas |
| Recovering stuck or gapped transactions on Ronin | `nonce-management` | cuando se gestionan nonces del operator wallet o se recuperan transacciones atascadas |
| Configuring EIP-1559 gas parameters for operator sends | `nonce-management` | cuando se gestionan nonces del operator wallet o se recuperan transacciones atascadas |
| Monitoring RON balance and VRF fee reserve | `nonce-management` | cuando se gestionan nonces del operator wallet o se recuperan transacciones atascadas |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Replaying on-chain events from last checkpoint block | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Reconciling Redis queue state with on-chain duel state | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Handling VRF callbacks that arrived while worker was down | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Setting up readiness gates before accepting WebSocket connections | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Implementing graceful shutdown for the worker process | `graceful-shutdown-node` | cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker |
| Handling SIGTERM or SIGINT signal registration | `graceful-shutdown-node` | cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker |
| Draining WebSocket connections before restart | `graceful-shutdown-node` | cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker |
| Flushing operator nonce queue on shutdown | `graceful-shutdown-node` | cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker |
| Configuring Railway deploy drain period | `graceful-shutdown-node` | cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker |

### Scope: frontend

| Accion | Skill | Trigger |
|--------|-------|---------|
| Diagnosticar Core Web Vitals | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Optimizar LCP/INP/CLS | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Mejorar ranking Google | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Analizar metricas de rendimiento | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Conectar wallet con Tanto/Wagmi | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| Implementar deposit/withdraw USDC | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| Crear plugin de juego frontend | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| Manejar transacciones UX | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| Integrar WebSocket client + SIWE | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| Implementing game animations (coin flip, dice, higher/lower) | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| Coordinating animations with VRF/async results | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| Building winner/loser feedback sequences | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| Optimizing Framer Motion performance on mobile | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| Construir landing page | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| Optimizar conversion/CTA | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| Disenar hero section | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| Crear pagina de marketing Web3 | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| Crear paginas/layouts Next.js | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers |
| Implementar data fetching patterns | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers |
| Configurar metadata/SEO | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers |
| Optimizar imagenes/fonts | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers |
| Implementar rate limiting API | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| Proteger contra DDoS/abuso | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| Configurar throttling por usuario/IP | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| Integrar proxy.ts con rate limiting | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| Migrar a Next.js 16 | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Troubleshoot cambios de v16 | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Configurar proxy.ts (ex middleware) | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Usar Turbopack en dev/build | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Setting up PWA for mobile users | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| Configuring web app manifest | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| Optimizing touch interactions for mobile gaming | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| Integrating Ronin Waypoint keyless wallet | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Configuring Gas Sponsoring for Waypoint users | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Setting up fiat on-ramp deposit flow | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Validating Waypoint JWT tokens on backend | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Displaying player addresses in lobby or duel screens | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Resolving .ron names from addresses | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Formatting wallet addresses for display | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Instalar componentes shadcn/ui | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI |
| Personalizar tema/colores | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI |
| Construir con shadcn blocks | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI |
| Elegir primitivos Radix vs Base UI | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI |
| Showing toast notifications to users | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| Displaying duel results or transaction feedback | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| Setting up notification system in Next.js | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| Inicializar Tailwind v4 + shadcn | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline |
| Arreglar colores/dark mode | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline |
| Migrar de Tailwind v3 a v4 | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline |
| Resolver errores Turbopack CSS | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline |
| Revisar UI/UX | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| Auditar accesibilidad | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| Verificar best practices de diseno | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| Revisar compliance web guidelines | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| QA visual en browser | `qa-visual` | qa-visual, agent-browser, visual QA, smoke test, responsive, a11y |
| Smoke test responsive/a11y | `qa-visual` | qa-visual, agent-browser, visual QA, smoke test, responsive, a11y |
| Ejecutar `/qa-visual` manual | `qa-visual` | qa-visual, agent-browser, visual QA, smoke test, responsive, a11y |
| crear o modificar useWebSocket hook | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS |
| implementar reconexión automática WebSocket | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS |
| autenticar WebSocket con SIWE desde frontend | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS |
| crear WebSocketProvider o contexto WS | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS |
| implementar cola de mensajes offline | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS |
| verificar resultado de duelo contra blockchain | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend |
| implementar useVerifyDuelResult | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend |
| watch DuelResolved event en React | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend |
| seed interpretation por game type en frontend | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend |
| implementar approve USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| deposit flow con ERC-20 approval | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| manejar allowance antes de deposit | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| approve + deposit en 2 pasos | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| revocar aprobación USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |

#### GSAP

| Accion | Skill | Trigger |
|--------|-------|---------|
| Crear tweens o timelines GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, easing, contexto GSAP, CSS vars, o SSR con GSAP |
| Configurar easing o CSS vars con GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, easing, contexto GSAP, CSS vars, o SSR con GSAP |
| Usar useGSAP o contextSafe en React | `gsap-react` | cuando integres GSAP con React/Next.js, useGSAP hook, registro de plugins, o App Router |
| Registrar plugins GSAP en App Router | `gsap-react` | cuando integres GSAP con React/Next.js, useGSAP hook, registro de plugins, o App Router |
| Implementar scroll animations con ScrollTrigger | `gsap-scrolltrigger` | cuando implementes scroll animations, pin, scrub, batch, o secciones de landing page animadas |
| Configurar pin, scrub, o batch en ScrollTrigger | `gsap-scrolltrigger` | cuando implementes scroll animations, pin, scrub, batch, o secciones de landing page animadas |
| Usar SplitText, ScrambleText, Flip o Draggable | `gsap-plugins` | cuando uses plugins GSAP premium: SplitText, ScrambleText, Flip, Draggable, u Observer |
| Implementar flip animations o drag-and-drop GSAP | `gsap-plugins` | cuando uses plugins GSAP premium: SplitText, ScrambleText, Flip, Draggable, u Observer |
| Usar clamp, mapRange, random o snap de GSAP | `gsap-utils` | cuando uses utilidades GSAP: clamp, mapRange, random, snap, o distribute |
| Distribuir animaciones con gsap.utils | `gsap-utils` | cuando uses utilidades GSAP: clamp, mapRange, random, snap, o distribute |
| Optimizar rendimiento de animaciones GSAP | `gsap-performance` | cuando optimices animaciones GSAP: transforms, will-change, mobile, o cleanup en React |
| Limpiar animaciones GSAP en React/cleanup | `gsap-performance` | cuando optimices animaciones GSAP: transforms, will-change, mobile, o cleanup en React |

### Scope: shared

| Accion | Skill | Trigger |
|--------|-------|---------|
| Disenar API REST/GraphQL/tRPC | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginacion |
| Definir response formats | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginacion |
| Implementar versionado API | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginacion |
| Configurar paginacion | `api-patterns` | cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginacion |
| Implementar clean architecture | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| Desacoplar servicios | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| Separar logica de dominio | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| Crear arquitectura testeable | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| Escribir codigo limpio | `clean-code` | cuando escribas codigo nuevo, revises calidad, o refactorices para claridad |
| Revisar calidad de codigo | `clean-code` | cuando escribas codigo nuevo, revises calidad, o refactorices para claridad |
| Refactorizar para claridad | `clean-code` | cuando escribas codigo nuevo, revises calidad, o refactorices para claridad |
| Defining WebSocket message schemas | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| Validating API input or blockchain event data | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| Creating shared validation schemas | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| Handling validation errors for clients | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| Planificar estrategia de deploy | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout |
| Configurar canary/blue-green | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout |
| Implementar rollback instantaneo | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout |
| Progressive rollout con observabilidad | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout |
| Implementar tests E2E Playwright | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estandares |
| Debuggear tests flaky | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estandares |
| Configurar test automation | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estandares |
| Establecer testing standards | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estandares |
| Implementar error handling | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| Disenar error propagation | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| Crear Result/Either types | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| Mejorar resiliencia de aplicacion | `error-handling-patterns` | cuando implementes error handling, Result types, o degradacion graceful |
| Crear workflows GitHub Actions | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates |
| Configurar CI/CD automatizado | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates |
| Crear workflow templates reutilizables | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates |
| Automatizar testing/build/deploy | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates |
| Implementar idempotencia | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics |
| Disenar operaciones retry-safe | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics |
| Deduplicar VRF callbacks | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics |
| Exactly-once en WebSocket handlers | `idempotency-patterns` | cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics |
| Implementar structured logging | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured logging |
| Disenar canonical log lines | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured logging |
| Configurar wide events | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured logging |
| Mejorar debugging con logs | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured logging |
| Designing WebSocket message format | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| Adding new message types to the protocol | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| Implementing request/response over WebSocket | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| Versioning message protocol for compatibility | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| Manejar USDC/precision decimal | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| Calcular fees/distribuciones | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| Formatear/parsear unidades | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| Serializar BigInt | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits |
| Configurar error tracking | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produccion |
| Implementar monitoring produccion | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produccion |
| Crear alertas/dashboards | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produccion |
| Integrar Vercel Analytics/Speed Insights | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de produccion |
| Defining SLIs and SLOs for the platform | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| Implementing custom metrics for the worker | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| Setting up alerting thresholds | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| Designing observability dashboards | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| Configurar load tests k6 | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, o stress tests |
| Establecer performance budgets | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, o stress tests |
| Analizar bundle size | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, o stress tests |
| Medir latencia/throughput | `performance-load-testing` | cuando hagas load testing, performance budgets, bundle analysis, o stress tests |
| Gestionar secrets CI/CD | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Configurar secret scanning | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Implementar Vault/GitHub Secrets | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Securizar variables de entorno | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Configuring security headers for Next.js | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| Setting up WebSocket origin validation | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| Implementing per-player rate limiting | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| Validating environment variables at startup | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| Configurar Sentry | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay |
| Capturar errores/exceptions | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay |
| Implementar structured logging Sentry | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay |
| Configurar Session Replay/crons | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay |
| Implementar state machine | `state-machine-patterns` | cuando implementes state machines, transition maps, guards, o lifecycle management |
| Disenar transition maps | `state-machine-patterns` | cuando implementes state machines, transition maps, guards, o lifecycle management |
| Validar cambios de estado | `state-machine-patterns` | cuando implementes state machines, transition maps, guards, o lifecycle management |
| Gestionar lifecycle de duelos | `state-machine-patterns` | cuando implementes state machines, transition maps, guards, o lifecycle management |
| Debuggear bugs | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes |
| Investigar test failures | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes |
| Encontrar root cause | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes |
| Analizar comportamiento inesperado | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes |
| Implementar feature nueva | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| Corregir bug | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| Escribir test primero | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| Ciclo red-green-refactor | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir codigo |
| Escribir tests unitarios/integracion | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| Implementar estrategias de mocking | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| Disenar test pyramid | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| Configurar test infrastructure | `testing-patterns` | cuando escribas tests unitarios, de integracion, o estrategias de mocking |
| Crear tipos condicionales/mapped | `typescript-advanced-types` | cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe |
| Disenar APIs type-safe | `typescript-advanced-types` | cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe |
| Implementar discriminated unions | `typescript-advanced-types` | cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe |
| Crear type utilities reutilizables | `typescript-advanced-types` | cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe |
| Resolver issues complejos de TypeScript | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o type gymnastics |
| Optimizar build performance TS | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o type gymnastics |
| Migrar entre versiones TypeScript | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o type gymnastics |
| Decisiones arquitecturales TS | `typescript-expert` | cuando trabajes con TypeScript avanzado, migracion TS, build performance, o type gymnastics |
| Verificar antes de commit | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| Confirmar que tests pasan | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| Validar antes de crear PR | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| Evidencia antes de afirmaciones | `verification-before-completion` | cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR |
| Analizar vulnerabilidades OWASP | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, o mapees superficie de ataque |
| Evaluar supply chain security | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, o mapees superficie de ataque |
| Mapear superficie de ataque | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, o mapees superficie de ataque |
| Priorizar riesgos de seguridad | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, o mapees superficie de ataque |
