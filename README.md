# CryptoDuels

P2P crypto duels on Ronin. Two players enter, one walks away with the pot — verifiable on-chain.

## Quick Start

```bash
pnpm install
pnpm dev
```

## Architecture

| Layer | Path | Description |
|-------|------|-------------|
| **Smart Contracts** | `contracts/` | Solidity 0.8.28, UUPS proxy, Ronin VRF resolution |
| **Backend** | `apps/worker/` | Node.js WebSocket service, Redis, SIWE auth, matchmaking |
| **Frontend** | `apps/web/` | Next.js 16 App Router, React 19, Wagmi v2 |
| **Shared** | `packages/shared/` | TypeScript types, Zod schemas, constants |

## Tech Stack

| Category | Stack |
|----------|-------|
| Contracts | Solidity 0.8.28 · Hardhat 3 · UUPS Proxy · Ronin VRF |
| Backend | Node.js · WebSocket (ws) · Redis (ioredis) · SIWE |
| Frontend | Next.js 16 · React 19 · Tailwind v4 · Framer Motion · Wagmi v2 |
| Shared | TypeScript ~6.0 · Zod 4 · Biome |
| Infra | Turborepo · Vercel (web) · Railway (worker) |

## Documentation

- [CONTEXT.md](CONTEXT.md) — Domain terminology and glossary
- [docs/SPEC.md](docs/SPEC.md) — Project specification and overview
- [docs/STACK.md](docs/STACK.md) — Full tech stack and versions
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md) — Coding conventions and standards
- [docs/ECONOMY.md](docs/ECONOMY.md) — USDC economy, fees, tier system
- [docs/GAMES.md](docs/GAMES.md) — Game types and rules
- [docs/SECURITY.md](docs/SECURITY.md) — Security model and threat analysis
- [docs/PHASES.md](docs/PHASES.md) — Implementation phases and roadmap
- [docs/RONIN.md](docs/RONIN.md) — Ronin ecosystem reference
- [docs/COMPETITORS.md](docs/COMPETITORS.md) — Competitor analysis
- [GGA-rules.md](GGA-rules.md) — Automated code review rules (GGA)

## Contributing

See [docs/CONVENTIONS.md](docs/CONVENTIONS.md) for coding standards, commit format, and project conventions.

UI text is in Spanish (es-ES). Code and identifiers are in English.

## License

Private — All rights reserved.
