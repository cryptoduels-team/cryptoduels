---
name: subgraph-indexing
description: >-
  Indexación de eventos on-chain para CryptoDuels: The Graph subgraphs,
  Goldsky (Turbo único pipeline activo; Compose NO soportado en Ronin),
  Goldsky CLI (`curl https://goldsky.com | sh`, `goldsky login`), Goldsky
  REST API, Envio HyperIndex (Ronin via RPC; GitHub 3.19.0 / npm 3.17.1,
  covering indexes Postgres, onTransaction, Decimal256 ClickHouse), SubQuery
  (mainnet+testnet; Network winding down — self-hosted SDK; incident
  supply-chain @subql/common@5.8.3 2026-10-05 payload postinstall malicioso:
  auditar lockfile y nunca instalar; node-core 19.4.0 / cli 6.6.3),
  self-hosted Graph Node. Schema subgraphs, deploy, GraphQL queries,
  Instant Subgraphs (--from-abi).
trigger: "cuando se implementa indexación de eventos o leaderboards"
scope: root
lastVerified: 2026-12-01
auto_invoke:
  - "Setting up a subgraph for Ronin contracts"
  - "Building leaderboards or duel history features"
  - "Writing GraphQL queries for indexed data"
  - "Deploying subgraph to Goldsky or The Graph Studio"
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
    - "goldsky"
    - "subql"
  priority: 60
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/subgraph-examples.md` — load only when writing AssemblyScript handlers, schema, or GraphQL queries
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Verificado: 2026-12-01** — graph-cli `0.98.1` / graph-ts `0.38.2` (latest stable, npm, 2026-10-16); graph-tooling monorepo; `graph-cli` 0.98.0 añadió `gnd` (dev local graph-node). The Graph **no soporta Ronin** ([docs](https://thegraph.com/docs/en/)). Goldsky: Mirror **retirado** 2026-08-19; **Turbo es el único pipeline activo** ([goldsky.com/blog/turbo-vs-mirror](https://goldsky.com/blog/turbo-vs-mirror), [docs](https://docs.goldsky.com/turbo-pipelines/migrate-from-mirror)). Goldsky Ronin: **Subgraphs** mainnet sí, testnet no; **Turbo** mainnet sí; **Edge RPC** / **Compose** NO soportados ([coverage](https://docs.goldsky.com/chains/supported-networks)). Envio HyperIndex: Ronin via RPC (HyperSync NO; chain 2020 ausente de [supported networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md)). SubQuery: node-core `19.4.0` / cli `6.6.3` (2026-10-29 / 2026-11-07); security fix SQL injection en 19.3.1, Ronin mainnet+testnet ([npm](https://registry.npmjs.org/@subql/cli/latest), [npm](https://registry.npmjs.org/@subql/node-core/latest)); **incidente supply-chain `@subql/common@5.8.3` (2026-10-05)**: payload malicioso en postinstall (recolección de credenciales + shell remoto) publicado vía trusted publisher del propio repo — nunca instalar esa versión; auditar lockfile ([issue primario](https://github.com/subquery/subql/issues/3047)); **SubQuery Network winding down** (anuncio 2026-05-19, foco en AskSubQuery) — SDK/indexers self-hosted siguen ([blog](https://subquery.network/blog/the-next-chapter-for-subquery)). Envio **GitHub 3.19.0** (2026-11-26, `next` en npm) / **npm latest 3.17.1** (2026-11-18): v3.19.0 añade `indexer.onTransaction`, Decimal256 en ClickHouse para 39–76 dígitos y auto-pausa de fuentes que dejan de seguir su chain; covering indexes Postgres vía `@index(include:)`, fix RAM multi-worker, backfill ~22% más rápido; **sin breaking documentado en 3.17/3.18/3.19** ([releases](https://github.com/enviodev/hyperindex/releases), [npm dist-tags](https://registry.npmjs.org/envio)). Envio v3.16.0 (2026-11-06): RPC ~30% menos requests, 2x latencia, `block_throttle`, BYTEA para Bytes; v3.15.0 BREAKING: `strict_hex_type` default false, removed bundled deps (postgres.js, viem, pino); v3.14.0 BREAKING: type-check automatico handlers, Node ≥22.15. graph-node v0.45.0 (2026-08-03) ya documentado. Hosted Service deprecado junio 2024. Hardfork L2 12-may-2026, bloque 55,577,490.

# Subgraph Indexing — CryptoDuels on Ronin

## 0. CryptoDuels Use Cases (target indexing scope)

El subgraph para CryptoDuels indexa 3 eventos del Vault para 3 features producto:

| Feature | Eventos requeridos | Por qué subgraph y no `viem getLogs` |
|---------|-------------------|--------------------------------------|
| **Leaderboard** (top wins, top volumen) | `DuelResolved` | Aggregations on-the-fly via GraphQL `orderBy: wins desc`. Con `getLogs` tenés que construir el agregado en el worker — overkill para una página de stats |
| **Duel history** (perfil de jugador) | `DuelResolved`, `DuelCreated` | Paginación rica `where: { player: $addr }` + filtros por juego/timestamp. `getLogs` requiere indexar manualmente por dirección |
| **Accounting reports** (suma deposits/withdrawals/fees por período) | `Deposited`, `Withdrawn`, `DuelResolved` (fee) | Queries arbitrarias con `_gte`/`_lte` sobre timestamp. Útil para reporting fiscal y reconciliación de tesorería |

**Nunca** usar el subgraph para flujo live (matchmaking, push de resultados al cliente). Para eso → `on-chain-event-listener` con WS via viem.

## 1. Why Subgraph (Not the Event Listener)

Two tools, two jobs:

| Tool | Use case |
|------|----------|
| `on-chain-event-listener` (on-chain-event-listener) | Live duel state — real-time matchmaking, WS push to clients |
| Subgraph (The Graph) | Historical queries — leaderboards, player lifetime stats, duel history |

The event listener handles the live path. The subgraph handles the analytical path. Never use a subgraph for latency-sensitive operations — indexing lags 1–30 minutes behind chain tip on a fresh index.

Ronin no figura como red soportada en The Graph (verificado 2026-08-04: `thegraph.com/docs/en/supported-networks/` → Ronin no aparece en lista de 52+ redes). Para indexar Ronin: usar Goldsky subgraphs (mainnet confirmado), Envio HyperIndex (RPC confirmado), SubQuery (mainnet+testnet confirmado), self-hosted Graph Node, o verificar directamente si un indexer de la decentralized network aún acepta `ronin`.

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

## 9b. Graph Node — v0.42 a v0.45 (2026)

Graph Node v0.42–0.45 introduce mejoras relevantes para indexación Ronin:

| Versión | Cambio | Impacto CryptoDuels |
|---------|--------|---------------------|
| **v0.45.0** (2026-08-03) | BREAKING: `GRAPH_GETH_ETH_CALL_ERRORS` → `GRAPH_RPC_ETH_CALL_ERRORS` (provider-neutral) | Si se self-hosta Graph Node, renombrar la env var |
| **v0.45.0** | Nueva host function `ethereum.decodeParams` (apiVersion 0.0.10) — decodifica calldata y eventos con types dynamic/tuple | Útil para eventos con arrays dinámicos o tuples que antes no se podían decodificar en AssemblyScript |
| **v0.45.0** | Postponed attribute index creation ahora funcional | Crear índices en entidades existentes sin reindexar todo |
| **v0.44.0** | Query subgraph logs via `_logs` field GraphQL; LogStore abstraction (File/Loki/Elasticsearch) | Consultar logs raw del subgraph directamente vía GraphQL |
| **v0.44.0** | BREAKING: Elasticsearch CLI flags (`--elasticsearch-url`, `--elasticsearch-index`, etc.) REMOVIDOS | Usar sección `[log_store]` en `graph-node.toml` en su lugar |
| **v0.43.0** | `skipDuplicates` para entidades immutable; RPC provider failover; per-chain RPC settings via TOML | Failover automático entre RPCs Ronin; configuración por-chain en TOML |
| **v0.42.0** | `gnd` (Graph Node Dev) CLI experimental; SQL query interface (experimental); Amp-powered subgraphs (experimental) | `gnd` simplifica desarrollo local; SQL queries útiles para debugging de entidades |

**Referencias:** [Graph Node v0.45.0 release](https://github.com/graphprotocol/graph-node/releases/tag/v0.45.0), [Graph Node v0.44.0 release](https://github.com/graphprotocol/graph-node/releases/tag/v0.44.0), [Graph Node v0.42.0 release](https://github.com/graphprotocol/graph-node/releases/tag/v0.42.0), [PR #6487](https://github.com/graphprotocol/graph-node/pull/6487), [PR #6649](https://github.com/graphprotocol/graph-node/pull/6649), [PR #6608](https://github.com/graphprotocol/graph-node/pull/6608), [PR #6548](https://github.com/graphprotocol/graph-node/pull/6548), [PR #6458](https://github.com/graphprotocol/graph-node/pull/6458).

## 10. Hosted Alternatives

| Plataforma | Modelo | Ronin support | GRT required | Notas 2026-09-22 |
|------------|--------|---------------|--------------|------------------|
| The Graph Studio | Decentralized network | **No** — Ronin no listado (`thegraph.com/docs/en/supported-networks/` → ~100+ redes soportadas, Ronin ausente). La lista creció de 52+ a ~100+ desde agosto 2026. | Sí (3.000+ GRT para publicar) | Latest specVersion `1.3.0` soporta [Subgraph Composition](https://github.com/graphprotocol/docs/blob/main/website/src/pages/en/subgraphs/developing/creating/advanced.mdx). |
| Goldsky Subgraphs | Hosted + subgraphs (gratis) | **Sí** — mainnet confirmado (solo mainnet, NO testnet) | No | Compatible con `subgraph.yaml` existente; webhooks; REST API (desde 2026-09-04) cubre deploy/pause/tags/logs/webhooks — automatizable desde CI ([changelog](https://docs.goldsky.com/changelog)); CLI latest via `curl https://goldsky.com | sh` (nunca version pinning). [docs.goldsky.com/llms.txt](https://docs.goldsky.com/llms.txt) para índice completo de docs. |
| Goldsky Edge RPC | RPC de alta performance | **No** — `mainnetSupported=false` para Ronin en [Goldsky Ronin page](https://docs.goldsky.com/chains/ronin) | N/A | Solo Turbo soporta Ronin (Mirror retirado 2026-08-19) |
| Goldsky Turbo | Streaming pipelines sub-segundo | **Sí** — mainnet confirmado (solo mainnet) | No | Único pipeline activo de Goldsky; Mirror retirado ([blog](https://goldsky.com/blog/turbo-vs-mirror), [docs](https://docs.goldsky.com/turbo-pipelines/migrate-from-mirror)). [docs](https://docs.goldsky.com/chains/ronin) |
| Goldsky Compose | Offchain-to-onchain framework | **No** — `mainnetSupported=false` para Ronin en [Goldsky Ronin page](https://docs.goldsky.com/chains/ronin) | N/A | Core product para write back to chain, tasks TypeScript, cron, wallets (v0.13, 2026-11). Ronin no soportado aún. Feeds y Boost (caché RPC) tampoco disponibles en Ronin ([changelog](https://docs.goldsky.com/changelog), [chains/ronin](https://docs.goldsky.com/chains/ronin)). [docs](https://docs.goldsky.com/compose/introduction) |
| SubQuery | Self-hosted (Network winding down 2026-05-19) | **Sí** — mainnet + testnet confirmado | No | Open-source; SDK indexador self-hosted sigue activo; foco del vendor ahora en AskSubQuery ([anuncio](https://subquery.network/blog/the-next-chapter-for-subquery)). [docs](https://academy.subquery.network) |
| Envio HyperIndex | Hosted (Envio Cloud) | **Sí** — via RPC (HyperSync **NO** disponible para Ronin) | No | Ronin (chain ID 2020) ausente de [HyperSync supported networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md) — solo RPC. V3.16+ recomendado para CryptoDuels. Type-check automatico de handlers (v3.14) afecta CI si se adopta. [V3 docs](https://docs.envio.dev/docs/HyperIndex/overview.md) |
| Alchemy Subgraphs (ex-Satsuma) | Hosted (centralizado) | ? (verificar dashboard) | No | Absorbido por Alchemy 2024; mismo formato subgraph |
| Subsquid (SQD) | Decentralized datalake | **Sí** — 200+ EVM via RPC; Ronin L2 (OP Stack) apto | No | TypeScript handlers; hasta 150k bloques/s históricos; ideal para analytics masivos. [docs](https://docs.subsquid.io) |
| Self-hosted Graph Node | Docker, infraestructura propia | Cualquier EVM | No | Control total; overhead ops; puede aceptar `ronin` aunque no esté en supported networks |

**Para CryptoDuels (Vault no desplegado aún en mainnet):** Goldsky Subgraphs es la mejor opción — soporta Ronin mainnet confirmado, compatible con formato subgraph.yaml existente, sin GRT, webhooks integrados, CLI `curl | sh` (última versión siempre). Goldsky Turbo es el otro producto Goldsky compatible con Ronin (Mirror fue retirado 2026-08-19). SubQuery (self-hosted; Network winding down) y Envio (via RPC) son alternativas validadas. The Graph Studio no funciona para Ronin (no soportado oficialmente). Compose y Edge RPC no soportados aún.

**Para producción con censorship-resistance:** The Graph decentralized network — el único con garantía de no single-point-of-failure. Pero requiere self-hosted Graph Node con `ronin` (no soportado oficialmente).

> **Nota 2026**: Hosted Service desactivado desde junio 2024. Si encontráis guías que mencionan `thegraph.com/hosted-service`, están obsoletas. Studio es el flujo de desarrollo; decentralized network es producción. Satsuma fue absorbido por Alchemy en 2024 — el branding actual es **Alchemy Subgraphs**. Goldsky subgraphs es compatible con el formato subgraph.yaml existente — no requiere migración de código.

## 10b. Ronin L2 Hardfork — 12 May 2026 (COMPLETADO)

Ronin **completó** la migración a Ethereum L2 (OP Stack + Conduit + Boundless + EigenDA) el **12 de mayo de 2026** en el bloque **#55,577,490**, con ~10h de downtime. Saigon ya había migrado el **5 de febrero de 2026** en bloque #45,528,550 — chain ID testnet pasó a `202601`. Mainnet conserva chain ID `2020`.

**Estado post-hardfork confirmado (2026-09-22):

| Aspecto | Pre-hardfork | Post-hardfork (actual) |
|---------|--------------|------------------------|
| Chain ID mainnet | 2020 | 2020 (sin cambio) |
| Chain ID Saigon | 2021 | 202601 |
| Block time | ~3s | ~100–200ms (10–30x más eventos/s) |
| Backend RPC | Ronin geth | reth + op-node |
| The Graph network identifier | `ronin` | `ronin` — **no soportado** (ausente de supported networks, verificado 2026-09-22) |
| Goldsky subgraphs | N/A | **Sí — mainnet** (no Edge RPC, no Compose; Turbo sí; Mirror retirado 2026-08-19) |
| Envio HyperIndex | N/A | **Sí — via RPC** (HyperSync pendiente; Ronin listado como "_RPC only_" en [HyperSync networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md)) |
| SubQuery | N/A | **Sí — mainnet + testnet** (Network winding down 2026-05-19; self-hosted SDK sigue) |

**The Graph y Ronin post-L2:** Ronin **no figura** en la lista oficial de redes soportadas por The Graph (verificado 2026-09-22: `thegraph.com/docs/en/supported-networks/` → ~100+ redes soportadas, Ronin ausente; la lista original de 52+ se expandió a ~100+). El network identifier `ronin` puede seguir funcionando en la decentralized network con self-hosted Graph Node, pero no está soportado oficialmente por The Graph Studio. Para indexar Ronin: usar Goldsky subgraphs (mainnet confirmado), Envio HyperIndex (RPC confirmado), SubQuery (mainnet+testnet confirmado), self-hosted Graph Node, o verificar directamente si un indexer de la decentralized network aún acepta `ronin`.

**Para CryptoDuels (Vault no desplegado aún en mainnet):** la hardfork no tiene impacto práctico. Usar el bloque de deploy del Vault como `startBlock` — post-hardfork por definición, sin historia pre-L2 que indexar. Si The Graph no soporta Ronin, usar SubQuery/Goldsky/Envio.

**Si el Vault se hubiera desplegado pre-hardfork (caso teórico):** redeploy del subgraph con `grafting` desde el último bloque pre-hardfork. El backend cambia sin overlap — Graph Node necesita apuntar al nuevo RPC L2.

**Impacto permanente a tener en cuenta:**
- Block time 10–30x más rápido → ~432k–864k bloques/día (antes 28.800). No rompe el subgraph, pero un `startBlock` defensivo tiene coste de backfill mucho mayor si se pone demasiado atrás.
- `block.timestamp` (UNIX) sigue siendo confiable para aggregations temporales.

## 10c. Envio HyperIndex — V3.6 a V3.16 (2026)

Para CryptoDuels (single-chain Ronin), las versiones V3.6+ introducen mejoras significativas:

| Versión | Cambio | Impacto CryptoDuels |
|---------|--------|---------------------|
| **v3.19.0** (2026-11-26, GitHub; `next` en npm — no es `latest` npm) | Nuevo `indexer.onTransaction` (handler por transacción filtrada, con o sin log); ClickHouse usa `Decimal256` en vez de `String` para 39–76 dígitos; auto-pausa de fuentes que dejan de seguir su chain | **Media**: `onTransaction` relevante si Vault tiene tx sin log útiles; auto-pausa protege indexadores en Ronin post-L2. [v3.19.0](https://github.com/enviodev/hyperindex/releases/tag/v3.19.0) |
| **v3.18.1** (2026-11-23) | Fix: uso de RAM en indexers multi-worker | **Baja/Media**: estabilidad en multi-worker durante backfill pesado de Vault events. [tags](https://github.com/enviodev/hyperindex/tags) |
| **v3.18.0** | Covering indexes en Postgres vía `@index(include: [...])` en schema | **Media**: índices covering en entidades Player/Duel → queries de leaderboard más baratas en Postgres. [changelog](https://envio.dev/changelog) |
| **v3.17.1** (2026-11-18) | Fix: log indexes > 2^31; npm latest estable | **Baja**: corrección; pin recomendado npm. [npm](https://registry.npmjs.org/envio) |
| **v3.17.0** | Backfill ~22% más rápido; RPC source -30% requests (continúa la línea v3.16) | **Media**: backfill de Vault en Ronin más barato sobre RPC. Sin breaking documentado en 3.17/3.18. [changelog](https://envio.dev/changelog) |
| **v3.16.0** (2026-11-06) | RPC source ~30% menos requests en backfill, 2x reduccion de latencia, valida respuestas eth_getLogs invalidas; Bytes como columna BYTEA cuando se usa como entity id; nueva config `block_throttle`; fix calculo de ETA al reanudar indexacion; optimizacion de factory contracts | **Media**: RPC optimizado → menos strain sobre Ronin RPC durante backfill de Vault events. `block_throttle` util para controlar throughput. BYTEA para Bytes: si migras ClickHouse, verificar compat. [v3.16.0](https://github.com/enviodev/hyperindex/releases/tag/v3.16.0) |
| **v3.16.0-subgraph** (2026-11-06) | Variante subgraph compatible (sin contenidos detallados por rate limit de GitHub) | Subgraph engine update. [v3.16.0-subgraph](https://github.com/enviodev/hyperindex/releases/tag/v3.16.0-subgraph) |
| **v3.15.0** (2026-10-29) | Indexing hasta 30% mas rapido (menos overhead por handler); Postgres movido a Rust (25% menos CPU); field selection para handlers onBlock/onSlot; entidades ClickHouse-only; eventos EVM anonimos (`anonymous: true`); console.log redirigido al logger Rust (reemplaza Pino); deps removidas: postgres.js, viem, pino; nuevo flag `strict_hex_type` (default false) tipa hex como `0x${string}` | **Alta relevancia**: 30% más rápido + Postgres en Rust → mejor throughput para Ronin post-L2 (10-30x más bloques/s). Anonymous events útil si Vault emite eventos sin nombre. No afecta CryptoDuels directamente pero mejora performance del indexer. [v3.15.0](https://github.com/enviodev/hyperindex/releases/tag/v3.15.0) |
| **v3.14.0** (2026-10-05) | **BREAKING**: TYPE CHECK AUTOMATICO de handlers en `envio start`/`envio dev` — puede romper builds existentes; Node.js min subido 22.0→22.15; TUI nuevo reescrito en Rust (hilo separado, menos deps); soporte pnpm 11 (elimina dep tsx); Somnia (5031) anadida como cadena HyperSync | **Alta relevancia**: el type-check automatico afecta CI si se adopta HyperIndex — revisar handlers existentes. Node.js ≥22.15: sin friccion (repo pin Node 24). `--chain` util para anadir Saigon/mainnet a indexer existente. [v3.14.0](https://envio.dev/changelog) |
| **v3.13.0** (2026-09-23) | RPC source reescrito en Rust (2–17x más rápido); campos `accessList`/`authorizationList` (EIP-2930/7702); multiprocess automático hasta 4 workers; mejor manejo de RPC Ronin bajo alta concurrencia | **Alta relevancia**: mejora dramática de throughput de RPC — crítico para Ronin post-L2 con 10–30x más bloques/s. EIP-7702 support future-proof. [v3.13.0](https://github.com/enviodev/hyperindex/releases/tag/v3.13.0) |
| **v3.12.0** | Flag `--chain` para multi-chain; métrica `progressBlockTime` (lag real vs altura de la fuente) | Detectar RPC stale de Ronin con `progressBlockTime`. Útil para monitoring de indexación Ronin. [v3.12.0](https://github.com/enviodev/hyperindex/releases/tag/v3.12.0) |
| **v3.11.0** | Soporte Solana (SVM) estabilizado; sintaxis de start block `"latest"` para init sin conocer block number | `"latest"` simplifica deploy de HyperIndex sin pre-calcular startBlock. Solana no aplica a CryptoDuels pero confirma estabilidad de la plataforma. [v3.11.0](https://github.com/enviodev/hyperindex/releases/tag/v3.11.0) |
| **v3.10.0** (2026-09-03) | ClickHouse storage backend reescrito en Rust (más rápido/estable); `bytes_type: uint8array` — Bytes como `uint8array`/Postgres `bytea` en vez de hex string | Si se usa ClickHouse como backend: rendimiento mejorado. `bytes_type: uint8array` afecta cómo se almacenan `Bytes` en el schema |
| **v3.9.0** | Per-chain entities con PG partitions cuando `disable_default_cross_chain: true`; nullability con `@derivedFrom` soporta todas las combinaciones | Para CryptoDuels (single-chain): mejor rendimiento de queries con PG partitions. `@derivedFrom` más flexible |
| **v3.8.0** | Atributo `@internal` — oculta entidades del GraphQL API (útil para estado interno del indexer); ClickHouse skipping indexes (bloom filters) | Entidades de estado interno (e.g., intermediate aggregation) no expuestas al API. Bloom filters mejoran queries en ClickHouse |
| **v3.7.0** | Per-handler `fields` — type-safe field selection por handler (reemplaza `field_selection` global, ahora deprecated) | Seleccionar solo los campos necesarios por handler → menos memoria, más rendimiento |
| **v3.6.0** | `disable_default_cross_chain: true` recomendado (default futuro V4); entidades per-chain con PK compuesto (id, chainId); entity ids ya NO necesitan prefijo `${event.chainId}_` | **Recomendado para CryptoDuels**: indexador single-chain Ronin, evita overhead cross-chain. PK compuesto simplifica queries |
| **v3.6.1-subgraph** | Subgraph engine preview — ejecutar `subgraph.yaml` sin cambios en HyperIndex (~200x speed up) | **Alta relevancia**: migrar de Goldsky a HyperIndex sin reescribir handlers. Goldsky → Envio migration path |

**CryptoDuels recomendación:** Para el Vault en Ronin mainnet, usar Envio V3.17.1+ (npm `latest` 2026-11-18; 3.19.0 ya disponible en GitHub como tag `next` — evaluar si se necesita `onTransaction`), con `disable_default_cross_chain: true`. Si ya tenéis un `subgraph.yaml` funcional, la variante `v3.16.0-subgraph` permite ejecutarlo directamente en HyperIndex con ~200x speed up. Los per-handler `fields` (v3.7.0) optimizan el uso de memoria en handlers de alto volumen. **Atención v3.14**: el type-check automatico de handlers en `envio start`/`envio dev` puede romper builds existentes — ejecutar `envio codegen` y revisar handlers antes de actualizar. **v3.16.0**: RPC source optimizado (30% menos requests), 2x latencia, `block_throttle` config.

**Referencias:** [v3.19.0](https://github.com/enviodev/hyperindex/releases/tag/v3.19.0), [v3.16.0](https://github.com/enviodev/hyperindex/releases/tag/v3.16.0), [v3.16.0-subgraph](https://github.com/enviodev/hyperindex/releases/tag/v3.16.0-subgraph), [v3.15.0](https://github.com/enviodev/hyperindex/releases/tag/v3.15.0), [v3.14.0](https://envio.dev/changelog), [v3.13.0](https://github.com/enviodev/hyperindex/releases/tag/v3.13.0), [v3.10.0](https://github.com/enviodev/hyperindex/releases/tag/v3.10.0), [v3.9.0](https://github.com/enviodev/hyperindex/releases/tag/v3.9.0), [v3.8.0](https://github.com/enviodev/hyperindex/releases/tag/v3.8.0), [v3.7.0](https://github.com/enviodev/hyperindex/releases/tag/v3.7.0), [v3.6.0](https://github.com/enviodev/hyperindex/releases/tag/v3.6.0), [v3.6.1-subgraph](https://github.com/enviodev/hyperindex/releases/tag/v3.6.1-subgraph), [Migrate to V3](https://docs.envio.dev/docs/HyperIndex/migrate-to-v3), [V3 whats-new](https://docs.envio.dev/docs/HyperIndex/whats-new-in-v3).

## 11. Gotchas

| Gotcha | Detail |
|--------|--------|
| `startBlock: 0` performance | Indexing from block 0 on Ronin takes days. Always set to the Vault deployment block. |
| Network name in subgraph.yaml | Must be exactly `ronin` (not `ronin-mainnet`, not `eip155:2020`). |
| Ronin no en The Graph supported networks | The Graph no soporta Ronin (verificado 2026-09-22: `thegraph.com/docs/en/supported-networks/` → ~100+ redes soportadas, Ronin ausente; creció de 52+ a ~100+ desde agosto 2026). `network: ronin` puede funcionar en self-hosted Graph Node (no en Studio). Alternativas validadas: Goldsky subgraphs (mainnet), Envio HyperIndex (RPC), SubQuery (mainnet+testnet), self-hosted Graph Node. |
| Arbitrum required to publish | Publishing to the decentralized network creates on-chain records on Arbitrum One, not Ronin. |
| GRT curation signal | Without 3,000+ GRT signal, indexers may ignore your subgraph. Studio endpoint works without it. |
| Reindexing delay | Schema changes require full reindex. Plan schema carefully before mainnet launch. |
| Not real-time | Subgraph lags 1–30 min on initial index. Use the event listener for live duel state. |
| ABI must match exactly | Event signatures in subgraph.yaml must match the Solidity event signature character-for-character. |
| AssemblyScript strictness | No `null` coalescion, no `?.` operator. All null checks must be explicit `if (entity == null)`. |
| `save()` order | Save referenced entities (Player) before the entity that references them (Duel). |
| Hosted Service deprecated | The Graph Hosted Service is fully deprecated since June 2024. In 2026 only Studio + decentralized network. |
| Ronin L2 hardfork (12 may 2026, completado) | Migración completada. The Graph **no soporta Ronin** (verificado 2026-08-04). Alternativas validadas: Goldsky subgraphs (mainnet), Envio HyperIndex (RPC), SubQuery (mainnet+testnet), self-hosted Graph Node. Para subgraphs pre-hardfork: redeploy con `grafting`. Para Vault post-hardfork: Goldsky es la opción recomendada. |
| Block time post-L2 (~100–200ms) | 10–30x más bloques/día. Recalibrar `startBlock` defensivo y considerar costo de query por rango de bloques. |
| Saigon chain ID changed | Saigon migró el 5 feb 2026, chain ID pasó de 2021 a 202601. Mainnet conserva 2020. |
| AssemblyScript compiler | Subgraph apiVersion `0.0.10` (Graph Node ≥v0.45.0). Verificar compatibilidad con `asc --version` antes de `graph build`. |
| `graph init` auto-migrates | Ejecutar `graph init` puede generar specVersion/apiVersion superiores al máximo soportado por el indexer. Pinear manualmente a 1.3.0 / 0.0.10 si hay rechazo de deploy. |
| Composed subgraphs requirement | Si usás composición (subgraph que lee de otro subgraph), las entidades source DEBEN tener `@entity(immutable: true)`. Compilable solo con `specVersion: 1.3.0+` |
| Subgraph Studio free tier | Free tier disponible; límites exactos de queries/mes pueden variar — comprobar Studio dashboard para cuota actualizada. Más allá → pago en GRT o tarjeta. |
| Goldsky compatibilidad con subgraph.yaml | Goldsky usa el mismo formato subgraph.yaml que The Graph — no requiere migración de código. Deploy con `goldsky subgraph deploy <name>/<version> --path .` |
| Goldsky CLI instalación | Goldsky docs recomiendan `curl https://goldsky.com | sh` (macOS/Linux) para siempre obtener la versión más reciente. **No usar version pinning** (`npm install @goldskycom/cli@VERSION`). Windows: `npm install -g @goldskycom/cli`. [docs](https://docs.goldsky.com/installation.md) |
| Goldsky CLI Windows | En Windows: `npm install -g @goldskycom/cli` (no `curl | sh` en cmd/PS directo; usar WSL2 si se quiere el curl). Goldsky docs: `curl https://goldsky.com | sh` siempre para última versión. [docs](https://docs.goldsky.com/installation.md) |
| Envio HyperIndex + Ronin via RPC | Ronin chain ID 2020 ausente de [HyperSync supported networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md) — solo RPC disponible. HyperSync requiere red con endpoint dedicado; Ronin no está en la lista. `pnpx envio init` scaffold automático. [docs](https://docs.envio.dev/docs/HyperIndex/overview.md) |
| Envio HyperSync no disponible Ronin | HyperSync requiere red con endpoint Hypersync. Ronin no está en [supported networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md). |
| Envio V3 — `dev` ya no resetea DB | Desde V3: `envio dev` ya no resetea la DB al iniciar. Usar `envio dev --restart` para reset completo. `envio start` es solo para producción. [Migrate to V3](https://docs.envio.dev/docs/HyperIndex/migrate-to-v3) |
| Envio V3.14 — type-check automatico | Desde v3.14.0: `envio start`/`envio dev` ejecutan type-check automatico de handlers. Puede romper builds que antes pasaban. Ejecutar `envio codegen` y revisar handlers. Node.js ≥22.15 (repo pin 24, sin fricción). [changelog](https://envio.dev/changelog) |
| Envio V3 — handler changes sin codegen auto | Desde V3: cambios en handler files ya NO disparan codegen automático. Ejecutar `envio codegen` manualmente después de cambios en handlers. |
| Envio V3.14 — pnpm 11 / Node.js 22.15 | V3.14 soporta pnpm 11 (elimina dep tsx) y requiere Node.js ≥22.15. Repo pin Node 24 sin fricción. El cambio de TUI a Rust (separate thread) reduce deps de runtime. [changelog](https://envio.dev/changelog) |
| Envio V3.6+ — `disable_default_cross_chain` | Para CryptoDuels (single-chain Ronin): usar `disable_default_cross_chain: true` en config. Será default en V4. Evita overhead cross-chain innecesario. [v3.6.0 release](https://github.com/enviodev/hyperindex/releases/tag/v3.6.0) |
| Goldsky instant subgraphs (--from-abi) | Goldsky soporta instancias instantáneas con `goldsky subgraph deploy <name>/<version> --from-abi <ADDRESS>`. Genera subgraph.yaml + schema automáticamente. Ideal para prototipado rápido. [Goldsky low-code guide](https://docs.goldsky.com/subgraphs/guides/create-a-low-code-subgraph) |
| Goldsky Turbo pipelines | Turbo pipelines sub-second streaming data con transforms y sinks múltiples. Deploy con `goldsky turbo deploy <name> --chain ronin` o con archivo YAML config. Ronin mainnet soportado. [docs](https://docs.goldsky.com/turbo-pipelines/introduction) |
| Goldsky Compose for Ronin | Compose NO soportado para Ronin (`mainnetSupported=false`, ver [Goldsky Ronin page](https://docs.goldsky.com/chains/ronin)). Goldsky Compose es un Core Product para offchain-to-onchain systems (TypeScript tasks, cron, wallets, on-chain tx). Ronin no soportado AÚN pero relevante como producto Goldsky. Install Compose extension: `goldsky compose install`. [docs](https://docs.goldsky.com/compose/introduction) |
| Goldsky login headless/CI | En headless o remoto, usar `goldsky login --token <API_KEY>` (API key desde [Project Settings](https://app.goldsky.com/dashboard/settings)). `goldsky login --no-browser` para imprimir URL. [docs](https://docs.goldsky.com/chains/ronin) |
| SubQuery node-core 19.4.0 / cli 6.6.3 — seguridad crítica | node-core 19.3.1 (2026-04-01) incluye FIX DE SEGURIDAD: SQL injection en dynamic datasource appending (CVE-style). **19.4.0 (2026-10-29)** reemplaza `@apollo/client` por queries HTTP planas en el dictionary v1 (breaking si el proyecto lo usaba directamente) y corrige memory leak y panic en fork rewind. cli `6.6.3` (2026-11-07) es el último release ([npm](https://registry.npmjs.org/@subql/cli/latest)). Si usás SubQuery, actualizar inmediatamente. [releases](https://github.com/subquery/subql/releases) |
| `@subql/common@5.8.3` — payload malicioso (supply-chain) | Publicado 2026-10-05 ~11:56 UTC con tag `latest` en el momento: postinstall malicioso que recolecta credenciales y permite shell remoto; entró vía trusted publisher OIDC del propio repo desde commit `506863d`. **Aplica a CryptoDuels**: el workspace `subgraph/` usa formato The Graph (no SubQuery hoy), pero cualquier adopción de SubQuery o `pnpm add @subql/*` en ese workspace es riesgo build/CI — la infección ocurre en `install`, no en el indexado. Regla: **nunca** pinar 5.8.3; auditar `@subql/common` en lockfile antes de cualquier CI/install; si aparece, rotar credenciales expuestas por ese entorno y escanear (reglas GGA: seguridad = BLOCKER; supply-chain defense). [issue primario](https://github.com/subquery/subql/issues/3047) |
| SubQuery Network winding down | SubQuery Network se está cerrando (anuncio 2026-05-19, "winding down", foco en AskSubQuery). SDK/indexers self-hosted siguen activos; si se adopta SubQuery para CryptoDuels, planificar self-hosted, no el servicio. [anuncio](https://subquery.network/blog/the-next-chapter-for-subquery) |
| Graph Node Elasticsearch CLI flags eliminados | Desde v0.44.0: `--elasticsearch-url`, `--elasticsearch-index`, etc. ELIMINADOS. Usar sección `[log_store]` en `graph-node.toml`. [v0.44.0 release](https://github.com/graphprotocol/graph-node/releases/tag/v0.44.0) |
| Graph Node v0.42 gnd CLI | `gnd` (Graph Node Dev) es CLI experimental — no usar en producción. SQL query interface también experimental. [v0.42.0 release](https://github.com/graphprotocol/graph-node/releases/tag/v0.42.0) |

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
| Using The Graph for Ronin | The Graph no soporta Ronin (ausente de supported networks). Usar Goldsky, Envio, SubQuery, o self-hosted Graph Node. |
| Assuming Envio HyperSync for Ronin | HyperSync no disponible para Ronin aún; solo RPC. [HyperSync supported networks](https://docs.envio.dev/docs/HyperSync/hypersync-supported-networks.md) |
| Version pinning Goldsky CLI | Goldsky docs recomiendan `curl https://goldsky.com | sh` siempre para actualizar. Evitar `npm install -g @goldskycom/cli@VERSION`. [install docs](https://docs.goldsky.com/installation.md) |
| Using Envio HyperIndex V2 patterns | V3 shipped mayo 2026. **Breaking changes**: `dev` ya no resetea DB (usar `--restart`); `start` solo producción; handler file changes ya no disparan codegen automático; no más `handlerWithLoader` → `indexer.onEvent` + `context.isPreload`; CommonJS → ESM + top-level await. [Migrate to V3](https://docs.envio.dev/docs/HyperIndex/migrate-to-v3.md) |
| Using Envio `field_selection` global | Desde v3.7.0: usar per-handler `fields` (type-safe field selection por handler). `field_selection` global está deprecated. [v3.7.0 release](https://github.com/enviodev/hyperindex/releases/tag/v3.7.0) |
| Omitting `disable_default_cross_chain` | Desde v3.6.0: recomendado para indexers single-chain (como CryptoDuels en Ronin). Será default en V4. Evita overhead cross-chain innecesario. [v3.6.0 release](https://github.com/enviodev/hyperindex/releases/tag/v3.6.0) |
| Using retired Goldsky Mirror | Mirror fue retirado 2026-08-19 por Goldsky; ya no existe. Pipelines Mirror ya no se pueden crear ni gestionar. Usar Turbo pipelines. [Turbo vs Mirror](https://goldsky.com/blog/turbo-vs-mirror) |
| Installing `@subql/common@5.8.3` (o cualquier `@subql/*` sin pin verificable) | Versión comprometida por payload malicioso de postinstall (2026-10-05): robo de credenciales + shell remoto en el momento del `install`. En CryptoDuels es riesgo build/CI: revisar lockfile antes de instalar y bloquear 5.8.3 explícitamente si SubQuery se adopta en `subgraph/`. [issue](https://github.com/subquery/subql/issues/3047) |

## Material de referencia

El contenido de profundidad de este documento vive en [`references/13-reference-map.md`](references/13-reference-map.md): 13. Reference Map.
