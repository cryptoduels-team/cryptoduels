---
name: subgraph-indexing
description: >-
  The Graph subgraph development for CryptoDuels on Ronin. graph-cli setup,
  subgraph schema design (DuelResolved, Deposited, Withdrawn entities),
  AssemblyScript event handlers, codegen, deploy to The Graph Studio,
  GraphQL queries for leaderboards and duel history, Satsuma/Alchemy as hosted
  alternative, and Ronin-specific deployment (Arbitrum publishing).
  Triggers on subgraph, The Graph, GraphQL, indexer, leaderboard,
  duel history, graph-cli, schema.graphql, subgraph.yaml, Satsuma.
trigger: "cuando se implementa indexación de eventos o leaderboards"
scope: root
auto_invoke:
  - "Setting up a subgraph for Ronin contracts"
  - "Building leaderboards or duel history features"
  - "Writing GraphQL queries for indexed data"
  - "Deploying subgraph to The Graph Studio"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/subgraph/**"
    - "**/schema.graphql"
    - "**/subgraph.yaml"
    - "**/*leaderboard*"
  bashPattern:
    - "graph"
    - "graph-cli"
  priority: 60
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/subgraph-examples.md` — load only when writing AssemblyScript handlers, schema, or GraphQL queries
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Subgraph Indexing — CryptoDuels on Ronin

## 1. Why Subgraph (Not the Event Listener)

Two tools, two jobs:

| Tool | Use case |
|------|----------|
| `evm-event-listener` (on-chain-event-listener) | Live duel state — real-time matchmaking, WS push to clients |
| Subgraph (The Graph) | Historical queries — leaderboards, player lifetime stats, duel history |

The event listener handles the live path. The subgraph handles the analytical path. Never use a subgraph for latency-sensitive operations — indexing lags 1–30 minutes behind chain tip on a fresh index.

Ronin is officially supported by The Graph (network name: `ronin`, chain ID 2020). No self-hosted Graph Node required for mainnet.

## 2. Architecture

```
Ronin blocks
     │
     ▼
Graph Node (hosted on The Graph network)
     │  indexes events emitted by CryptoDuels Vault
     ▼
GraphQL API (Subgraph Studio endpoint)
     │
     ├─► apps/web — leaderboard, player profile, duel history
     └─► apps/worker — (optional) batch analytics, payout audit
```

## 3. Setup

```bash
npm install -g @graphprotocol/graph-cli

# Initialize — CLI will prompt for network, address, ABI, startBlock
graph init cryptoduels-vault

# Project structure after init:
# subgraph/
# ├── subgraph.yaml       # manifest
# ├── schema.graphql      # entities
# ├── abis/
# │   └── Vault.json      # copied from contracts/artifacts
# └── src/
#     └── vault.ts        # AssemblyScript handlers
```

Place the subgraph workspace at `subgraph/` in the monorepo root or as `packages/subgraph/`. Add to `pnpm-workspace.yaml`.

## 4. subgraph.yaml — CryptoDuels Manifest

```yaml
specVersion: 1.3.0
schema:
  file: ./schema.graphql
dataSources:
  - kind: ethereum
    name: Vault
    network: ronin                          # Ronin mainnet — "ronin"
    source:
      address: "0xYOUR_VAULT_ADDRESS"       # set after deploy
      abi: Vault
      startBlock: 0                         # set to contract deployment block
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.9
      language: wasm/assemblyscript
      entities:
        - Duel
        - Player
        - Deposit
        - Withdrawal
      abis:
        - name: Vault
          file: ./abis/Vault.json
      eventHandlers:
        - event: DuelResolved(bytes32,address,address,address,uint256,uint256)
          handler: handleDuelResolved
        - event: Deposited(address,uint256)
          handler: handleDeposited
        - event: Withdrawn(address,uint256)
          handler: handleWithdrawn
      file: ./src/vault.ts
```

`startBlock` is critical for performance. Set it to the block number of the Vault deployment, not 0. Use `npx hardhat deploy --network mainnet` output to retrieve it.

## 5. Schema Design

```graphql
type Duel @entity {
  id: Bytes!               # duelId (bytes32)
  player1: Player!
  player2: Player!
  winner: Player
  entryAmount: BigInt!     # USDC units (6 decimals)
  prizePool: BigInt!       # 2x entryAmount
  fee: BigInt!             # platform fee taken
  game: String!            # "COIN_FLIP" | "DICE" | "HIGHER_LOWER"
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}

type Player @entity {
  id: Bytes!               # wallet address
  totalDuels: Int!
  wins: Int!
  losses: Int!
  totalEntered: BigInt!    # sum of entryAmount across all duels
  totalWon: BigInt!        # sum of prizePool for won duels
  totalFeesPaid: BigInt!
  lastDuelAt: BigInt!
  deposits: [Deposit!]! @derivedFrom(field: "player")
  withdrawals: [Withdrawal!]! @derivedFrom(field: "player")
  duelsAsPlayer1: [Duel!]! @derivedFrom(field: "player1")
  duelsAsPlayer2: [Duel!]! @derivedFrom(field: "player2")
}

type Deposit @entity {
  id: Bytes!               # txHash + log index
  player: Player!
  amount: BigInt!
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}

type Withdrawal @entity {
  id: Bytes!
  player: Player!
  amount: BigInt!
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}
```

`@derivedFrom` creates reverse lookups without storing the relation twice. The `Player` entity aggregates lifetime stats — update these in every handler.

## 6. Event Handlers (AssemblyScript)

Full implementation in `references/subgraph-examples.md`. Key patterns:

```typescript
// src/vault.ts
import { DuelResolved, Deposited, Withdrawn } from "../generated/Vault/Vault"
import { Duel, Player, Deposit, Withdrawal } from "../generated/schema"
import { Bytes, BigInt } from "@graphprotocol/graph-ts"

export function handleDuelResolved(event: DuelResolved): void {
  // 1. Load or create Duel entity
  let duel = new Duel(event.params.duelId)
  // 2. Load or create Player entities for player1 and player2
  let player1 = loadOrCreatePlayer(event.params.player1)
  let player2 = loadOrCreatePlayer(event.params.player2)
  // 3. Update aggregate fields on both players
  player1.totalDuels += 1
  player2.totalDuels += 1
  // 4. Increment wins/losses based on winner
  // 5. save() all entities — order matters (save players before duel)
  player1.save()
  player2.save()
  duel.save()
}
```

Rules:
- Always call `.save()` — unsaved entities are discarded silently.
- `loadOrCreatePlayer` pattern: `Player.load(address)` returns `null` if first seen; create fresh with zero counters.
- IDs must be `Bytes` for address-keyed entities and `bytes32` for duel IDs.
- No `async/await` — AssemblyScript is synchronous.

## 7. Codegen and Build

```bash
# After every schema.graphql or ABI change:
graph codegen    # generates src/generated/ — TypeScript-like types for entities + events

# Compile to WASM:
graph build      # outputs build/ directory
```

Generated types live in `generated/schema.ts` (entities) and `generated/Vault/Vault.ts` (event types). Import these, never write raw entity access manually.

## 8. Deploy to The Graph Studio

```bash
# 1. Create subgraph at https://thegraph.com/studio/
#    — name it "cryptoduels-vault"

# 2. Authenticate (deploy key from Studio dashboard)
graph auth <DEPLOY_KEY>

# 3. Deploy (development version — not yet public)
graph deploy cryptoduels-vault

# 4. Test in Studio playground, then publish to decentralized network
graph publish --protocol-network arbitrum-one
```

Publishing creates an on-chain record on Arbitrum One. Add GRT curation signal (minimum 3,000 GRT recommended) to attract indexers. Without signal, the subgraph may not be indexed.

**Studio endpoint format:**
```
https://api.studio.thegraph.com/query/<USER_ID>/cryptoduels-vault/v0.0.1
```

Use the Studio endpoint (free, private) during development. Switch to the decentralized network endpoint after publishing.

## 9. GraphQL Queries

```graphql
# Top 10 players by wins (leaderboard)
query Leaderboard {
  players(first: 10, orderBy: wins, orderDirection: desc) {
    id
    wins
    losses
    totalDuels
    totalWon
  }
}

# Player duel history
query PlayerHistory($address: Bytes!) {
  player(id: $address) {
    totalDuels
    wins
    losses
    totalEntered
    totalWon
    duelsAsPlayer1(first: 20, orderBy: timestamp, orderDirection: desc) {
      id
      player2 { id }
      winner { id }
      entryAmount
      game
      timestamp
    }
    duelsAsPlayer2(first: 20, orderBy: timestamp, orderDirection: desc) {
      id
      player1 { id }
      winner { id }
      entryAmount
      game
      timestamp
    }
  }
}

# Platform volume and total duels
query PlatformStats {
  duels(first: 1, orderBy: timestamp, orderDirection: desc) {
    id
  }
  players(first: 1, orderBy: totalDuels, orderDirection: desc) {
    totalDuels
    totalEntered
  }
}
```

Pagination: use `first` + `skip` or cursor-based (`where: { id_gt: $lastId }`). Default limit is 100 entities per collection. Never omit `first` in production queries.

## 10. Hosted Alternatives

| Platform | Model | Ronin support | GRT required | Notes |
|----------|-------|---------------|--------------|-------|
| The Graph Studio | Decentralized network | Yes (`ronin`) | Yes (3,000+ GRT to publish) | Official, open |
| Alchemy Subgraphs (ex-Satsuma) | Hosted (centralized) | Check dashboard | No | Acquired by Alchemy; same subgraph format |
| Goldsky | Hosted + streaming | Check dashboard | No | Real-time pipelines, webhooks |
| Ormi | Hosted | Check dashboard | No | Sub-30ms latency claim |
| Self-hosted Graph Node | Docker, own infra | Any EVM | No | Full control, ops overhead |

**When to use Alchemy Subgraphs / Goldsky:** simpler ops, no GRT staking, faster backfill, good for post-MVP when you want reliability without managing indexer incentives. The subgraph format is identical — migrate by redeploying the same files.

**When to use The Graph decentralized network:** censorship resistance, no single point of failure, production mainnet where trust matters.

## 11. Gotchas

| Gotcha | Detail |
|--------|--------|
| `startBlock: 0` performance | Indexing from block 0 on Ronin takes days. Always set to the Vault deployment block. |
| Network name in subgraph.yaml | Must be exactly `ronin` (not `ronin-mainnet`, not `eip155:2020`). |
| Arbitrum required to publish | Publishing to the decentralized network creates on-chain records on Arbitrum One, not Ronin. |
| GRT curation signal | Without 3,000+ GRT signal, indexers may ignore your subgraph. Studio endpoint works without it. |
| Reindexing delay | Schema changes require full reindex. Plan schema carefully before mainnet launch. |
| Not real-time | Subgraph lags 1–30 min on initial index. Use the event listener for live duel state. |
| ABI must match exactly | Event signatures in subgraph.yaml must match the Solidity event signature character-for-character. |
| AssemblyScript strictness | No `null` coalescion, no `?.` operator. All null checks must be explicit `if (entity == null)`. |
| `save()` order | Save referenced entities (Player) before the entity that references them (Duel). |
| Hosted Service deprecated | The Graph Hosted Service is fully deprecated in 2026. Use Studio or alternatives. |

## 12. Anti-Patterns

| Anti-Pattern | Problem |
|-------------|---------|
| Using subgraph for live duel state | Indexing lag makes it unsuitable for matchmaking or real-time UX |
| Omitting `startBlock` | Indexing entire Ronin history wastes days and compute |
| Barrel importing from `generated/` | Import specific types only; generated files are large |
| Storing derived totals in `Duel` entity | Keep aggregates on `Player`; derive from the Player entity |
| Calling subgraph API from worker hot path | High query latency; use for background analytics only |
| Skipping `graph codegen` after schema change | Stale generated types cause silent runtime errors in WASM |
| Querying without `first` limit | Default 100 entities per field; paginate explicitly |
| Using call handlers on Ronin | Call handlers are not supported on all EVM chains; use event handlers only |
| Hardcoding Studio endpoint in production | Switch to decentralized network endpoint after publishing |
| Publishing without GRT signal | Subgraph may never be indexed on the decentralized network |

## 13. Reference Map

| Topic | Path |
|-------|------|
| Full subgraph.yaml, schema.graphql, vault.ts | `references/subgraph-examples.md` |
| Live event listening (WebSocket, real-time) | `.claude/skills/evm-event-listener` |
| Vault contract events and ABI | `.claude/skills/solidity-ronin` (or `contracts/artifacts`) |
| Monorepo placement for `packages/subgraph` | `.claude/skills/turborepo-monorepo` |
| The Graph official docs | https://thegraph.com/docs/en/subgraphs/quick-start/ |
| Ronin network page on The Graph | https://thegraph.com/docs/en/supported-networks/ronin/ |
| Alchemy Subgraphs (ex-Satsuma) | https://www.alchemy.com/subgraphs |
| Goldsky | https://goldsky.com |
