# CryptoDuels

P2P crypto duels on Ronin. Two players enter, one walks away with the pot — verifiable on-chain.

## Requirements

- **Node.js 24.x** — current LTS ("Krypton"), supported until April 2028. `engines.node` in
  `package.json` is the single source of truth: CI resolves Node from it (`node-version-file`),
  and Vercel and Railway read the same field.
- **pnpm 12.5.1** — pinned by `packageManager`.

```bash
corepack enable           # installs the pinned pnpm
pnpm env use --global 24  # one-time: pnpm downloads Node 24 and runs EVERY script with it
```

With those two commands, `pnpm run`, `pnpm test` and the git hooks execute on Node 24 even when
your system Node is older — `pnpm exec node --version` is the check. This is the only mechanism
that works: the declarative pnpm settings were measured and do not do it (`engineStrict` only
guards dependency compatibility; `useNodeVersion` is not recognised in pnpm 12 and `nodeVersion`
has no observable effect on the executed runtime).

Previously setup: your machine may still need the equivalent for anything you run OUTSIDE pnpm
(`node`, `npx`): `fnm install 24 && fnm default 24`.

### Run tools through pnpm, never through npm or npx

- **`pnpm dlx <tool>`** instead of `npx <tool>` — same one-off tool, but executed with the same
  Node 24 runtime as the scripts.
- **`pnpm outdated` / `pnpm update` / `pnpm add`** instead of the npm equivalents. `npm install`
  writes `package-lock.json` and ignores `pnpm-workspace.yaml` (workspace layout, `nodeLinker`,
  security overrides), leaving a `node_modules` that **no gate in this repo validates**.
- `node` already resolves to Node 24 because pnpm puts its runtime first on PATH. `npx` and `npm`
  may still be whatever the machine ships — do not rely on them.

That is the whole rule: one package manager, one runtime. If a command tells you to use `npm`,
look for the pnpm equivalent first.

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
- [docs/product/SPEC.md](docs/product/SPEC.md) — Project specification and overview
- [docs/product/STACK.md](docs/product/STACK.md) — Full tech stack and versions
- [docs/product/ARCHITECTURE.md](docs/product/ARCHITECTURE.md) — System architecture
- [docs/product/CONVENTIONS.md](docs/product/CONVENTIONS.md) — Coding conventions and standards
- [docs/product/ECONOMY.md](docs/product/ECONOMY.md) — USDC economy, fees, tier system
- [docs/product/GAMES.md](docs/product/GAMES.md) — Game types and rules
- [docs/product/SECURITY.md](docs/product/SECURITY.md) — Security model and threat analysis
- [docs/product/PHASES.md](docs/product/PHASES.md) — Implementation phases and roadmap
- [docs/product/RONIN.md](docs/product/RONIN.md) — Ronin ecosystem reference
- [docs/product/COMPETITORS.md](docs/product/COMPETITORS.md) — Competitor analysis
- [GGA-rules.md](GGA-rules.md) — Automated code review rules (GGA)

## Contributing

See [docs/product/CONVENTIONS.md](docs/product/CONVENTIONS.md) for coding standards, commit format, and project conventions.

UI text is in Spanish (es-ES). Code and identifiers are in English.

## License

Private — All rights reserved.
