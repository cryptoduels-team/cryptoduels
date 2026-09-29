# Subgraph Examples — CryptoDuels Vault

Full reference code for the CryptoDuels subgraph. Adapt addresses and event signatures
once the Vault contract is finalized.

---

## 1. subgraph.yaml — Complete Manifest

```yaml
specVersion: 1.3.0
description: CryptoDuels Vault — duel history and player stats on Ronin
repository: https://github.com/your-org/cryptoduels
schema:
  file: ./schema.graphql
indexerHints:
  prune: auto
dataSources:
  - kind: ethereum
    name: Vault
    network: ronin
    source:
      address: "0xYOUR_VAULT_ADDRESS"         # replace after deploy
      abi: Vault
      startBlock: 40000000                     # replace with actual deployment block
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.10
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
        - event: DuelResolved(bytes32,address,address,address,uint256,uint256,string)
          handler: handleDuelResolved
        - event: Deposited(address,uint256)
          handler: handleDeposited
        - event: Withdrawn(address,uint256)
          handler: handleWithdrawn
        - event: DuelCreated(bytes32,address,uint256,string)
          handler: handleDuelCreated
      file: ./src/vault.ts
```

**Event signature notes:**
- Adapt the exact parameter types to match your Solidity event definitions.
- `DuelResolved(bytes32 duelId, address player1, address player2, address winner, uint256 entryAmount, uint256 fee, string game)`
- `DuelCreated(bytes32 duelId, address player1, uint256 entryAmount, string game)`
- `Deposited(address player, uint256 amount)`
- `Withdrawn(address player, uint256 amount)`

---

## 2. schema.graphql — Full Schema

```graphql
type Duel @entity {
  " bytes32 duelId from contract "
  id: Bytes!
  player1: Player!
  player2: Player
  winner: Player
  entryAmount: BigInt!
  prizePool: BigInt!
  fee: BigInt!
  game: String!
  status: String!                # "ACTIVE" | "RESOLVED" | "CANCELLED"
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}

type Player @entity {
  " lowercase wallet address "
  id: Bytes!
  totalDuels: Int!
  wins: Int!
  losses: Int!
  " sum of entryAmount across all duels "
  totalEntered: BigInt!
  " sum of prizePool for won duels "
  totalWon: BigInt!
  totalFeesPaid: BigInt!
  lastDuelAt: BigInt!
  deposits: [Deposit!]! @derivedFrom(field: "player")
  withdrawals: [Withdrawal!]! @derivedFrom(field: "player")
  duelsAsPlayer1: [Duel!]! @derivedFrom(field: "player1")
  duelsAsPlayer2: [Duel!]! @derivedFrom(field: "player2")
  wonDuels: [Duel!]! @derivedFrom(field: "winner")
}

type Deposit @entity {
  " txHash + '-' + logIndex "
  id: Bytes!
  player: Player!
  amount: BigInt!
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}

type Withdrawal @entity {
  " txHash + '-' + logIndex "
  id: Bytes!
  player: Player!
  amount: BigInt!
  timestamp: BigInt!
  blockNumber: BigInt!
  txHash: Bytes!
}

type PlatformStats @entity {
  " singleton: id = 'global' "
  id: ID!
  totalDuels: Int!
  totalResolved: Int!
  totalVolume: BigInt!           # sum of all prizePool
  totalFees: BigInt!
  totalPlayers: Int!
}
```

---

## 3. src/vault.ts — AssemblyScript Handlers

```typescript
import {
  DuelResolved as DuelResolvedEvent,
  DuelCreated as DuelCreatedEvent,
  Deposited as DepositedEvent,
  Withdrawn as WithdrawnEvent,
} from "../generated/Vault/Vault"
import {
  Duel,
  Player,
  Deposit,
  Withdrawal,
  PlatformStats,
} from "../generated/schema"
import { Bytes, BigInt, Address } from "@graphprotocol/graph-ts"

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

function loadOrCreatePlayer(address: Address): Player {
  let id = address
  let player = Player.load(id)
  if (player == null) {
    player = new Player(id)
    player.totalDuels = 0
    player.wins = 0
    player.losses = 0
    player.totalEntered = BigInt.fromI32(0)
    player.totalWon = BigInt.fromI32(0)
    player.totalFeesPaid = BigInt.fromI32(0)
    player.lastDuelAt = BigInt.fromI32(0)
  }
  return player as Player
}

function loadOrCreatePlatformStats(): PlatformStats {
  let stats = PlatformStats.load("global")
  if (stats == null) {
    stats = new PlatformStats("global")
    stats.totalDuels = 0
    stats.totalResolved = 0
    stats.totalVolume = BigInt.fromI32(0)
    stats.totalFees = BigInt.fromI32(0)
    stats.totalPlayers = 0
  }
  return stats as PlatformStats
}

// ──────────────────────────────────────────────
// DuelCreated handler
// ──────────────────────────────────────────────

export function handleDuelCreated(event: DuelCreatedEvent): void {
  let duel = new Duel(event.params.duelId)
  let player1 = loadOrCreatePlayer(event.params.player1)

  duel.player1 = player1.id
  duel.entryAmount = event.params.entryAmount
  duel.prizePool = BigInt.fromI32(0)   // updated on resolve
  duel.fee = BigInt.fromI32(0)
  duel.game = event.params.game
  duel.status = "ACTIVE"
  duel.timestamp = event.block.timestamp
  duel.blockNumber = event.block.number
  duel.txHash = event.transaction.hash

  player1.totalDuels += 1
  player1.lastDuelAt = event.block.timestamp

  let stats = loadOrCreatePlatformStats()
  stats.totalDuels += 1

  player1.save()
  duel.save()
  stats.save()
}

// ──────────────────────────────────────────────
// DuelResolved handler
// ──────────────────────────────────────────────

export function handleDuelResolved(event: DuelResolvedEvent): void {
  let duel = Duel.load(event.params.duelId)
  if (duel == null) {
    // Defensive: create duel if DuelCreated was missed (e.g., startBlock too late)
    duel = new Duel(event.params.duelId)
    duel.timestamp = event.block.timestamp
    duel.blockNumber = event.block.number
    duel.txHash = event.transaction.hash
    duel.game = event.params.game
  }

  let player1 = loadOrCreatePlayer(event.params.player1)
  let player2 = loadOrCreatePlayer(event.params.player2)
  let winner = loadOrCreatePlayer(event.params.winner)

  let prizePool = event.params.entryAmount.times(BigInt.fromI32(2))
  let fee = event.params.fee

  duel.player2 = player2.id
  duel.winner = winner.id
  duel.entryAmount = event.params.entryAmount
  duel.prizePool = prizePool
  duel.fee = fee
  duel.status = "RESOLVED"

  // Update player1 stats
  player1.totalDuels += 1
  player1.totalEntered = player1.totalEntered.plus(event.params.entryAmount)
  player1.totalFeesPaid = player1.totalFeesPaid.plus(fee.div(BigInt.fromI32(2)))
  player1.lastDuelAt = event.block.timestamp

  // Update player2 stats
  player2.totalDuels += 1
  player2.totalEntered = player2.totalEntered.plus(event.params.entryAmount)
  player2.totalFeesPaid = player2.totalFeesPaid.plus(fee.div(BigInt.fromI32(2)))
  player2.lastDuelAt = event.block.timestamp

  // Win/loss
  if (winner.id == player1.id) {
    player1.wins += 1
    player1.totalWon = player1.totalWon.plus(prizePool)
    player2.losses += 1
  } else {
    player2.wins += 1
    player2.totalWon = player2.totalWon.plus(prizePool)
    player1.losses += 1
  }

  // Platform stats
  let stats = loadOrCreatePlatformStats()
  stats.totalResolved += 1
  stats.totalVolume = stats.totalVolume.plus(prizePool)
  stats.totalFees = stats.totalFees.plus(fee)

  // Save in dependency order: players before duel
  player1.save()
  player2.save()
  duel.save()
  stats.save()
}

// ──────────────────────────────────────────────
// Deposited handler
// ──────────────────────────────────────────────

export function handleDeposited(event: DepositedEvent): void {
  let id = event.transaction.hash.concatI32(event.logIndex.toI32())

  let deposit = new Deposit(id)
  let player = loadOrCreatePlayer(event.params.player)

  deposit.player = player.id
  deposit.amount = event.params.amount
  deposit.timestamp = event.block.timestamp
  deposit.blockNumber = event.block.number
  deposit.txHash = event.transaction.hash

  let stats = loadOrCreatePlatformStats()
  // Track new players on first deposit
  if (player.totalDuels == 0 && player.totalEntered.equals(BigInt.fromI32(0))) {
    stats.totalPlayers += 1
  }

  player.save()
  deposit.save()
  stats.save()
}

// ──────────────────────────────────────────────
// Withdrawn handler
// ──────────────────────────────────────────────

export function handleWithdrawn(event: WithdrawnEvent): void {
  let id = event.transaction.hash.concatI32(event.logIndex.toI32())

  let withdrawal = new Withdrawal(id)
  let player = loadOrCreatePlayer(event.params.player)

  withdrawal.player = player.id
  withdrawal.amount = event.params.amount
  withdrawal.timestamp = event.block.timestamp
  withdrawal.blockNumber = event.block.number
  withdrawal.txHash = event.transaction.hash

  player.save()
  withdrawal.save()
}
```

---

## 4. Example GraphQL Queries

### Leaderboard — Top 10 by wins

```graphql
query Leaderboard {
  players(
    first: 10
    orderBy: wins
    orderDirection: desc
    where: { totalDuels_gt: 0 }
  ) {
    id
    wins
    losses
    totalDuels
    totalEntered
    totalWon
  }
}
```

### Player Profile

```graphql
query PlayerProfile($address: Bytes!) {
  player(id: $address) {
    id
    totalDuels
    wins
    losses
    totalEntered
    totalWon
    totalFeesPaid
    lastDuelAt
  }
}
```

### Player Duel History (paginated)

```graphql
query PlayerHistory($address: Bytes!, $skip: Int!) {
  player(id: $address) {
    duelsAsPlayer1(
      first: 20
      skip: $skip
      orderBy: timestamp
      orderDirection: desc
    ) {
      id
      player2 { id }
      winner { id }
      entryAmount
      prizePool
      game
      timestamp
      txHash
    }
    duelsAsPlayer2(
      first: 20
      skip: $skip
      orderBy: timestamp
      orderDirection: desc
    ) {
      id
      player1 { id }
      winner { id }
      entryAmount
      prizePool
      game
      timestamp
      txHash
    }
  }
}
```

### Platform Stats

```graphql
query PlatformStats {
  platformStats(id: "global") {
    totalDuels
    totalResolved
    totalVolume
    totalFees
    totalPlayers
  }
}
```

### Recent Duels

```graphql
query RecentDuels {
  duels(
    first: 20
    orderBy: timestamp
    orderDirection: desc
    where: { status: "RESOLVED" }
  ) {
    id
    player1 { id }
    player2 { id }
    winner { id }
    entryAmount
    game
    timestamp
    txHash
  }
}
```

---

## 5. Frontend Integration (apps/web)

```typescript
// apps/web/src/leaderboard/api/subgraph.ts
const SUBGRAPH_URL = process.env.NEXT_PUBLIC_SUBGRAPH_URL!

export async function fetchLeaderboard() {
  const query = `
    query Leaderboard {
      players(first: 10, orderBy: wins, orderDirection: desc, where: { totalDuels_gt: 0 }) {
        id
        wins
        losses
        totalDuels
        totalWon
      }
    }
  `
  const res = await fetch(SUBGRAPH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  })
  const { data } = await res.json()
  return data.players
}
```

Add `NEXT_PUBLIC_SUBGRAPH_URL` to Vercel environment variables (Studio endpoint during dev, decentralized network after publishing).

---

## 6. Monorepo Integration

Add to `pnpm-workspace.yaml`:
```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "contracts"
  - "subgraph"          # add this line
```

Add to `turbo.json` tasks:
```json
"subgraph:codegen": {
  "dependsOn": [],
  "outputs": ["subgraph/generated/**"],
  "inputs": ["subgraph/schema.graphql", "subgraph/abis/**"]
},
"subgraph:build": {
  "dependsOn": ["subgraph:codegen"],
  "outputs": ["subgraph/build/**"],
  "inputs": ["subgraph/src/**", "subgraph/subgraph.yaml"]
}
```
