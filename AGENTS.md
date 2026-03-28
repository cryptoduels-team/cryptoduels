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
- `Number()`, `parseFloat()`, or `parseInt()` on any value derived from USDC amounts (BigInt). Use string manipulation or BigInt arithmetic only. Floating point loses precision at amounts > $16M (2^53 limit with 6 decimals). (BLOCKER)
- New `ServerMessage` variant added without `correlationId` — verify this is intentional. Messages affecting player state or funds (match:found, duel:resolved, duel:cancelled) MUST have correlationId for exactly-once delivery. Progress pings (duel:resolving) are fire-and-forget. (WARNING)
- `2>/dev/null || true` or `2>/dev/null; exit 0` in hook scripts — this pattern silently swallows errors and gives false confidence. Capture output, check exit code, report failures explicitly. (BLOCKER)
- `assertMockMode()` must be in the mock MODULE (the file exporting MOCK_* data), NOT in every component that imports it. If the mock file already has the guard, importing components are safe. Check the source module before flagging. (WARNING)

## Design Quality Rules (UI Components)

These rules apply to `.tsx` files in `apps/web/src/` that render visible UI (not types, hooks, or utilities):

| # | Rule | Severity | Applies to |
|---|------|----------|------------|
| D1 | Game components (`games/**/*.tsx`) MUST import from `framer-motion`. Static mount = BLOCKER. Exception: pure CSS 3D visual components (e.g., DiceVisual, CoinVisual) where motion.div would flatten `preserve-3d` — must document exception in JSDoc. | BLOCKER | `apps/web/src/games/**/*.tsx` |
| D2 | `ease-linear` is BANNED in interactive/game components. Use spring physics from `shared/lib/motion.ts`. Exception: progress bars with `scaleX` transform only. | BLOCKER | `apps/web/src/games/**/*.tsx` |
| D3 | New UI components with buttons MUST have `whileHover` + `whileTap` (Framer Motion) or `press-feedback` + `hover:` (CSS). Dead buttons = BLOCKER. | BLOCKER | `apps/web/src/**/*.tsx` |
| D4 | State transitions in interactive components MUST use `AnimatePresence`. Hard DOM swaps between states (conditional returns without exit animations) = WARNING for non-game, BLOCKER for game components. | WARNING/BLOCKER | `apps/web/src/**/*.tsx` |
| D5 | `animate-pulse` (CSS) is BANNED in game components. Use Framer Motion `animate` with spring or custom keyframes. | WARNING | `apps/web/src/games/**/*.tsx` |
| D6 | Animating `width`, `height`, `top`, `left` via style prop = WARNING. Use `transform` (scale, translate) for GPU-composited animation. | WARNING | `apps/web/src/**/*.tsx` |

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

### Meta-skills (orquestacion)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing | `agent-browser` |  |
| Autonomous design critique with Agentation annotation toolbar | `agentation-self-driving` | cuando el usuario pida "critique this page", "add design annotations", "self-driving mode", o auto-annotate via browser |
| Add Agentation visual feedback toolbar to a Next.js project | `agentation` | cuando se instale o configure el toolbar de feedback visual Agentation |
| Create or update skills, document agent patterns | `skill-creator` | cuando crees una skill nueva, documentes un patron para IA, o agregues instrucciones de agente |
| Synchronize AGENTS.md after creating or modifying skills | `skill-sync` | después de crear/modificar skill, regenerar AGENTS.md, sincronizar skills |
| Update existing skills with new information | `update-skills` | cuando necesites actualizar skills existentes con información nueva |
| Research a new topic and create a skill | `learn` | cuando investigues un tema nuevo y necesites crear una skill |
| Analyze unfamiliar repositories (architecture, execution model, design decisions, risks) | `analyze-new-repo` | analyze repo, new repo, onboard, repo walkthrough, evaluate library |
| Enforce skills before starting multi-file tasks | `enforce-skills` | cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar |
| Review PR enterprise-grade | `enterprise-review` | cuando hagas review de PR enterprise o necesites validación production-ready |
| Create Pull Requests with conventional commits | `github-pr` | cuando crees PRs, escribas descripciones, o uses gh CLI para pull requests |
| Ship — publish branch, create PR, or release changes | `ship` | cuando hagas ship, publiques rama, crees PR, o quieras publicar cambios |
| Deploy to Vercel | `deploy-to-vercel` | cuando deploys a Vercel, crees preview deployments, o necesites una URL pública |
| Deploy to Railway | `railway-general-knowledge` | cuando se deploya a Railway o se configura el worker backend |
| Plan canary, blue-green, or progressive rollout strategy | `deployment-strategies` | cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout |
| Configure GitHub Actions CI/CD workflows | `github-actions-templates` | cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates |
| Manage secrets and environment variables securely | `secrets-management` | cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning |
| Override LLM truncation for exhaustive output | `output-skill` | cuando necesites output completo sin truncar, código exhaustivo, o generación sin placeholders |
| Setting up a subgraph for Ronin contracts | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Setting up or modifying turbo.json | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |
| Generate sprint journal entry after significant work | `sprint-journal` | después de merge PR, enterprise review, o completar feature significativo |
| SDD: Initialize project context | `sdd-init` | cuando el usuario diga "sdd init", "iniciar sdd", "openspec init" |
| SDD: Explore and investigate ideas | `sdd-explore` | cuando el orquestador lance exploración de un tema o feature |
| SDD: Create change proposal | `sdd-propose` | cuando el orquestador lance creación de proposal para un change |
| SDD: Write specifications (delta specs) | `sdd-spec` | cuando el orquestador lance escritura de specs para un change |
| SDD: Create technical design document | `sdd-design` | cuando el orquestador lance diseño técnico para un change |
| SDD: Break down change into task checklist | `sdd-tasks` | cuando el orquestador lance task breakdown para un change |
| SDD: Implement tasks from change | `sdd-apply` | cuando el orquestador lance implementación de tareas |
| SDD: Verify implementation matches specs | `sdd-verify` | cuando el orquestador lance verificación de un change |
| SDD: Archive completed change | `sdd-archive` | cuando el orquestador lance archivado de un change completado |

### Contratos (scope: contracts, vault, resolver)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Writing Solidity contracts for Ronin | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| Writing Hardhat tests, coverage, gas reports | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Deploying contracts, configuring .env, Sourcify verification | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2 |
| Fuzz and invariant testing with Foundry (forge test) | `foundry-fuzz-testing` | fuzz, invariant test, forge test, foundry |
| Security review, vulnerability analysis, pre-audit hardening | `defi-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorías, o endurezcas contratos |
| Full-stack security review (web + WebSocket + Solidity) | `blockchain-game-security` | cuando revises PRs con implicaciones de seguridad, implementes auth/session, o toques rutas adyacentes a fondos |
| Implementing commit-reveal games (player choice before VRF) | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant |
| Preparing smart contract audit checklist | `contract-security-audit-prep` | (merged into defi-security) cuando prepares auditoría externa o checklist de seguridad |
| Managing operator wallet and stuck transactions | `operator-wallet-management` | cuando se implementa el operator wallet, se gestionan transacciones del backend, o se recuperan transacciones atascadas |
| Static analysis of Solidity contracts with Slither | `slither-analysis` | slither, static analysis, security scan solidity |
| Adding a new game type (GameResolver plugin) | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo |
| Static analysis of Solidity contracts with Aderyn (Cyfrin) | `aderyn-analysis` | aderyn, cyfrin, centralization risk |
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Deploying or configuring Gnosis Safe on Ronin | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Writing UUPS upgradeable contracts | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |

### Backend (scope: worker, ws)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Implementing WebSocket server with SIWE auth and heartbeat | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker |
| Implementing SIWE authentication and player sessions | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Implementing matchmaking queue and duel pairing | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Implementing Redis caching for the worker | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Implementing per-player mutex or locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Structuring worker services with dependency injection | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Designing internal event flow in the worker | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing Redis data store patterns | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Implementing fault tolerance, graceful shutdown, connection draining | `resilience-patterns` | cuando se implementa tolerancia a fallos, graceful shutdown, inicialización del worker, o drenado de conexiones |
| Writing or debugging worker tests with Vitest | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| Implementing multi-step duel creation flow | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Chess cheating detection and prevention | `chess-anti-cheat` | chess, anti-cheat, cheating, engine detection, Stockfish, timing analysis, fair play |

### Frontend (scope: frontend, lobby, games, wallet)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Full Web3 frontend integration (wallet, USDC, games) | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend |
| On-chain game result verification (DuelResolved event) | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o muestres resultados de duelos |
| Next.js App Router best practices | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers |
| Next.js 16 specifics (proxy.ts, Turbopack, breaking changes) | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Next.js 16 Cache Components (PPR, use cache, cacheLife) | `next-cache-components` | cuando uses PPR, use cache directive, cacheLife, cacheTag, o updateTag |
| Next.js rate limiting and DDoS protection | `nextjs-rate-limiting-protection` | cuando implementes rate limiting en APIs, protejas endpoints, o preveas abuso |
| TanStack Query data fetching | `tanstack-query` | cuando uses useQuery, useMutation, queryClient, cache invalidation, o HydrationBoundary |
| TanStack Table headless data table | `tanstack-table` | cuando implementes tablas de datos, DataTable, sorting, filtering, o paginación |
| shadcn/ui components and theming | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI |
| Tailwind v4 + shadcn/ui integration | `tailwind-v4-shadcn` | cuando trabajes con Tailwind CSS v4, tokens @theme, o integración shadcn en v4 |
| Framer Motion game animations and transitions | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| Integrate GSAP with React or Next.js | `gsap-react` | cuando integres GSAP con React o Next.js, o configures animaciones GSAP en componentes |
| animar con GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, o animaciones scroll en la landing page |
| optimizar animación GSAP | `gsap-performance` | cuando optimices rendimiento de animaciones GSAP o investigues jank/fps |
| SplitText GSAP | `gsap-plugins` | cuando uses plugins de GSAP como SplitText, Flip, ScrambleText, Draggable |
| ScrollTrigger | `gsap-scrolltrigger` | cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page |
| gsap.utils | `gsap-utils` | cuando uses utilidades matemáticas de GSAP para calcular valores de animación |
| Landing page conversion patterns for Web3 gaming | `landing-page-patterns` | cuando construyas landing pages, páginas de marketing, o optimices conversión |
| Web interface design guidelines and accessibility review | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| Apple-quality UI — physics, motion, micro-interactions | `apple-experience` | cuando diseñes UI premium, animaciones con peso físico, experiencia tipo Apple, o micro-interacciones |
| Premium agency-style UI design | `soft-skill` | cuando diseñes con estilo de agencia premium, fuentes, sombras, cards, y animaciones de alto nivel |
| Senior UI/UX engineering — metric-based rules, hardware acceleration | `taste-skill` | cuando diseñes interfaces con reglas métricas, aceleración hardware, o arquitectura de componentes rigurosa |
| Redesign existing UI to premium quality | `redesign-skill` | cuando mejores diseño existente, elimines patrones genéricos de IA, o eleves la calidad visual |
| Brutalist / Swiss typographic mechanical interface | `brutalist-skill` | cuando diseñes interfaces mecánicas, cuadrículas rígidas, estética terminal militar, o contraste extremo de tipografía |
| Core Web Vitals diagnostics (LCP, INP, CLS) | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Setting up PWA for mobile users | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| verificar UI antes de ship | `qa-visual` | cuando hagas QA visual, smoke testing, o verificacion de UI antes de ship |
| Displaying player addresses in lobby or duel screens | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Integrating Ronin Waypoint keyless wallet | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Showing toast notifications to users | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| implementar approve USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transf... |
| crear o modificar useWebSocket hook | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión au... |

### Shared (scope: shared)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Defining WebSocket message schemas | `data-validation-patterns` | cuando se validan datos en fronteras del sistema (WS, API, blockchain) |
| Designing WebSocket message format | `message-protocol-design` | cuando se diseña o extiende el protocolo de mensajes WebSocket |
| Defining SLIs and SLOs for the platform | `observability-sli-slo` | cuando se definen objetivos de servicio o métricas custom |
| Configuring security headers for Next.js | `security-hardening-app` | cuando se endurecen la seguridad de la aplicación web y el worker |
| Designing REST/GraphQL/tRPC APIs, versioning, pagination | `api-patterns` | cuando diseñes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginación |
| State machines for duel lifecycle and pipeline transitions | `state-machine-patterns` | cuando implementes state machines, transition maps, guards, o lifecycle management |
| Error handling, Result types, graceful degradation | `error-handling-patterns` | cuando implementes error handling, Result types, o degradación graceful |
| Idempotency and exactly-once semantics for on-chain ops | `idempotency-patterns` | cuando implementes idempotencia, deduplicación, retry-safe, o exactly-once semantics |
| USDC BigInt precision, parseUnits/formatUnits, fee math | `money-decimal-handling` | cuando manejes USDC, BigInt, fees, precisión decimal, o formatUnits/parseUnits |
| Structured logging, wide events, canonical log lines | `logging-best-practices` | cuando implementes logging, wide events, canonical log lines, o structured logging |
| Monitoring, Sentry, Vercel Analytics, alerting | `monitoring-observability` | cuando configures monitoring, observabilidad, alertas, o dashboards de producción |
| Sentry setup, error tracking, Session Replay, cron monitors | `sentry` | cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay |
| Performance and load testing with k6, Lighthouse CI | `performance-load-testing` | cuando configures load tests, performance budgets, Lighthouse CI, o bundle analysis |
| Vulnerability analysis, OWASP 2025, supply chain security | `vulnerability-scanner` | cuando analices vulnerabilidades, OWASP, supply chain security, o mapees superficie de ataque |
| TypeScript advanced types — conditional, mapped, template literals | `typescript-advanced-types` | cuando implementes tipos avanzados, conditional/mapped types, o APIs type-safe |
| TypeScript expert — migration, build performance, type gymnastics | `typescript-expert` | cuando trabajes con TypeScript avanzado, migración TS, build performance, o type gymnastics |
| Test-driven development — fail first, then fix | `test-driven-development` | cuando implementes features o bugfixes, ANTES de escribir código |
| Testing patterns — unit, integration, mocking strategies | `testing-patterns` | cuando escribas tests unitarios, de integración, o estrategias de mocking |
| E2E testing with Playwright | `e2e-testing-patterns` | cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estándares |
| Adversarial browser testing via Expect CLI (scan diff → AI test plan → Playwright execution → video report) | `expect-cli` | expect, adversarial test, browser test, QA, visual test, break it |
| React component testing with Vitest + RTL | `react-component-testing` | cuando testees componentes React, hooks, TanStack Query mocking, o accesibilidad en tests |
| Systematic debugging before proposing fixes | `systematic-debugging` | cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes |
| Verify completion before claiming done | `verification-before-completion` | cuando vayas a afirmar que el trabajo está completo, ANTES de commit o PR |
| Zod 4 schema validation | `zod-4` | cuando uses Zod para validación, especialmente cambios breaking desde v3 |
| SOLID, hexagonal architecture, ports/adapters, DDD | `clean-architecture` | cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD |
| Code quality, readability, refactoring for clarity | `clean-code` | cuando escribas código nuevo, revises calidad, o refactorices para claridad |
