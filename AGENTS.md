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

| Skill | Descripcion | Triggers |
|-------|-------------|----------|
| `agent-browser` | Browser automation CLI for AI agents via Chrome CDP | agent-browser, screenshot, visual QA, smoke test, responsive testing |
| `agentation-self-driving` | Autonomous design critique with Agentation annotation toolbar | critique this page, add design annotations, self-driving mode, auto-annotate |
| `agentation` | Add Agentation visual feedback toolbar to a Next.js project | instalar o configurar toolbar de feedback visual Agentation |
| `skill-creator` | Create new AI agent skills following CryptoDuels standard | crear skill nueva, documentar patron para IA, agregar instrucciones de agente |
| `skill-sync` | Sync skill metadata to AGENTS.md and audit groups.yaml | despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills |
| `update-skills` | Update existing skills with new info from Context7 and web | actualizar skills existentes con informacion nueva |
| `learn` | Research a new topic and create a production skill | investigar tema nuevo y crear skill |
| `analyze-new-repo` | Analyze unfamiliar repos (architecture, execution model, risks) | analyze repo, new repo, onboard, repo walkthrough, evaluate library |
| `enforce-skills` | Pipeline: load relevant skills + TDD + SDD before implementing | iniciar tarea multi-archivo, cargar skills antes de implementar |
| `enterprise-review` | Review PR enterprise-grade in 3 automatic rounds | review PR enterprise, validacion production-ready |
| `github-pr` | Create Pull Requests with conventional commits | crear PRs, escribir descripciones, gh CLI para pull requests |
| `ship` | Automated shipping pipeline — merge, test, push, create PR | ship, publicar rama, crear PR, publicar cambios |
| `deploy-to-vercel` | Deploy applications to Vercel | deploy a Vercel, preview deployments, URL publica |
| `railway-general-knowledge` | Railway platform — setup, WebSocket workers, CLI | deploy a Railway, configurar worker backend |
| `turborepo-monorepo` | Turborepo monorepo configuration | turbo.json, monorepo, workspaces |
| `subgraph-indexing` | The Graph subgraph development for Ronin | indexacion de eventos, leaderboards |
| `output-skill` | Override LLM truncation for exhaustive output | output completo sin truncar, codigo exhaustivo |
| `sprint-journal` | Generate sprint journal entry after significant work | despues de merge PR, enterprise review, completar feature |
| `self-security-audit` | Enterprise-grade auto-security audit (6 phases, 12 attack vectors) | audit, security audit, auto-audit, penetration test |
| `next-upgrade` | Upgrade Next.js following official migration guides | actualizar Next.js, migracion, codemods |
| `sdd-init` | SDD: Initialize project context | sdd init, iniciar sdd, openspec init |
| `sdd-explore` | SDD: Explore and investigate ideas | explorar tema o feature |
| `sdd-propose` | SDD: Create change proposal | crear proposal para un change |
| `sdd-spec` | SDD: Write specifications (delta specs) | escribir specs para un change |
| `sdd-design` | SDD: Create technical design document | diseño tecnico para un change |
| `sdd-tasks` | SDD: Break down change into task checklist | task breakdown para un change |
| `sdd-apply` | SDD: Implement tasks from change | implementar tareas |
| `sdd-verify` | SDD: Verify implementation matches specs | verificar un change |
| `sdd-archive` | SDD: Archive completed change | archivar change completado |

### Contratos (scope: contracts)

| Skill | Descripcion | Triggers |
|-------|-------------|----------|
| `solidity-ronin` | Solidity 0.8.28 on Ronin — UUPS, VRF, hardhat-deploy, OZ v5 | Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| `solidity-testing` | Hardhat testing — loadFixture, assertions, coverage, gas reports | tests de Hardhat, coverage, gas reports, tests de upgrades |
| `deploy-ronin` | Deployment ops for Ronin — Saigon, Sourcify, ownership, L2 prep | deploy contratos, .env, Sourcify, migration L2 |
| `foundry-fuzz-testing` | Fuzz and invariant testing with Foundry forge | fuzz, invariant test, forge test, foundry |
| `defi-security` | DeFi security patterns, attack vectors, audit tooling and prep | seguridad, vulnerabilidades, auditorias, endurecer contratos |
| `blockchain-game-security` | Full-stack security review (Next.js + WebSocket + Solidity) | PRs con seguridad, auth/session, rutas adyacentes a fondos |
| `contract-invariant-testing` | Property-based and invariant testing for smart contracts | invariant tests, property-based tests |
| `slither-analysis` | Slither 0.11.x static analysis on Solidity contracts | slither, static analysis, security scan solidity |
| `aderyn-analysis` | Cyfrin Aderyn static analysis as second opinion | aderyn, cyfrin, centralization risk |
| `gnosis-safe-multisig` | Gnosis Safe multisig on Ronin — deploy, propose, execute | multisig, ownership, upgrades via Safe |
| `uups-proxy-patterns` | UUPS proxy deployment and upgrade patterns | contratos upgradeables, ejecutar upgrades |
| `add-game` | End-to-end guide for adding a new instant game (4 layers) | agregar juego nuevo, GameResolver, extender tipos de duelo |
| `commit-reveal-games` | Commit-reveal pattern for P2P games with player choice | juegos con eleccion del jugador, commit-reveal, RPS |
| `operator-wallet-management` | Operator hot wallet — nonce queue, gas, stuck tx recovery | operator wallet, transacciones del backend, tx atascadas |

### Backend (scope: backend, worker, ws)

| Skill | Descripcion | Triggers |
|-------|-------------|----------|
| `ws-protocol` | WebSocket server — ws library, SIWE auth, heartbeat, rate limiting | WebSocket, ws, SIWE auth, heartbeat, matchmaking, backend worker |
| `siwe-authentication` | SIWE (EIP-4361) auth — nonce, JWT, WS auth, Waypoint JWKS | autenticacion SIWE, sesiones de usuario |
| `matchmaking-engine` | Matchmaking queue — Redis sorted sets, FIFO, atomic pairing | matchmaking, colas de duelos, pairing |
| `caching-strategies` | Redis caching — cache-aside, TTL, event-driven invalidation | caching, optimizar queries repetitivas |
| `concurrency-patterns` | Per-player mutex, distributed locks, atomic Redis ops | operaciones concurrentes, race conditions |
| `dependency-injection-node` | DI patterns — constructor injection, composition root | estructura worker con dependencias inyectables |
| `duel-state-recovery` | Worker state recovery on restart — checkpoints, event replay | worker reinicia, crashea, reconstruir estado |
| `event-driven-architecture` | Internal event bus, domain events, CQRS lite | flujo de eventos interno del worker |
| `on-chain-event-listener` | On-chain event subscription via viem on Ronin | escucha de eventos on-chain en el worker |
| `redis-patterns` | Redis data structures, pub/sub, rate limiting, leaderboards | Redis como data store del worker |
| `resilience-patterns` | Circuit breaker, retry, graceful shutdown, health checks | tolerancia a fallos, graceful shutdown, drenado de conexiones |
| `vitest-worker-testing` | Vitest 4.1+ patterns for Node.js worker testing | tests del worker Node.js con Vitest |
| `saga-orchestration` | Saga pattern for multi-step duel flows with compensation | flujos multi-paso con compensacion |
| `chess-anti-cheat` | Chess cheating detection — engine detection, timing analysis | chess, anti-cheat, cheating, Stockfish, fair play |

### Frontend (scope: frontend, lobby, games, wallet)

| Skill | Descripcion | Triggers |
|-------|-------------|----------|
| `frontend-web3` | Full Web3 frontend — wallet, USDC, games, Wagmi v2 | wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, juegos frontend |
| `game-result-verification` | On-chain game result verification (DuelResolved event) | verificacion resultado on-chain, watch DuelResolved, resultados de duelos |
| `next-best-practices` | Next.js App Router — RSC, data patterns, metadata, optimization | Next.js App Router, RSC, data fetching, metadata, route handlers |
| `nextjs16-skills` | Next.js 16 specifics — proxy.ts, Turbopack, breaking changes | Next.js 16, proxy.ts, Turbopack, cambios breaking de v16 |
| `next-cache-components` | Next.js 16 Cache Components — PPR, use cache, cacheLife | PPR, use cache directive, cacheLife, cacheTag, updateTag |
| `nextjs-rate-limiting-protection` | Next.js 16+ API rate limiting and DDoS protection | rate limiting API, DDoS, throttling por usuario/IP |
| `tanstack-query` | TanStack Query v5 — queries, mutations, cache invalidation | useQuery, useMutation, queryClient, cache invalidation |
| `tanstack-table` | TanStack Table v8 — headless data table, sorting, pagination | useReactTable, DataTable, sorting, filtering, paginacion |
| `shadcn-ui` | shadcn/ui components, theming, Radix/Base UI integration | componentes shadcn/ui, personalizar temas, Radix vs Base UI |
| `tailwind-v4-shadcn` | Tailwind v4 + shadcn/ui — @theme inline, CSS variables | Tailwind CSS v4, tokens @theme, integracion shadcn en v4 |
| `framer-motion-game-animations` | Framer Motion game animations — coin flip, dice, springs | animaciones de juego, transiciones de resultado |
| `gsap-react` | GSAP + React/Next.js integration — useGSAP, contextSafe | integrar GSAP con React o Next.js, animaciones GSAP en componentes |
| `gsap-core` | GSAP core — tweens, timelines, easing, stagger, SSR safety | GSAP tweens, timelines, animaciones scroll landing page |
| `gsap-performance` | GSAP performance — transforms, will-change, quickTo, batching | rendimiento animaciones GSAP, jank/fps |
| `gsap-plugins` | GSAP plugins — SplitText, Flip, ScrambleText, Draggable | plugins de GSAP, SplitText, Flip, ScrambleText, Draggable |
| `gsap-scrolltrigger` | GSAP ScrollTrigger — scroll-linked animations, pin, scrub | animaciones scroll con ScrollTrigger, landing page |
| `gsap-utils` | GSAP utility functions — clamp, mapRange, snap, distribute | utilidades matematicas de GSAP, calcular valores de animacion |
| `landing-page-patterns` | Landing page conversion patterns for Web3 gaming | landing pages, paginas de marketing, optimizar conversion |
| `web-design-guidelines` | Web Interface Guidelines compliance and accessibility review | revisar UI, accesibilidad, UX, compliance web guidelines |
| `apple-experience` | Apple-quality UI — physics, motion, micro-interactions | UI premium, animaciones con peso fisico, experiencia tipo Apple |
| `soft-skill` | Premium agency-style UI design ($150k+ level) | estilo agencia premium, fuentes, sombras, cards, animaciones |
| `taste-skill` | Senior UI/UX engineering — metric-based rules, hardware accel | interfaces con reglas metricas, aceleracion hardware |
| `redesign-skill` | Redesign existing UI to premium quality | mejorar diseno existente, eliminar patrones genericos IA |
| `brutalist-skill` | Brutalist / Swiss typographic mechanical interface | interfaces mecanicas, cuadriculas rigidas, estetica terminal militar |
| `core-web-vitals` | Core Web Vitals diagnostics (LCP, INP, CLS) | diagnosticar LCP, INP, CLS, optimizar Core Web Vitals |
| `pwa-mobile-optimization` | PWA setup for mobile — Serwist, manifest, offline | optimizar para mobile, configurar PWA |
| `qa-visual` | Visual QA testing using agent-browser | QA visual, smoke testing, verificacion de UI antes de ship |
| `rns-integration` | Ronin Name Service — display .ron names | mostrar address de jugador en la UI |
| `ronin-waypoint-integration` | Ronin Waypoint keyless wallet — Gas Sponsoring, fiat on-ramp | integrar Ronin Waypoint, Gas Sponsoring |
| `sileo-toast-notifications` | Sileo toast library — physics-based, promise toasts | notificaciones toast al usuario |
| `usdc-erc20-approval-flows` | ERC-20 USDC approval — exact approval, 2-step flow | aprobacion USDC, deposit flow, allowance, approve+transferFrom |
| `websocket-client-react` | React WebSocket client hook — auto-reconnect, SIWE, typed msgs | WebSocket client React, useWebSocket hook, reconexion automatica |
| `accessibility` | WCAG 2.2 audit and accessibility improvements | a11y audit, WCAG compliance, screen reader, keyboard navigation |
| `seo` | SEO optimization — metadata API, structured data, sitemap | improve SEO, optimize for search, meta tags, structured data |
| `vercel-composition-patterns` | React composition patterns — compound components, render props | compound components, render props, context providers |
| `vercel-react-best-practices` | React 19.2 + Next.js 16.2 performance optimization (Vercel) | rendimiento React, optimizacion bundle, refactorizar componentes |
| `react-component-testing` | React component testing with Vitest + RTL | test component, render, screen, userEvent, hook test |
| `playwright-best-practices` | Playwright E2E patterns — SIWE auth, wallet mocking, Web3 UI | Playwright, E2E, autenticacion SIWE, wallet mocking |

### Shared (scope: shared, all)

| Skill | Descripcion | Triggers |
|-------|-------------|----------|
| `data-validation-patterns` | Data validation with Zod — WS schemas, boundary validation | Zod, schema, validate, message type, input validation |
| `message-protocol-design` | WebSocket message protocol — envelope, correlation, versioning | message protocol, correlationId, message type, WS message |
| `observability-sli-slo` | SLI/SLO framework — indicators, targets, error budgets | SLI, SLO, error budget, metric, alert, dashboard |
| `security-hardening-app` | App-level security — CSP, CORS, rate limiting, OWASP 2025 | CSP, CORS, security headers, rate limit, sanitize, XSS |
| `api-patterns` | API design — REST vs GraphQL vs tRPC, versioning, pagination | disenar APIs, REST/GraphQL/tRPC, versionado, paginacion |
| `state-machine-patterns` | State machines — transition maps, guards, side effects | state machines, transition maps, guards, lifecycle management |
| `error-handling-patterns` | Error handling — Result types, propagation, graceful degradation | error handling, Result types, degradacion graceful |
| `idempotency-patterns` | Idempotency for on-chain ops, VRF callbacks, WS handlers | idempotencia, deduplicacion, retry-safe, exactly-once |
| `money-decimal-handling` | USDC BigInt precision — parseUnits/formatUnits, fee math | USDC, BigInt, fees, precision decimal, formatUnits/parseUnits |
| `logging-best-practices` | Structured logging — wide events, canonical log lines | logging, wide events, canonical log lines, structured logging |
| `monitoring-observability` | Monitoring — Sentry, Vercel Analytics, alerting, dashboards | monitoring, observabilidad, alertas, dashboards de produccion |
| `sentry` | Sentry for Next.js 16 — error tracking, Session Replay, crons | Sentry, captureException, structured logs, cron monitors |
| `performance-load-testing` | Performance testing — k6, Lighthouse CI, bundle analysis | load tests, performance budgets, bundle analysis, Lighthouse CI |
| `deployment-strategies` | Deploy strategies — canary, blue-green, rollback, progressive | deploys, canary, blue-green, rollback, progressive rollout |
| `github-actions-templates` | GitHub Actions CI/CD workflows | CI/CD con GitHub Actions, automatizar workflows |
| `secrets-management` | Secure secrets management — Vault, GitHub Secrets, scanning | secrets, variables de entorno seguras, Vault, secret scanning |
| `vulnerability-scanner` | Vulnerability analysis — OWASP 2025, supply chain, SBOM/SLSA | vulnerabilidades, OWASP, supply chain security, superficie de ataque |
| `typescript-advanced-types` | Advanced TS types — conditional, mapped, template literals | tipos avanzados, conditional/mapped types, APIs type-safe |
| `typescript-expert` | TypeScript expert — migration, build perf, type gymnastics | TypeScript avanzado, migracion TS, build performance |
| `test-driven-development` | TDD — fail first, then fix | features o bugfixes ANTES de escribir codigo |
| `testing-patterns` | Testing patterns — unit, integration, mocking strategies | tests unitarios, integracion, estrategias de mocking |
| `e2e-testing-patterns` | E2E testing with Playwright | tests E2E Playwright, tests flaky, testing standards |
| `expect-cli` | Adversarial browser testing via Expect CLI | expect, adversarial test, browser test, QA, break it |
| `systematic-debugging` | Systematic debugging before proposing fixes | bugs, test failures, comportamiento inesperado, ANTES de proponer fixes |
| `verification-before-completion` | Verify completion before claiming done | afirmar que el trabajo esta completo, ANTES de commit o PR |
| `zod-4` | Zod 4 schema validation (breaking changes from v3) | Zod para validacion, cambios breaking desde v3 |
| `clean-architecture` | SOLID, hexagonal architecture, ports/adapters, DDD | SOLID, arquitectura hexagonal, ports/adapters, DDD |
| `clean-code` | Code quality, readability, refactoring for clarity | codigo nuevo, revisar calidad, refactorizar para claridad |
| `verify-skills` | Verify skill content against actual project code | verificar compliance, auditar implementacion, check patterns |

---

## Post-training Skills

Skills cuyo conocimiento es **posterior al cutoff de entrenamiento del modelo** (Enero 2026) o que documentan APIs/versiones con cambios importantes que el modelo no domina por defecto. El comando `enforce-skills` las prioriza en el tier **Core** (Paso 3) — siempre lectura completa antes de tocar codigo de su scope.

Criterio de inclusion: la skill cubre una libreria/herramienta/version cuya documentacion estable salio en 2025-2026, o tiene breaking changes vs la version anterior, o es una herramienta de nicho que el modelo no conoce. Si la skill cubre conceptos genericos estables (clean code, SOLID, error handling), NO va aqui.

### Frameworks y libs con cambios recientes

- `nextjs16-skills` — Next.js 16 (release Q4 2025)
- `next-cache-components` — Cache Components solo desde N16
- `next-best-practices` — incluye App Router + RSC + N16
- `next-upgrade` — codemods y migracion N16
- `nextjs-rate-limiting-protection` — N16+ APIs
- `core-web-vitals` — INP en lugar de FID, thresholds 2025
- `vercel-react-best-practices` — React 19.2 + N16.2
- `vercel-composition-patterns` — React 19 APIs + React Compiler (verified 2026-05-01)
- `tailwind-v4-shadcn` — Tailwind v4 (`@theme inline`, breaking vs v3)
- `shadcn-ui` — CLI v4.0+ (mar 2026), `shadcn apply` (abr 2026), Radix/Base UI
- `tanstack-query` — v5 (cambios fuertes en API)
- `tanstack-table` — v8 headless
- `zod-4` — Zod 4 (breaking changes desde v3)
- `vitest-worker-testing` — Vitest 4.1+ (`pool: 'forks'`)
- `react-component-testing` — Vitest + RTL para React 19
- `accessibility` — ISO/IEC 40500:2025 + N16.2 + Tailwind v4 + Framer Motion 12
- `pwa-mobile-optimization` — N16.2 App Router + Serwist
- `seo` — N16.2 metadata API + AI Overviews 2026 + GSAP 3.14

### Web3 / blockchain

- `frontend-web3` — Wagmi v2 + viem 2.x
- `usdc-erc20-approval-flows` — Wagmi v2 hooks (`useSimulateContract`)
- `solidity-ronin` — Hardhat 3, OpenZeppelin v5, Solidity 0.8.28
- `uups-proxy-patterns` — OZ v5 UUPSUpgradeable
- `defi-security` — OWASP SC Top 10 2026
- `blockchain-game-security` — OWASP SC Top 10 2026 + CVEs 2026 + N16 + WS
- `slither-analysis` — Slither 0.11.x
- `aderyn-analysis` — Cyfrin Aderyn
- `foundry-fuzz-testing` — forge invariant 2026
- `contract-invariant-testing` — Foundry stateful + Echidna 2026
- `subgraph-indexing` — graph-cli reciente
- `ronin-waypoint-integration` — SDK actual
- `rns-integration` — Ronin Name Service SDK
- `gnosis-safe-multisig` — Safe v1.3.0 + protocol-kit
- `add-game` — end-to-end con stack 2026 (interna del proyecto)
- `commit-reveal-games` — OZ v5 + viem (interna del proyecto, post-MVP)
- `deploy-ronin` — Ronin Saigon/mainnet + Sourcify
- `duel-state-recovery` — viem `getLogs` + Ronin 200-block chunking
- `game-result-verification` — viem 2.47.12 + Wagmi v2 + Ronin L2 hardfork 2026-05-12
- `matchmaking-engine` — viem + Redis Lua atomic pairing (interna del proyecto)
- `money-decimal-handling` — viem `parseUnits`/`formatUnits` + BigInt
- `on-chain-event-listener` — viem `watchContractEvent` + Ronin chunking
- `operator-wallet-management` — viem `nonceManager` + Redis INCR
- `ws-protocol` — ws lib + SIWE + Ronin (interna del proyecto)
- `siwe-authentication` — EIP-4361 + viem/siwe + Redis GETDEL
- `chess-anti-cheat` — Stockfish 18 (ene 2026) + Maia-2 + frameworks 2026

### Tooling y herramientas de nicho

- `agent-browser` — herramienta interna del proyecto
- `agentation` — herramienta interna del proyecto
- `agentation-self-driving` — herramienta interna del proyecto
- `expect-cli` — herramienta interna del proyecto
- `qa-visual` — usa agent-browser (interno)
- `sileo-toast-notifications` — libreria de nicho
- `gsap-react` — `useGSAP` hook (introducido v3.12)
- `gsap-core` — v3.12+ (todos plugins free desde v3.12)
- `gsap-scrolltrigger` — v3.12+
- `gsap-plugins` — v3.12+ (catalogo completo free)
- `gsap-utils` — v3.12+ utilidades matematicas
- `gsap-performance` — patrones modernos (transforms, will-change, quickTo)
- `framer-motion-game-animations` — Framer Motion v12
- `playwright-best-practices` — Playwright 1.59+ (SIWE, wallet mocking)
- `e2e-testing-patterns` — Playwright 1.59.1 + agentic workflows 2026
- `websocket-client-react` — React 19.2+ `useEffectEvent` + `useSyncExternalStore`
- `sentry` — Sentry para Next.js 16
- `state-machine-patterns` — XState v5.31.0
- `railway-general-knowledge` — plataforma con cambios frecuentes (CLI, Turborepo workers)
- `performance-load-testing` — k6 1.7.1 + lighthouse 12.6.1 + web-vitals 5.2.0 (verified 2026-05-01)

### Seguridad y observabilidad recientes

- `vulnerability-scanner` — OWASP 2025, SBOM/SLSA
- `security-hardening-app` — CSP nonce N16, CSWSH
- `nextjs-rate-limiting-protection` — N16+ patterns
- `data-validation-patterns` — Zod 4 en boundaries
- `monitoring-observability` — Vercel Analytics + Sentry actual
