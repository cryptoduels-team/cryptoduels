# CryptoDuels — Project Specification

> Currency: verified against codebase 2026-09-16

CryptoDuels is a P2P duel platform on Ronin L2 (OP Stack). Players deposit USDC, get matched via Redis-backed matchmaking, compete in instant games (CoinFlip, Dice, Higher/Lower) resolved via Ronin VRF, and skill games (Chess, Pong) resolved by the worker. Winner takes 2× entry − fee. The platform is an intermediary, not a house.

### Player Journey (Duel Flow)

1. Wallet connect (Ronin / Waypoint keyless) → SIWE auth on WS
2. Deposit USDC → balance recorded on-chain (Vault escrow)
3. Select game + tier → join matchmaking queue
4. Peer matched → `createDuel()` tx signed by operator wallet
5. VRF request → ~6s callback → `resolve()` on-chain → winner credited
6. Withdraw anytime (independent of backend)

## Index

| Document | Content |
|----------|---------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level diagram, duel flow, components, decisions |
| [STACK.md](STACK.md) | Tech stack, dependencies, monorepo structure, versions |
| [ECONOMY.md](ECONOMY.md) | Tiers, fees, distributions, cost projections |
| [GAMES.md](GAMES.md) | Game types, resolver logic, plugin system, anti-cheat |
| [SECURITY.md](SECURITY.md) | Threat model, invariants, audit checklist |
| [CONVENTIONS.md](CONVENTIONS.md) | Coding standards and conventions |
| [RONIN.md](RONIN.md) | Ronin ecosystem, RPC, Gas, SDKs, grants |
| [PHASES.md](PHASES.md) | Implementation phases, roadmap, checklist |
| [PRE-MAINNET-CHECKLIST.md](PRE-MAINNET-CHECKLIST.md) | Pre-mainnet deployment checklist |
| [security/threat-model.md](../security/threat-model.md) | STRIDE threat model |
| [compliance.md](../compliance.md) | Regulatory compliance (RGPD + CRA) |
| [dependencies.md](../dependencies.md) | Dependency inventory and admission |
| [README.md](../README.md) | Project overview, quick start |
| [diagrams/README.html](diagrams/README.html) | Flow diagrams (nuevo en este PR) |

---

*This index replaces the previous monolithic SPEC.md with a concise overview and link index. All deep content lives in the linked documents.*