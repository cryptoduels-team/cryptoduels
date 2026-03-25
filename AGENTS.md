# AGENTS.md — Coding Standards for GGA Review

## General

- Code and identifiers in English. UI text in Spanish (español de España, norma RAE).
- Spanish capitalization: only the first word of a title/heading is capitalized, never title case. "Cara o cruz", not "Cara o Cruz". "Tarifa de entrada", not "Tarifa de Entrada".
- Max 400 lines per file.
- **Screaming architecture**: folders named by business domain (`duels/`, `games/`, `wallet/`, `lobby/`, `matchmaking/`, `history/`, `auth/`), NEVER by technical layer. Forbidden at workspace root: `components/`, `services/`, `utils/`, `helpers/`, `hooks/`, `lib/` (except `src/shared/` and `src/lib/` which are the designated cross-cutting locations).
- No over-engineering. Only add what's directly requested.
- No unnecessary comments, docstrings, or type annotations on unchanged code.
- Prefer editing existing files over creating new ones.
- No TODOs, FIXMEs, or placeholder comments in committed code — complete the work or open a GitHub issue.
- No `console.log` residual — use structured logging (`console.error` with JSON) or remove entirely.

## TypeScript / JavaScript

- `strict: true` always. No implicit `any` — use `unknown` + type guards.
- Prefer `interface` for object shapes, `type` for unions/complex types.
- No barrel exports (`index.ts` re-exporting everything) — causes bundle bloat.
- Use `satisfies` for constraint validation preserving literal types.
- Exhaustive checks with `never` in switch statements.
- No `as` casting without justification — prefer discriminated unions.
- No `enum` keyword — use `as const` object + union type (`typeof X[keyof typeof X]`). Tree-shakeable, no runtime overhead.
- `import type` mandatory for type-only imports — enforces erasure at compile time.
- `forwardRef` is obsolete — React 19 passes `ref` directly as a prop. (BLOCKER)

## React / Next.js

- Default to Server Components. Only `'use client'` when interactivity needed.
- Push `'use client'` boundaries as far down as possible.
- Use Server Actions for mutations, Route Handlers only for public APIs/webhooks.
- All request APIs are async: `await cookies()`, `await headers()`, `await params`.
- Use `proxy.ts` not `middleware.ts` (Next.js 16).
- Always `next/link` for internal navigation, never `<a href>`.
- No `dangerouslySetInnerHTML` with user data.
- Wrap `useSearchParams()` in `<Suspense>`.
- No `useEffect` for data fetching — use TanStack Query or Server Components.
- Error boundaries mandatory on routes handling funds (wallet, duel, deposit, withdraw).
- `aria-live` mandatory on components displaying game results or transaction status.
- HTML semántico: `<button>` for actions, `<a>` for navigation, `<nav>`, `<main>`, `<section>` for landmarks.
- `min-h-[100dvh]` instead of `h-screen` (iOS Safari viewport bug).
- Zero hex literals in className — all colors via design system tokens. If a token is missing, create it in `globals.css` first.

## Solidity (Ronin)

- Custom errors only, no `require` with strings.
- Checks-effects-interactions pattern always.
- `initialize()` not constructor (UUPS proxy).
- No `selfdestruct`, no `returnbomb`.
- Only UUPS proxy — TransparentProxy broken on Ronin.
- Re-verify balances atomically in `createDuel()` (race condition with `withdraw()`).
- Verify `duel.status == ACTIVE` in VRF callback (late callbacks).
- `withdraw()` and `cancelDuel()` must NEVER be paused.
- Emit events for EVERY operation that moves funds or changes state — events are the on-chain audit trail.
- NEVER `block.timestamp` or `block.number` as randomness source — only VRF. (BLOCKER — miner-influenceable.)
- Commit-reveal: hash choice BEFORE requesting VRF, never after. Reveal phase must set `revealed` flag atomically with check-effects. (BLOCKER)
- No `approve()` to change existing allowance — use `safeIncreaseAllowance`/`safeDecreaseAllowance` to prevent race condition. (BLOCKER)

## Security

- No hardcoded secrets or API keys.
- Input validation at system boundaries (user input, external APIs).
- No command injection, XSS, SQL injection (OWASP Top 10).
- USDC: always BigInt, never floating point. `parseUnits`/`formatUnits` for display.
- Exact USDC approval (never unlimited).
- NEVER `Math.random()`, `Date.now()`, or `BigInt(Date.now())` for seed/randomness — use `crypto.getRandomValues`. In production, ONLY VRF on-chain seed. (BLOCKER — Date.now() is biased toward even numbers, corrupting game fairness.)
- Mock files MUST call `assertMockMode()` at module scope — prevents mock data execution in production builds. (BLOCKER — mock data in production shows fake balances/results.)
- URL params affecting game logic or funds MUST be validated with type guards — NEVER `Number(param ?? '0')` without checking range and registry existence. Invalid → redirect. (BLOCKER — NaN propagation, out-of-range tiers.)
- BigInt math: multiply BEFORE divide — `(a * b) / c`, NEVER `a * (b / c)`. Early truncation loses precision on USDC 6-decimal amounts. (BLOCKER — fee miscalculation accumulates over thousands of duels.)
- Code touching funds (deposit, withdraw, fee, prize, escrow) MUST have `// @security` comment explaining the flow and validations. (WARNING — Google standard: security-critical paths are self-documented for reviewers.)
- NEVER trust WebSocket data alone for displaying results with fund implications — always verify against on-chain event. WS is optimistic, chain is canonical. (BLOCKER — compromised WS could show fake results.)
- Static configuration registries (game registry, tier config, fee tables) MUST use `Object.freeze()` — prevents runtime mutation via browser console. (WARNING — defense in depth.)
- No `target="_blank"` without `rel="noopener noreferrer"` on external links. (WARNING)
- Redirect URLs validated against allow-list — NEVER redirect to unvalidated external URLs. (BLOCKER)
- CSP nonce must be generated per-request in `proxy.ts`, never static. `unsafe-eval` forbidden in production. (BLOCKER)
- HSTS header: `max-age=63072000; includeSubDomains; preload`. (BLOCKER)
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`. (WARNING)
- WebSocket: validate `Origin` header on upgrade — deny unknown origins. `maxPayload: 64KB`. (BLOCKER)
- WS rate-limit per `(playerId, messageType)` — reject floods. (BLOCKER)
- SIWE tokens MUST include `expirationTime`; verify `domain`, `uri`, `chainId` on server. Nonce server-generated, session-bound. (BLOCKER)
- Tokens/nonces in `httpOnly` cookies, NEVER `localStorage`. Cookies: `SameSite=Strict` + `Secure` + `httpOnly`. (BLOCKER)
- Server Actions MUST verify `session.playerId` before mutating state — no trust in client-provided identity. (BLOCKER)
- Player wallet address ONLY from `useAccount()` — never from URL params or WS messages. (BLOCKER)
- UI MUST show exact approval amount — "Aprobar ∞" prohibited. Revoke allowance after deposit. (WARNING)
- Worker is authoritative — client sends intent, never outcome. State machine in worker rejects out-of-sequence messages. (BLOCKER)
- Never expose full opponent wallet address before match confirmation. (WARNING)
- `perMessageDeflate: false` on WS in production — prevents CRIME compression attack. (WARNING)
- Never log WS payloads or auth tokens — log connection events only. (WARNING)
- Next.js version MUST be checked against security advisories before each production deploy. Pin exact version, not `^`. CVE-2026-27979 (DoS), CVE-2025-55182 (RCE CVSS 10.0) affected 16.0–16.1.6. (BLOCKER)
- Smart contract invariants MUST have fuzz/property-based tests (Foundry `forge invariant` or Echidna). Unit tests alone are insufficient per OWASP SC 2026 — Business Logic flaws caused $905M in losses. (BLOCKER)
- Operator wallet: volume cap per period + key rotation plan. Compromised operator key = ability to call `createDuel` on behalf of any player. (WARNING)

## Naming

- No casino terminology: never "bet/gamble/wager". Always "duel/challenge/entry fee/prize pool".
- Fee wallets `feeReceiverRON` and `feeReceiverTreasury` are IMMUTABLE.

## Testing

- Bug fix: test that fails FIRST, then fix.
- Tests must hit real database/blockchain, not mocks (for integration tests).
- `loadFixture` for Hardhat test setup.
- No `.only` or `.skip` in committed tests — blocks CI and hides failures. (BLOCKER)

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
| Implementar juego con elección del jugador | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant |
| Patron commit-reveal para RPS | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant |
| Rock Paper Scissors con elección real | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant |
| Running browser-use or bu CLI commands | `browser-use-cli` | when running browser-use or bu CLI commands, verifying dev server visually, taking QA screenshots, or automating browser interactions during development |
| Crear Pull Request con descripcion de calidad | `github-pr` | cuando crees un PR, escribas descripcion de PR, prepares commits para review, o uses gh pr create |
| Escribir titulo y body de PR convencional | `github-pr` | cuando crees un PR, escribas descripcion de PR, prepares commits para review, o uses gh pr create |
| Deploying apps/web/ to Vercel | `deploy-to-vercel` | cuando se deploya el frontend a Vercel, se crea preview deployment, o se configura el proyecto en Vercel |
| Creating Vercel preview or production deployment | `deploy-to-vercel` | cuando se deploya el frontend a Vercel, se crea preview deployment, o se configura el proyecto en Vercel |
| Revisar seguridad full-stack (WS, CSP, SIWE, ERC-20, anti-cheat) | `blockchain-game-security` | cuando revises PRs con seguridad, implementes auth/sesion, cambies CSP/headers, modifiques flujos de aprobacion USDC, o hardenes paths de fondos |
| Implementar o auditar headers HTTP de seguridad | `blockchain-game-security` | cuando configures CSP, HSTS, X-Content-Type-Options u otros security headers en proxy.ts |
| Hardening de sesiones SIWE y nonces | `blockchain-game-security` | cuando implementes autenticacion SIWE, session fixation, replay attacks, o nonce management en el worker |
| Validar rate limiting de mensajes WebSocket | `blockchain-game-security` | cuando configures rate limiting de WS, CSWSH prevention, o message validation en el worker |
| Revisar flujo de aprobacion ERC-20 USDC | `blockchain-game-security` | cuando cambies approve(), allowance, o flujo de deposito USDC en el frontend |
| Visual verification of dev server after npm run dev | `browser-use-cli` | when running browser-use or bu CLI commands, verifying dev server visually, taking QA screenshots, or automating browser interactions during development |
| QA screenshot of wallet connect or deposit flow | `browser-use-cli` | when running browser-use or bu CLI commands, verifying dev server visually, taking QA screenshots, or automating browser interactions during development |
| Autonomously critique a web page with design annotations | `agentation-self-driving` | cuando el usuario pida "critique this page", "add design annotations", "self-driving mode", o "auto-annotate" |
| Add Agentation visual feedback toolbar to Next.js | `agentation` | cuando instales o configures el toolbar de Agentation en el proyecto |

### Scope: contracts

| Accion | Skill | Trigger |
|--------|-------|---------|
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Testing accounting balance invariants | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Fuzz testing VRF callback edge cases | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Setting up Foundry invariant test suite | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Revisar seguridad de contratos | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Analizar vulnerabilidades DeFi | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Hardening de smart contracts | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Ejecutar Slither/Mythril/Echidna | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Preparing contracts for external security audit | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Writing NatSpec documentation for audit | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Running pre-audit automated security checks | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
| Selecting audit firm and defining scope | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos |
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
| Implementing per-player rate limiting in the worker | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Choosing rate limiting algorithm for WebSocket messages | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Writing Redis Lua scripts for atomic rate checks | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Configuring message-type-specific rate limits | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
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
| Implementing nonce assignment for concurrent operator transactions | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Recovering stuck or gapped transactions on Ronin | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Configuring EIP-1559 gas parameters for operator sends | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Monitoring RON balance and VRF fee reserve | `operator-wallet-management` | cuando se implementa el operator wallet o se gestionan transacciones del backend |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Replaying on-chain events from last checkpoint block | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Reconciling Redis queue state with on-chain duel state | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Handling VRF callbacks that arrived while worker was down | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Setting up readiness gates before accepting WebSocket connections | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Implementing graceful shutdown for the worker process | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Handling SIGTERM or SIGINT signal registration | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Draining WebSocket connections before restart | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Flushing operator nonce queue on shutdown | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |
| Configuring Railway deploy drain period | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker |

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
| Implementar useQuery o useMutation | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic updates, prefetch, o HydrationBoundary |
| Configurar QueryClient en App Router | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic updates, prefetch, o HydrationBoundary |
| Invalidar cache o hacer prefetch | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic updates, prefetch, o HydrationBoundary |
| Implementar optimistic updates con rollback | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic updates, prefetch, o HydrationBoundary |
| Coordinar TanStack Query con Wagmi v2 | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic updates, prefetch, o HydrationBoundary |
| Crear tabla con sorting/filtering/pagination | `tanstack-table` | cuando uses useReactTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, getCoreRowModel, flexRender, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable |
| Implementar DuelTable (historial de duelos) | `tanstack-table` | cuando uses useReactTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, getCoreRowModel, flexRender, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable |
| Implementar TransactionTable (wallet) | `tanstack-table` | cuando uses useReactTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, getCoreRowModel, flexRender, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable |
| Coordinar tabla con TanStack Query (queryKey desde table state) | `tanstack-table` | cuando uses useReactTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, getCoreRowModel, flexRender, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable |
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
| Disenar UI premium con fisica de movimiento tipo Apple | `apple-experience` | cuando diseñes UI premium, animaciones con spring physics, micro-interacciones satisfactorias, o componentes que se sientan vivos |
| Animar con spring physics o peso fisico | `apple-experience` | cuando diseñes UI premium, animaciones con spring physics, micro-interacciones satisfactorias, o componentes que se sientan vivos |
| Redesign existing website to premium quality | `redesign-skill` | cuando hagas redesign de UI existente, mejores calidad visual, o identifiques patrones genéricos de AI |
| Apply high-end visual design standards | `soft-skill` | cuando diseñes UI de alta calidad, apliques design system premium, o quieras output nivel agencia |
| Apply industrial brutalist aesthetics | `brutalist-skill` | cuando diseñes interfaces brutalistas, dashboards industriales, o editorial sites con estética táctica |
| Apply design taste configuration (variance, motion, density) | `taste-skill` | cuando diseñes interfaces y necesites configurar variance/motion/density del sistema de diseño |
| Enforce complete code output (no truncation, no placeholders) | `output-skill` | cuando necesites output completo sin truncación, sin placeholders, ni "implementar aquí" |
| implementar approve USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| deposit flow con ERC-20 approval | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| manejar allowance antes de deposit | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| approve + deposit en 2 pasos | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| revocar aprobación USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend |
| Escribir tests de componentes React | `react-component-testing` | cuando escribas test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test |
| Testear hooks personalizados con renderHook | `react-component-testing` | cuando escribas test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test |
| Mockear TanStack Query en tests | `react-component-testing` | cuando escribas test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test |
| Mockear Framer Motion o AnimatePresence | `react-component-testing` | cuando escribas test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test |
| Configurar Vitest + jsdom para Next.js | `react-component-testing` | cuando escribas test component, render, screen, userEvent, @testing-library, component test, hook test, QueryClientProvider test, fireEvent, waitFor, act, getByRole, findByText, renderHook, AnimatePresence test, vi.mock framer-motion, DataTable test |
| Usar PPR, use cache, cacheLife o cacheTag en Next.js 16 | `next-cache-components` | cuando uses Cache Components, PPR, use cache directive, cacheLife, cacheTag, updateTag, o Partial Prerendering en Next.js 16 |
| Implementar Partial Prerendering en Next.js 16 | `next-cache-components` | cuando uses Cache Components, PPR, use cache directive, cacheLife, cacheTag, updateTag, o Partial Prerendering en Next.js 16 |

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
| Usar Zod 4 para validacion de esquemas | `zod-4` | cuando uses Zod para validacion, migres de Zod v3 a v4, o necesites breaking changes de Zod 4 |
| Migrar de Zod v3 a Zod 4 | `zod-4` | cuando uses Zod para validacion, migres de Zod v3 a v4, o necesites breaking changes de Zod 4 |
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

---

## Code Review Rules (GGA)

GGA reads this section when reviewing code. BLOCKER = commit rejected. WARNING = flagged but allowed.

### Smart Contracts — Ronin Platform

**BLOCKERS:**
1. NEVER TransparentUpgradeableProxy — UUPS only (ProxyAdmin not whitelisted on Ronin)
2. NEVER @openzeppelin/hardhat-upgrades — only hardhat-deploy
3. VRF must use msg.value — NEVER subscription IDs or LINK token
4. VRF callback: override `_fulfillRandomSeed(bytes32, uint256)` internal — NEVER rawFulfillRandomSeed
5. NEVER hardcode gas price — use provider.getFeeData() with EIP-1559 (20 gwei floor)
6. NEVER selfdestruct (blacklisted on Ronin)
7. NEVER CREATE2 factory 0x4e59b... — use 0x47211... if needed
8. initialize() with initializer modifier — NEVER constructor for UUPS
9. Storage layout append-only across upgrades — NEVER reorder/remove variables
10. All base contracts MUST have __gap arrays for storage slots
11. _authorizeUpgrade restricted to DEFAULT_ADMIN_ROLE (multisig)
12. Implementation constructor MUST call _disableInitializers()
13. ALL token ops MUST use SafeERC20 (safeTransfer/safeTransferFrom)
14. NEVER unlimited approval type(uint256).max — exact amounts only
15. withdraw() and cancelDuel() MUST NEVER be pausable
16. VRF callback MUST verify duel.status == ACTIVE before resolving
17. createDuel MUST verify !inDuel[p1] && !inDuel[p2] atomically
18. Checks-Effects-Interactions pattern MANDATORY for external calls
19. nonReentrant on withdraw(), cancelDuel(), VRF callback
20. Fee calculation: multiply before dividing — (amount * 2 * feeBps) / 10000
21. Last fee recipient gets remainder, not calculated share
22. OPERATOR_ROLE can ONLY createDuel — never withdraw/upgrade/pause/grantRole
23. Only DEFAULT_ADMIN_ROLE can grantRole
24. Fee receiver addresses immutable after initialize()
25. MUST emit events for every fund movement or state change

**WARNINGS:**
26. Custom errors only — NEVER require("string")
27. forceApprove() instead of deprecated safeApprove()
28. OZ v5.5+ imports from @openzeppelin/contracts not contracts-upgradeable

### Money & Decimals

**BLOCKERS:**
29. NEVER JavaScript number for USDC — always bigint
30. NEVER BigInt(float * 1e6) — use parseUnits('value', 6)
31. BigInt serialized as string in JSON — NEVER pass raw bigint to Response.json()
32. USDC decimals = 6 — NEVER 18

**WARNINGS:**
33. formatUnits/parseUnits only for conversions — no manual * 1000000

### Frontend Architecture

**BLOCKERS:**
34. Worker MUST NOT resolve duels without on-chain confirmation
35. Frontend MUST verify result against on-chain event, not just WebSocket
36. USDC approval on frontend: exact amount — NEVER unlimited
37. Redirect URLs validated against allow-list — NEVER external without check

**WARNINGS:**
38. Server Components default — 'use client' only when needed
39. NEVER barrel imports — import from source file directly
40. NEVER h-screen — only min-h-[100dvh]
41. NEVER generic folders (components/, services/, utils/) at root — screaming architecture
42. Domain folders self-contained — no cross-domain imports
43. Framework types (NextResponse) NEVER inside domain service classes

### TypeScript

**BLOCKERS:**
44. any is BANNED — use specific types or unknown + narrowing
45. packages/shared/ = types + constants only — NEVER business logic or runtime deps
46. Object spread: system fields AFTER user input — NEVER {systemField, ...userInput}

**WARNINGS:**
47. unknown MUST be narrowed with type guard before use
48. Export types with `type` keyword from packages/shared/

### CSS / Tailwind / Design

**BLOCKERS:**
49. NEVER hardcoded hex/rgba in className or style — use CSS variable tokens
50. NEVER bg-white without dark mode variant — use semantic tokens
51. NEVER :root inside @layer base — define at root level
52. NEVER .dark { @theme { } } — @theme cannot be nested in Tailwind v4
53. NEVER tailwindcss-animate — use tw-animate-css

**WARNINGS:**
54. NEVER raw Tailwind color scales when semantic token exists
55. tailwind.config.ts MUST NOT exist in Tailwind v4 project
56. NEVER @apply with @layer base/components — use @utility
57. NEVER flexbox percentage math — use CSS Grid
58. NEVER Inter/Roboto/Arial/Helvetica fonts — Outfit/Geist only
59. NEVER Lucide/FontAwesome/Material Icons — @phosphor-icons/react only
60. NEVER sonner — use sileo for toasts

### App Security

**BLOCKERS:**
61. WS server MUST reject unlisted origins via verifyClient
62. WS server MUST have maxPayload: 64 * 1024
63. ALL incoming WS messages parsed through Zod schema
64. Zod schemas use .strip() for untrusted input — NEVER .passthrough()
65. Env vars validated at startup with process.exit(1) on failure
66. OPERATOR_PRIVATE_KEY NEVER in logs/errors/Sentry
67. NEVER dangerouslySetInnerHTML with user-controlled data
68. URL parameters in href validated — only https:// or / allowed
69. CORS production: whitelist cryptoduels.gg only — NEVER origin: '*'
70. CSP script-src: nonce + strict-dynamic — NEVER unsafe-inline

### Error Handling

**BLOCKERS:**
71. SIWE verify: distinguish auth errors from infrastructure errors — NEVER return null for both
72. console.warn + continue in loop BANNED for financial data — throw instead

**WARNINGS:**
73. NEVER expose raw contract revert data to client — decode first
74. catch {} without error variable is BANNED — always catch (error)
75. Defensive catch with fallback MUST also call reportError/Sentry
76. Sentry: session tokens only first 8 chars — NEVER full tokens

### GSAP / Animation

**BLOCKERS:**
77. GSAP ONLY in landing/marketing — NEVER in domain folders (duels/, games/, wallet/, lobby/)
78. GSAP and Framer Motion NEVER in same component tree
79. GSAP components MUST have 'use client' — NEVER in Server Components

**WARNINGS:**
80. gsap.registerPlugin() at module scope — NEVER inside hooks
81. Event handler tweens MUST use contextSafe()
82. NEVER animate top/left/width/height — only transform + opacity

### Accessibility

**BLOCKERS:**
83. NEVER div onClick — use button, a, or semantic HTML with role + keyboard handler

**WARNINGS:**
84. Focus management MUST be in modals, drawers, and multi-step flows

### Code Quality

**BLOCKERS:**
85. NEVER casino terminology: "bet", "gamble", "wager", "slot", "casino", "roulette"
86. Hardcoded fake metrics shown as real data — NEVER fabricated +X.X% trends

**WARNINGS:**
87. Max 400 lines per code file (.ts, .tsx, .sol) — skills max 500, docs/configs no limit
88. UI copy in Spanish, code identifiers in English
89. NEVER emojis in UI, code, or alt text
90. Sentence case in headers — NOT Title Case
91. NEVER Unsplash URLs — use picsum.photos
