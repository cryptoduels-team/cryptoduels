---
name: subgraph-indexing
description: >-
  The Graph subgraph development for CryptoDuels on Ronin. graph-cli setup,
  subgraph schema design (DuelResolved, Deposited, Withdrawn entities),
  AssemblyScript event handlers, codegen, deploy to The Graph Studio,
  GraphQL queries for leaderboards and duel history. Hosted alternatives:
  SubQuery (Ronin-native), Envio HyperIndex, Goldsky, Ormi, Subsquid.
  Ronin-specific deployment (Arbitrum publishing), post-L2-hardfork (12 May 2026,
  block 55,577,490, completado) network identifier confirmed `ronin` unchanged.
  Triggers on subgraph, The Graph, GraphQL, indexer, leaderboard,
  duel history, graph-cli, schema.graphql, subgraph.yaml, Goldsky, Ormi, SubQuery, Envio.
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

> **Verificado: 2026-05-29** — graph-cli `0.98.1` (latest stable, npm; sin release 0.99/1.0 a esta fecha), graph-ts `0.38.2`, specVersion `1.3.0`, apiVersion `0.0.9`, AssemblyScript `0.27.x` (asc). Ronin oficialmente soportado por The Graph (network identifier: `ronin`, chain ID `eip155:2020`, sin cambio post-L2). Hosted Service deprecado desde junio 2024 — solo Studio + decentralized network. Hardfork L2 completado el 12-may-2026 en bloque 55,577,490. **Horizon Subgraph Service Mainnet** lanzado Q1 2026 (protocolo modular multi-servicio; REO + DIPs activos). Ronin en decentralized network: servido por **Upgrade Indexer altruista** — GRT indexing rewards NO automáticos: el CIP evolucionado (2025) exige volumen real de queries + subgraphs activos para ser elegible. Goldsky con página dedicada Ronin confirmada (`goldsky.com/chains/ronin`). Envio HyperIndex V3 alpha activo — Ronin via RPC genérico (sin HyperSync nativo para Ronin aún).

# Subgraph Indexing — CryptoDuels on Ronin

## 0. CryptoDuels Use Cases (target indexing scope)

El subgraph para CryptoDuels indexa 3 eventos del Vault para 3 features producto:

| Feature | Eventos requeridos | Por qué subgraph y no `viem getLogs` |
|---------|-------------------|--------------------------------------|
| **Leaderboard** (top wins, top volumen) | `DuelResolved` | Aggregations on-the-fly via GraphQL `orderBy: wins desc`. Con `getLogs` tenés que construir el agregado en el worker — overkill para una página de stats |
| **Duel history** (perfil de jugador) | `DuelResolved`, `DuelCreated` | Paginación rica `where: { player: $addr }` + filtros por juego/timestamp. `getLogs` requiere indexar manualmente por dirección |
| **Accounting reports** (suma deposits/withdrawals/fees por período) | `Deposited`, `Withdrawn`, `DuelResolved` (fee) | Queries arbitrarias con `_gte`/`_lte` sobre timestamp. Útil para reporting fiscal y reconciliación de tesorería |

**Nunca** usar el subgraph para flujo live (matchmaking, push de resultados al cliente). Para eso → `evm-event-listener` con WS via viem.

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
# Use pnpm (CryptoDuels project policy — never npm/yarn)
pnpm add -g @graphprotocol/graph-cli@0.98.1
# graph-ts (AssemblyScript runtime) — pin exact version
# add to subgraph/package.json devDependencies:
# "@graphprotocol/graph-ts": "0.38.2"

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

Publishing crea un registro on-chain en Arbitrum One (requiere gas en ARB, **no GRT**). Para que los indexers sirvan el subgraph en la decentralized network, añade **curation signal** (~3.000 GRT recomendado). Sin signal, el subgraph puede no atraer indexers fuera del Upgrade Indexer.

> **Nota Ronin + Horizon 2026**: Ronin está en la decentralized network servido actualmente por el **Upgrade Indexer altruista** de Edge & Node. Con el **Horizon Subgraph Service Mainnet** (lanzado Q1 2026) y el CIP evolucionado, los GRT indexing rewards ya **no son automáticos** por integración técnica: Ronin necesita demostrar volumen real de queries y subgraphs activos para ser elegible al REO (Rewards Eligibility Oracle). Para CryptoDuels en fase temprana (pre-traction), el Upgrade Indexer es suficiente. Verifica el estado en: [thegraph.com/docs/en/supported-networks/ronin/](https://thegraph.com/docs/en/supported-networks/ronin/)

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

| Platform | Modelo | Ronin support | GRT required | Notas 2026 |
|----------|--------|---------------|--------------|------------|
| The Graph Studio | Decentralized network (Horizon) | Sí (`ronin`, chain ID 2020, post-L2 verificado) | Curation signal ~3.000 GRT recomendado (publicar no requiere GRT, solo gas ARB); Upgrade Indexer altruista activo; GRT rewards requieren CIP aprobado (volumen real, REO) | Oficial; free tier en Studio (límites: ver dashboard); Horizon Subgraph Service Mainnet activo Q1 2026 |
| SubQuery | Hosted + SQD Network (gratis) | Sí — catálogo nativo Ronin | No | Open-source; free hosting vía SQD Network; usado en proyectos Ronin existentes |
| Envio HyperIndex | Hosted managed (V3 alpha) | Sí via RPC genérico (sin HyperSync nativo para Ronin aún) | No | 143× más rápido que The Graph (benchmark 2025); TypeScript handlers; V3 alpha — 3× backfill más rápido |
| Goldsky | Hosted + streaming | Sí — página dedicada Ronin confirmada | No | Mirror pipelines — streaming a DB propia; webhooks; pricing: $0.05/hr + $4/100k entities; free tier |
| Ormi (0xGraph) | Hosted managed | Sí — 70+ EVM | No | Sub-30ms latency; compatible con spec subgraph existente; $4/100k entities |
| Alchemy Subgraphs (ex-Satsuma) | Hosted (centralizado) | Comprobar dashboard | No | Absorbido por Alchemy 2024; mismo formato subgraph |
| Subsquid (SQD) | Decentralized datalake | Sí — 200+ EVM vía RPC; Ronin L2 (OP Stack) apto | No | TypeScript handlers; hasta 150k bloques/s históricos; ideal para analytics masivos |
| Self-hosted Graph Node | Docker, infraestructura propia | Cualquier EVM | No | Control total; overhead ops |

**Para CryptoDuels post-MVP:** Goldsky o Ormi son las mejores opciones de migración desde Studio — mismo formato de subgraph, sin GRT, menor latencia. SubQuery si se quiere gratuito con Ronin-native support. Envio si la velocidad de backfill es prioritaria.

**Para producción con censorship-resistance:** The Graph decentralized network — el único con garantía de no single-point-of-failure.

> **Nota 2026**: Hosted Service desactivado desde junio 2024. Si encontráis guías que mencionan `thegraph.com/hosted-service`, están obsoletas. Studio es el flujo de desarrollo; decentralized network es producción. Satsuma fue absorbido por Alchemy en 2024 — el branding actual es **Alchemy Subgraphs**. **Horizon** (diciembre 2025) convirtió The Graph en una plataforma multi-servicio modular: además de Subgraphs, soporta Substreams, Token API, Tycho, Amp y Blockchain JSON-RPC. Para CryptoDuels, Subgraphs siguen siendo el producto correcto — las otras capas son para DeFi/analytics/institucional. El **Horizon Subgraph Service Mainnet** lanzó en Q1 2026 con REO (Rewards Eligibility Oracle) para alinear incentivos con uso real.

## 10b. Ronin L2 Hardfork — 12 May 2026 (COMPLETADO)

Ronin **completó** la migración a Ethereum L2 (OP Stack + Conduit + Boundless + EigenDA) el **12 de mayo de 2026** en el bloque **#55,577,490**, con ~10h de downtime. Saigon ya había migrado el **5 de febrero de 2026** en bloque #45,528,550 — chain ID testnet pasó a `202601`. Mainnet conserva chain ID `2020`.

**Estado post-hardfork confirmado (15-may-2026):**

| Aspecto | Pre-hardfork | Post-hardfork (actual) |
|---------|--------------|------------------------|
| Chain ID mainnet | 2020 | 2020 (sin cambio) |
| Chain ID Saigon | 2021 | 202601 |
| Block time | ~3s | ~2s (~1.5× más bloques/s; 100–200ms era el target de marketing) |
| Backend RPC | Ronin geth | reth + op-node |
| Network identifier en The Graph | `ronin` | `ronin` — **sin cambio; verificado** |

**The Graph soporta Ronin post-L2:** el network identifier permanece `ronin` (chain ID `eip155:2020`). No apareció `ronin-l2` como identificador separado. Los subgraphs con `network: ronin` siguen siendo válidos.

**Para CryptoDuels (Vault no desplegado aún en mainnet):** la hardfork no tiene impacto práctico. Usar el bloque de deploy del Vault como `startBlock` — post-hardfork por definición, sin historia pre-L2 que indexar.

**Si el Vault se hubiera desplegado pre-hardfork (caso teórico):** redeploy del subgraph con `grafting` desde el último bloque pre-hardfork. El backend cambia sin overlap — Graph Node necesita apuntar al nuevo RPC L2.

**Impacto permanente a tener en cuenta:**
- Block time 10–30x más rápido → ~432k–864k bloques/día (antes 28.800). No rompe el subgraph, pero un `startBlock` defensivo tiene coste de backfill mucho mayor si se pone demasiado atrás.
- `block.timestamp` (UNIX) sigue siendo confiable para aggregations temporales.

## 11. Gotchas

| Gotcha | Detail |
|--------|--------|
| `startBlock: 0` performance | Indexing from block 0 on Ronin takes days. Always set to the Vault deployment block. |
| Network name in subgraph.yaml | Must be exactly `ronin` (not `ronin-mainnet`, not `eip155:2020`). |
| Arbitrum required to publish | Publishing to the decentralized network creates on-chain records on Arbitrum One, not Ronin. |
| GRT curation signal + REO | Publishing to the decentralized network requires Arbitrum One gas (not GRT). The ~3,000 GRT is curation signal to attract indexers — not a publish fee. Without signal, only the Upgrade Indexer serves the subgraph. Studio endpoint works without any GRT. Con el CIP evolucionado (Horizon 2026), los GRT indexing rewards para Ronin no son automáticos: requieren demostrar volumen real de queries y pasar el REO (Rewards Eligibility Oracle). Para CryptoDuels en fase temprana, el Upgrade Indexer es suficiente — no se necesita GRT hasta tener traction real. |
| Reindexing delay | Schema changes require full reindex. Plan schema carefully before mainnet launch. |
| Not real-time | Subgraph lags 1–30 min on initial index. Use the event listener for live duel state. |
| ABI must match exactly | Event signatures in subgraph.yaml must match the Solidity event signature character-for-character. |
| AssemblyScript strictness | No `null` coalescion, no `?.` operator. All null checks must be explicit `if (entity == null)`. |
| `save()` order | Save referenced entities (Player) before the entity that references them (Duel). |
| Hosted Service deprecated | The Graph Hosted Service is fully deprecated since June 2024. In 2026 only Studio + decentralized network. |
| Ronin L2 hardfork (12 may 2026, completado) | Migración completada. Network identifier The Graph sigue siendo `ronin`. Para Vault desplegado post-hardfork no hay acción requerida. Para subgraphs pre-hardfork: redeploy con `grafting`. |
| Block time post-L2 (~2s desplegado; 100–200ms era target marketing) | ~1.5× más bloques/día (~43200/día @ 2s vs ~28800/día @ 3s). Recalibrar `startBlock` defensivo y considerar costo de query por rango de bloques. |
| Saigon chain ID changed | Saigon migró el 5 feb 2026, chain ID pasó de 2021 a 202601. Mainnet conserva 2020. |
| AssemblyScript compiler | Subgraph apiVersion 0.0.9 requiere `asc` (assemblyscript) >= 0.27.x. Validar con `asc --version` antes de `graph build`. |
| `graph init` auto-migrates | Ejecutar `graph init` puede generar specVersion/apiVersion superiores al máximo soportado por el indexer. Pinear manualmente a 1.3.0 / 0.0.9 si hay rechazo de deploy. |
| Composed subgraphs requirement | Si usás composición (subgraph que lee de otro subgraph): (1) entidades source DEBEN tener `@entity(immutable: true)`, (2) máximo 5 source subgraphs, (3) todas las datasources deben ser de la misma chain, (4) requiere specVersion ≥ 1.3.0 en el subgraph dependiente. |
| Subgraph Studio free tier | Free tier disponible; límites exactos de queries/mes pueden variar — comprobar Studio dashboard para cuota actualizada. Más allá → pago en GRT o tarjeta. |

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
| Publishing without GRT curation signal | Subgraph may only be served by the altruistic Upgrade Indexer; no redundancy. Add ~3,000 GRT curation signal to attract dedicated indexers. En Horizon 2026, los GRT rewards además requieren superar el REO — el signal solo ya no garantiza rewards. Para fase MVP/pre-traction el Upgrade Indexer es aceptable. |

## 13. Reference Map

| Topic | Path |
|-------|------|
| Full subgraph.yaml, schema.graphql, vault.ts | `references/subgraph-examples.md` |
| Live event listening (WebSocket, real-time) | `.claude/skills/evm-event-listener` |
| Vault contract events and ABI | `.claude/skills/solidity-ronin` (or `contracts/artifacts`) |
| Monorepo placement for `packages/subgraph` | `.claude/skills/turborepo-monorepo` |
| The Graph official docs | https://thegraph.com/docs/en/subgraphs/quick-start/ |
| Ronin network page on The Graph (Upgrade Indexer status) | https://thegraph.com/docs/en/supported-networks/ronin/ |
| Publishing to decentralized network | https://thegraph.com/docs/en/subgraphs/developing/publishing/publishing-a-subgraph/ |
| graph-tooling CHANGELOG | https://github.com/graphprotocol/graph-tooling/blob/main/packages/cli/CHANGELOG.md |
| Ronin L2 hardfork blog | https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum |
| Alchemy Subgraphs (ex-Satsuma) | https://www.alchemy.com/subgraphs |
| Goldsky | https://goldsky.com |
| Ormi (0xGraph) | https://ormi.network |
| SubQuery (Ronin indexer) | https://thechaindata.com/indexer/2020 |
| Envio HyperIndex | https://docs.envio.dev/docs/HyperIndex/overview |
| Envio supported chains | https://envio.dev/chains |
| Subsquid SDK docs | https://docs.subsquid.io |
