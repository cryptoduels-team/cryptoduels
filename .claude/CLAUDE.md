# CryptoDuels

@AGENTS.md
@GGA-rules.md

## Claude Code

### Comandos útiles

- `pnpm type-check` - verificación tipos (tras cambios TS/TSX/SOL)
- `pnpm verify-skills` - verifica compliance skills contra codebase
- `pnpm verify-skills --check-only <skill>` - solo score, sin cambios

### Skills

`.opencode/skills/` es fuente de verdad. Versión de Claude Code en `.claude/skills/` se genera automáticamente:

```bash
node .opencode/skills/skill-sync/assets/claude-sync.mjs
```

Correr tras crear/modificar cualquier skill en `.opencode/skills/`.

### MCP

`claude mcp` lee `.mcp.json` raiz — no duplicar.

### Seguridad on-chain

- NUNCA hardcodear private keys o mnemonics
- USDC: exact approval (NUNCA unlimited)
- on-chain results: verificar contra bloque vs optimista

<!-- claude-skill-sync:begin -->
| Skill | Descripcion |
| ------- | ----------- |
| accessibility | Audit and improve web accessibility following WCAG 2.2 guide |
| add-game | End-to-end guide for adding a new game to CryptoDuels. Cover |
| aderyn-analysis | Run Cyfrin Aderyn static analysis as a second opinion to Sli |
| agent-browser | Browser automation CLI for AI agents via Chrome CDP. Use whe |
| agentation | Add Agentation visual feedback toolbar to a Next.js project |
| agentation-self-driving | Autonomous design critique mode using the Agentation annotat |
| analyze-new-repo | Analyze an unfamiliar repository — architecture, execution m |
| api-patterns | API design principles and decision-making. REST vs GraphQL v |
| apple-experience | Deep Apple design philosophy applied to web development. Not |
| bdd-gherkin | Escribir features Gherkin y step definitions Cucumber en Cry |
| blockchain-game-security | GGA security rules for CryptoDuels — full-stack (Next.js + W |
| bountyforge | All-round bug bounty skill — parallelized agents for smart c |
| brutalist-skill | Raw mechanical interfaces fusing Swiss typographic print wit |
| caching-strategies | Caching strategies for CryptoDuels — two-layer architecture: |
| chess-anti-cheat | Chess cheating detection and prevention for CryptoDuels — en |
| clean-architecture | SOLID principles, hexagonal architecture, ports and adapters |
| clean-code | Pragmatic coding standards - concise, direct, no over-engine |
| code-review | Motor de revisión de código agnóstico (host-independiente).  |
| commit-reveal-games | Commit-reveal pattern for CryptoDuels P2P games where player |
| concurrency-patterns | Concurrency patterns for CryptoDuels Node.js backend worker. |
| contract-invariant-testing | Property-based and invariant testing for CryptoDuels smart c |
| core-web-vitals | Core Web Vitals (LCP, INP, CLS) diagnostico y optimizacion p |
| data-validation-patterns | Data validation patterns with Zod for CryptoDuels. WebSocket |
| defi-security | DeFi security patterns, attack vectors, audit tooling, and a |
| dependency-injection-node | Dependency injection patterns for CryptoDuels Node.js worker |
| deploy-ronin | Deployment operations for Ronin blockchain — Saigon testnet  |
| deploy-to-vercel | Deploy applications and websites to Vercel. Use when the use |
| deployment-strategies | Estrategias de deploy para produccion en CryptoDuels. Canary |
| duel-state-recovery | Worker state recovery for CryptoDuels on restart, crash, or  |
| e2e-testing-patterns | Master end-to-end testing with Playwright to build reliable  |
| enforce-skills | Pipeline unificado: carga skills + grill gate + TDD + SDD. O |
| enterprise-review | Review PR enterprise en rondas adaptativas (R0 pre-flight +  |
| error-handling-patterns | Master error handling patterns across languages including ex |
| event-driven-architecture | Event-driven architecture patterns for CryptoDuels Node.js w |
| expect-cli | Run adversarial browser tests against code changes. Use afte |
| foundry-fuzz-testing | Fuzz and invariant testing for CryptoDuels contracts using F |
| framer-motion-game-animations | Framer Motion game animation patterns for CryptoDuels instan |
| frontend-web3 | Frontend Web3 integration for CryptoDuels — wallet connectio |
| game-result-verification | On-chain game result verification in React for CryptoDuels — |
| github-actions-templates | Create production-ready GitHub Actions workflows for automat |
| github-pr | Create high-quality Pull Requests with conventional commits  |
| gnosis-safe-multisig | Gnosis Safe (Safe{Wallet}) multisig deployment and managemen |
| grill-with-docs | Relentless interview to sharpen a plan or design, building a |
| gsap-core | GSAP core animation engine — tweens, timelines, easing, stag |
| gsap-performance | GSAP animation performance optimization — transforms over la |
| gsap-plugins | GSAP plugins — SplitText, MorphSVG, DrawSVG, Flip, MotionPat |
| gsap-react | GSAP + React/Next.js integration — useGSAP hook, contextSafe |
| gsap-scrolltrigger | GSAP ScrollTrigger for scroll-linked animations — trigger, s |
| gsap-utils | GSAP utility functions — clamp, mapRange, normalize, interpo |
| idempotency-patterns | Patrones de idempotencia para operaciones on-chain, VRF call |
| landing-page-patterns | Landing page conversion patterns for Web3 gaming platforms.  |
| learn | Trigger: investigar tema nuevo, crear skill de produccion. G |
| logging-best-practices | Logging best practices focused on wide events (canonical log |
| matchmaking-engine | Matchmaking engine for CryptoDuels P2P duels. Per-gameType+t |
| message-protocol-design | WebSocket message protocol design for CryptoDuels. Message e |
| money-decimal-handling | Manejo preciso de USDC (6 decimales) con BigInt/viem, almace |
| monitoring-observability | Monitoring y observabilidad para Next.js en produccion con S |
| next-best-practices | Next.js best practices - file conventions, RSC boundaries, d |
| next-cache-components | Next.js 16 Cache Components - PPR, use cache directive, cach |
| next-upgrade | Hint: [version-destino]. Actualizar Next.js siguiendo guias  |
| nextjs-rate-limiting-protection | Advanced Next.js 16+ API rate limiting with sliding window a |
| nextjs16-skills | Key facts and links for Next.js 16 (v16.3+). Use for plannin |
| observability-sli-slo | SLI/SLO observability framework for CryptoDuels. Service Lev |
| on-chain-event-listener | On-chain event subscription for CryptoDuels backend worker o |
| operator-wallet-management | Operator hot wallet management for CryptoDuels backend worke |
| output-skill | Overrides default LLM truncation behavior. Enforces complete |
| performance-load-testing | Performance y load testing con k6 para API y WebSocket (work |
| playwright-best-practices | Patrones Playwright para tests E2E en CryptoDuels: autentica |
| ponytail | Forces the laziest solution that actually works, simplest, s |
| ponytail-audit | Whole-repo audit for over-engineering. Like ponytail-review, |
| ponytail-debt | Harvest every `ponytail:` comment in the codebase into a deb |
| ponytail-help | Quick-reference card for all ponytail modes, skills, and com |
| ponytail-review | Code review focused exclusively on over-engineering. Finds w |
| pwa-mobile-optimization | PWA setup for CryptoDuels on Next.js 16.2 App Router with Se |
| qa-visual | Visual QA testing — agent-browser smoke checks + Playwright  |
| railway-general-knowledge | Railway platform general knowledge — project setup, service  |
| react-component-testing | React component testing with Vitest + React Testing Library  |
| react-doctor | Use when finishing a feature, fixing a bug, or before commit |
| redesign-skill | Upgrades existing websites and apps to premium quality. Audi |
| redis-patterns | Redis data structure patterns for CryptoDuels worker. Unifie |
| resilience-patterns | Resilience and lifecycle patterns for CryptoDuels Node.js ba |
| rns-integration | Ronin Name Service (RNS) integration — display .ron names in |
| ronin-waypoint-integration | Ronin Waypoint (keyless wallet) integration for CryptoDuels. |
| saga-orchestration | Saga orchestration pattern for CryptoDuels multi-step flows. |
| secrets-management | Secure secrets management for CI/CD pipelines and Vercel/Nex |
| security-hardening-app | Application-level security hardening for CryptoDuels. CSP he |
| self-security-audit | Auto-auditoría de seguridad enterprise-grade para CryptoDuel |
| sentry | Sentry para Next.js 16 — error tracking, performance, struct |
| seo | SEO optimization for CryptoDuels — Next.js 16 App Router met |
| shadcn-ui | shadcn/ui component catalog, installation, customization, th |
| sileo-toast-notifications | |- Sileo toast notification library for CryptoDuels React fr |
| siwe-authentication | SIWE (Sign-In with Ethereum, EIP-4361) authentication for Cr |
| skill-creator | Creates new AI agent skills following the CryptoDuels standa |
| skill-sync | Syncs skill metadata to AGENTS.md auto-invoke tables and aud |
| slither-analysis | Run and interpret Slither 0.11.x static analysis on CryptoDu |
| soft-skill | Teaches the AI to design like a high-end agency. Defines the |
| solidity-ronin | Smart contract development on Ronin blockchain (now Ethereum |
| solidity-testing | Hardhat testing patterns for CryptoDuels Solidity contracts: |
| sprint-journal | Genera una entrada de sprint journal tras completar un featu |
| state-machine-patterns | State machines para flujos de negocio CryptoDuels — 5 domain |
| subgraph-indexing | Indexación de eventos on-chain para CryptoDuels: The Graph s |
| systematic-debugging | Use when encountering any bug, test failure, or unexpected b |
| tailwind-v4-shadcn | | Set up Tailwind v4 with shadcn/ui using @theme inline patt |
| tanstack-query | TanStack Query v5 patterns for CryptoDuels — setup, queries, |
| tanstack-table | TanStack Table v8 headless data table for CryptoDuels — colu |
| test-driven-development | Use when implementing any feature or bugfix, before writing  |
| testing-patterns | Testing patterns and principles. Unit, integration, mocking  |
| turborepo-monorepo | Turborepo monorepo configuration for CryptoDuels. turbo.json |
| typescript-advanced-types | Advanced TypeScript type system - branded/nominal types, con |
| typescript-expert | TypeScript expert - type-level programming, performance opti |
| update-skills | Hint: [--all|--check-only|--deep|--group <nombre>|--list] [n |
| usdc-erc20-approval-flows | ERC-20 USDC approval patterns for CryptoDuels — exact approv |
| uups-proxy-patterns | OpenZeppelin v5 UUPSUpgradeable with hardhat-deploy, initial |
| vercel-composition-patterns |  |
| vercel-react-best-practices | Guia de optimizacion de rendimiento para React 19.2 y Next.j |
| verification-before-completion | Use when about to claim work is complete, fixed, or passing, |
| verify-skills | Verify skill content against actual project code. Detects vi |
| vitest-worker-testing | Vitest 4.1+ testing patterns for CryptoDuels Node.js backend |
| vulnerability-scanner | Advanced vulnerability analysis principles. OWASP 2025/2026, |
| web-design-guidelines | Review UI code for Web Interface Guidelines compliance. Use  |
| websocket-client-react | React WebSocket client hook for CryptoDuels — useWebSocket w |
| ws-protocol | WebSocket protocol for CryptoDuels backend worker — server s |
| zod-4 | Zod 4 schema validation patterns. Trigger: When using Zod fo |
<!-- claude-skill-sync:end -->

