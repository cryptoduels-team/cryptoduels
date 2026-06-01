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
| D1 | Game components (`games/**/*.tsx`) MUST import from `motion/react` (`m`, `AnimatePresence`). Static mount without animation = BLOCKER. Exception: pure CSS 3D visual components (e.g., DiceVisual, CoinVisual) where motion.div would flatten `preserve-3d` — must document exception in JSDoc. | BLOCKER | `apps/web/src/games/**/*.tsx` |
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
- `.only` / `.skip` / `.todo` policy — taxonomy (BLOCKER scope below):
  - **PROHIBITED**: `it.only` / `describe.only` / `test.only` in committed tests — runs only that test in CI, hides all others. Always BLOCKER.
  - **PROHIBITED**: Unconditional `it.skip` / `describe.skip` / `test.skip` — silently disables a test forever. BLOCKER unless one of the allowed forms below.
  - **PROHIBITED**: `describe.skip` blocks used as documentation containers (no executable tests inside). Move the content to a comment or a `.md` file. BLOCKER.
  - **ALLOWED**: `test.skip(condition, "reason")` (Playwright runtime conditional) — skips when an environment / fixture precondition is false. Must have an explicit reason string.
  - **ALLOWED**: `const describeIfX = X_AVAILABLE ? describe : describe.skip` for external-service-dependent suites (Redis, RPC, network) — must be a boolean gate, not a permanent disable.
  - **ALLOWED**: `it.todo("<spec name>")` to lock a contract before implementation lands (TDD spec-lock). MUST be preceded by a comment line starting with `// TODO-SPEC:` that names the issue / constitution section / context. The TODO-SPEC marker is the audit trail — without it, the `.todo` is treated as a stale placeholder and rejected.
  - **ALLOWED**: `test.skip(true, "BLOCKED-BY: <upstream-issue|engram-#> — alt coverage: <path>")` when an upstream library bug or environment mismatch makes a test unrunnable AND a documented alternative test covers the same path. MUST be preceded by a comment line starting with `// BLOCKED-BY:` naming the blocking issue and the alternative coverage. The skip lifts when the upstream fix lands — without the marker, the skip is treated as a permanent disable and rejected.
  - **Automated enforcement (F3-G2b)**: the pre-commit hook runs `scripts/check-skip-todo-markers.mjs` over every staged test file. The same check is exposed as `pnpm check:skip-policy:all` for repo-wide verification and as `pnpm test:skip-policy` for the script's own test suite. A cluster of consecutive `it.todo(...)` / `test.skip(true,...)` calls separated by blank lines and comments may share a single marker placed above the leader.
- **Storage layout drift gate (F3-G6)**: the pre-commit hook also runs `scripts/check-storage-on-dep-bump.mjs`. When the staged diff bumps a Solidity-relevant dependency (`@openzeppelin/contracts`, `@openzeppelin/contracts-upgradeable`) in `package.json` or `pnpm-lock.yaml`, it spawns `pnpm --filter contracts storage:check`. If the storage layout sentinel detects AST drift, the commit is blocked with an actionable error pointing at `pnpm --filter contracts storage:update` (interactive, TTY-gated). Without this gate, the drift accumulates silently until a downstream PR's V1 verification surfaces it (the engram-#1113 / PR #333 hotfix scenario). Test suite: `pnpm test:storage-drift`. Manual run: `pnpm check:storage-drift`.
- **File size gate (F3-G7)**: the pre-push hook runs `scripts/check-file-size.mjs` to enforce the CLAUDE.md "Maximo 400 lineas por archivo" convention. **Differential mode**: warns only when this push moves a file ACROSS the 400 LoC threshold (≤ 400 → > 400) — files already over the limit on the remote stay silent, so the warn channel keeps signal-to-noise high. **Exemptions** (director-confirmed 2026-05-28): test files (`.test.*`, `.spec.*`), `contracts/scripts/` (E2E engineering scripts), and ephemeral / generated paths (`.stryker-tmp/`, `generated/`, `dist/`, `.next/`, `coverage/`, `typechain*/`, `artifacts/`, `cache/`). **WARN-only today** (exit 0); the switch to fail-hard lands after the two pre-existing prod violators are split (`apps/worker/src/matchmaking/bot.ts` 454 LoC and `apps/web/src/games/higher-lower/HigherLowerAnimation.tsx` 439 LoC). Test suite: `pnpm test:file-size`. Manual run: `pnpm check:file-size` (compares working tree vs `origin/main` by default; pass paths as arguments for ad-hoc checks).

## Git

- Conventional Commits required.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.

---
## Skills — Auto-invocacion

Skills ubicadas en `.claude/skills/`. Para otros agentes, ejecutar `./skills/setup.sh --all` para crear symlinks.

### Meta-skills (orquestacion)

| Accion | Skill | Trigger |
|--------|-------|---------|
| agregar nuevo juego P2P | `add-game` | cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de... |
| Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing | `agent-browser` |  |
| Use when the user asks to \"critique this page,\" \"add design annotations,\" \"review the UI,\" \"self-driving mode,\" \"auto-annotate,\" or wants an AI agent to autonomously add design feedback annotations to a web page via the browser | `agentation-self-driving` |  |
| Use when relevant: Add Agentation visual feedback toolbar to a Next.js project | `agentation` |  |
| Use when cloning a new repo, onboarding, or evaluating third-party libraries | `analyze-new-repo` |  |
| revisar diff multidimension | `code-review` | revisar codigo o PR de forma agnostica al agente, sin plugins de Claude Code |
| implementar juego con elección del jugador | `commit-reveal-games` | cuando implementes juegos con elección del jugador (commit-reveal), NO para V... |
| Use when the user requests deployment actions like \"deploy my app\", \"deploy and give me the link\", \"push this live\", or \"create a preview deployment\" | `deploy-to-vercel` |  |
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

### Contratos (scope: contracts, vault, resolver)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when relevant: Run Cyfrin Aderyn static analysis as a second opinion to Slither | `aderyn-analysis` |  |
| Use when relevant: GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity) | `blockchain-game-security` |  |
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| revisar seguridad de contratos | `contract-security` | cuando revises seguridad, analices vulnerabilidades, prepares auditorias, end... |
| deploy en Saigon/mainnet | `deploy-ronin` | cuando deploys contratos, configures .env, verifiques en Sourcify, o hagas po... |
| Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge | `foundry-fuzz-testing` |  |
| Deploying or configuring Gnosis Safe on Ronin | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| run slither on contracts | `slither-analysis` |  |
| escribir contratos Solidity | `solidity-ronin` | cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy |
| escribir tests de contratos | `solidity-testing` | cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades |
| Writing UUPS upgradeable contracts | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |

### Backend (scope: worker, ws)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when relevant: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management | `chess-anti-cheat` |  |
| Implementing per-player mutex or locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Structuring worker services with dependency injection | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Designing internal event flow in the worker | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Implementing or modifying matchmaking queue logic | `matchmaking-engine` | cuando se implementa o modifica el motor de matchmaking o colas de duelos |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing operator transaction sending | `operator-wallet-management` | cuando se implementa el operator wallet, se gestionan transacciones del backe... |
| Working with Redis data structures | `redis-patterns` | cuando se trabaja con Redis como data store del worker |
| Implementing circuit breaker for RPC calls | `worker-resilience` | cuando se implementa tolerancia a fallos, graceful shutdown, inicialización d... |
| Implementing multi-step duel creation flow | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |
| Implementing SIWE authentication flow | `siwe-authentication` | cuando se implementa autenticación SIWE o sesiones de usuario |
| Writing or debugging worker tests with Vitest | `vitest-worker-testing` | cuando se escriben o depuran tests del worker Node.js con Vitest |
| configurar servidor WebSocket | `ws-protocol` | cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backe... |

### Frontend (scope: frontend, lobby, games, wallet)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens | `accessibility` |  |
| diseño premium o tipo Apple | `apple-experience-design` | cuando diseñes UI premium, animaciones con peso físico, experiencia tipo Appl... |
| Use when relevant: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics | `industrial-brutalist-ui` |  |
| diagnosticar Core Web Vitals | `core-web-vitals` | cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals |
| Implementing game animations (coin flip, dice, higher/lower) | `framer-motion-game-animations` | cuando se implementan animaciones de juego o transiciones de resultado |
| conectar wallet con Tanto/Wagmi | `frontend-web3` | cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o jue... |
| verificar resultado de duelo contra blockchain | `game-result-verification` | cuando implementes verificación de resultado on-chain, watch de evento DuelRe... |
| animar con GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, o animaciones scroll en la landing page |
| optimizar animación GSAP | `gsap-performance` | cuando optimices rendimiento de animaciones GSAP o investigues jank/fps/INP |
| SplitText GSAP | `gsap-plugins` | cuando uses plugins de GSAP como SplitText, Flip, ScrambleText, Draggable |
| integrar GSAP con React | `gsap-react` | cuando integres GSAP con React o Next.js, o configures animaciones GSAP en co... |
| ScrollTrigger | `gsap-scrolltrigger` | cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page |
| gsap.utils | `gsap-utils` | cuando uses utilidades matemáticas de GSAP para calcular valores de animación |
| construir landing page | `landing-page-patterns` | cuando construyas landing pages, paginas de marketing, o optimices conversion |
| crear paginas/layouts Next.js | `next-best-practices` | cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route... |
| Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag | `next-cache-components` |  |
| implementar rate limiting API | `nextjs-rate-limiting-protection` | cuando implementes rate limiting, proteccion API, DDoS, o throttling en Next.js |
| migrar a Next.js 16 | `nextjs16-skills` | cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16 |
| Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI, Playwright MCP | `playwright-best-practices` |  |
| Setting up PWA for mobile users | `pwa-mobile-optimization` | cuando se optimiza para mobile o se configura PWA |
| verificar UI antes de ship | `qa-visual` | cuando hagas QA visual, smoke testing, visual regression, o verificacion de U... |
| Use when relevant: React component testing with Vitest + React Testing Library for CryptoDuels Next.js 16.2 App Router | `react-component-testing` |  |
| Run react-doctor scan after editing React code in apps/web to catch correctness, performance, Next.js, and architecture regressions before commit; abort if score drops below the 95/100 floor | `react-doctor` |  |
| Use when relevant: Upgrades existing websites and apps to premium quality | `redesign-existing-projects` |  |
| Displaying player addresses in lobby or duel screens | `rns-integration` | cuando se muestra un address de jugador en la UI |
| Integrating Ronin Waypoint keyless wallet | `ronin-waypoint-integration` | cuando se integra Ronin Waypoint o se configura Gas Sponsoring |
| Use when asked to \"improve SEO\", \"optimize for search\", \"fix meta tags\", \"add structured data\", \"sitemap\", or \"search engine optimization\" | `seo` |  |
| instalar componentes shadcn/ui | `shadcn-ui` | cuando instales componentes shadcn/ui, personalices temas, o elijas entre Rad... |
| Showing toast notifications to users | `sileo-toast-notifications` | cuando se muestran notificaciones toast al usuario |
| Use when relevant: Teaches the AI to design like a high-end agency | `high-end-visual-design` |  |
| inicializar Tailwind v4 + shadcn | `tailwind-v4-shadcn` | cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme in... |
| Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination | `tanstack-query` |  |
| Use when relevant: TanStack Table v8 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination | `tanstack-table` |  |
| Use when relevant: Senior UI/UX Engineer | `design-taste-frontend` |  |
| implementar approve USDC | `usdc-erc20-approval-flows` | cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transfe... |
| Use when relevant: Patrones de composicion React que escalan | `vercel-composition-patterns` |  |
| Use when relevant: Guia de optimizacion de rendimiento para React 19.2 y Next.js 16.2 basada en las directrices de Vercel Engineering | `vercel-react-best-practices` |  |
| revisar UI/UX | `web-design-guidelines` | cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines |
| crear o modificar useWebSocket hook | `websocket-client-react` | cuando trabajes con WebSocket client React, useWebSocket hook, reconexión aut... |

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
