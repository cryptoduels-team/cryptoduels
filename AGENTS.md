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

### Meta-skills (orquestacion)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing | `agent-browser` |  |
| Setting up a subgraph for Ronin contracts | `subgraph-indexing` | cuando se implementa indexación de eventos o leaderboards |
| Setting up or modifying turbo.json | `turborepo-monorepo` | cuando se configura el monorepo o se trabaja con workspaces |

### Contratos (scope: contracts, vault, resolver)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Writing invariant or property-based tests | `contract-invariant-testing` | cuando se implementan invariant tests o property-based tests |
| Deploying or configuring Gnosis Safe on Ronin | `gnosis-safe-multisig` | cuando se configura ownership multisig o se ejecutan upgrades via Safe |
| Writing UUPS upgradeable contracts | `uups-proxy-patterns` | cuando se implementan contratos upgradeables o se ejecutan upgrades |

### Backend (scope: worker, ws)

| Accion | Skill | Trigger |
|--------|-------|---------|
| Implementing Redis caching for the worker | `caching-strategies` | cuando se implementa caching o se optimizan queries repetitivas |
| Implementing per-player mutex or locks | `concurrency-patterns` | cuando se manejan operaciones concurrentes o se previenen race conditions |
| Structuring worker services with dependency injection | `dependency-injection-node` | cuando se estructura el worker con dependencias inyectables |
| Implementing worker startup and state recovery after crash or deploy | `duel-state-recovery` | cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado |
| Designing internal event flow in the worker | `event-driven-architecture` | cuando se diseña el flujo de eventos interno del worker |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | cuando se implementa escucha de eventos on-chain en el worker |
| Implementing multi-step duel creation flow | `saga-orchestration` | cuando se implementan flujos multi-paso con compensación |

### Frontend (scope: frontend, lobby, games, wallet)

| Accion | Skill | Trigger |
|--------|-------|---------|
| animar con GSAP | `gsap-core` | cuando uses GSAP tweens, timelines, o animaciones scroll en la landing page |
| optimizar animación GSAP | `gsap-performance` | cuando optimices rendimiento de animaciones GSAP o investigues jank/fps |
| SplitText GSAP | `gsap-plugins` | cuando uses plugins de GSAP como SplitText, Flip, ScrambleText, Draggable |
| ScrollTrigger | `gsap-scrolltrigger` | cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page |
| gsap.utils | `gsap-utils` | cuando uses utilidades matemáticas de GSAP para calcular valores de animación |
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
