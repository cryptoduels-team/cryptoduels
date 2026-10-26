# CryptoDuels Subgraph — Guía de Despliegue

> **Clase: R (recetario)** · Versión **1.0** · 2026-10-26
>
> **Clase R:** es un recetario de despliegue. Si un paso de aquí no funciona, el recetario está
> roto y hay que corregirlo. La clasificación está definida en
> [`docs/README.md`](../README.md).

## Arquitectura

El subgraph indexa 4 eventos del contrato `CryptoDuelsVault` en Ronin para queries
analytics. Es solo histórico (analytics), nunca estado en vivo:

| Feature | Eventos indexados |
|---------|-------------------|
| **Leaderboard** (top wins, volumen) | `DuelResolved` |
| **Historial de duelos** (perfil de jugador) | `DuelCreated`, `DuelResolved`, `DuelCancelled` |
| **Reportes contables** (deposits, withdrawals, fees) | `Deposited`, `Withdrawn`, `DuelResolved` (fee) |

> **IMPORTANT:** The subgraph is NOT for real-time duel state. For matchmaking and
> live result push to clients, use the `on-chain-event-listener` (viem
> `watchContractEvent`). The subgraph has a 1-30 minute lag vs chain tip.
>
> **IMPORTANTANTE:** El subgraph NO se usa para estado en tiempo real. Para matchmaking
> y push de resultados al cliente en vivo, usar el `on-chain-event-listener` del
> worker (viem `watchContractEvent`). El subgraph tiene un lag de 1-30 minutos
> respecto a la cadena.

## Contratos

| Contrato | Dirección (Saigon) | startBlock |
|----------|-------------------|------------|
| CryptoDuelsVault (Proxy) | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` | 47760690 |

> Nota: Vault no está desplegado en mainnet Ronin aún. Usar la dirección de Saigon
> para development. Para mainnet, actualizar el `address` en `subgraph.yaml` y el
> `startBlock` con el bloque de deploy.

## Eventos indexados (del Solidity real)

```solidity
event Deposited(address indexed player, uint256 amount);
event Withdrawn(address indexed player, uint256 amount);
event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount);
event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
event DuelCancelled(uint256 indexed duelId);
```

Eventos del Vault que NO se indexan (no relevantes para analytics):
- `FeesAccumulated`, `FeesClaimed` — solo auditoría interna
- `SkillDuelResolved`, `SkillDuelDraw` — misma estructura que `DuelResolved`/`DuelCreated`
- `EmergencyCancelled`, `LateVrfCallback`, `ExternalSeedFulfilled` — operator events
- `RonReceived` — solo RON (no USDC)

## Pasos de build local

```bash
# 1. Instalar dependencias del workspace subgraph
pnpm install --frozen-lockfile

# 2. Generar tipos AssemblyScript a partir del schema y ABI
pnpm --filter @cryptoduels/subgraph run codegen

# 3. Compilar a WASM
pnpm --filter @cryptoduels/subgraph run build
```

El codegen genera archivos en `subgraph/src/generated/`:
- `generated/schema.ts` — tipos de entidades
- `generated/CryptoDuelsVault/CryptoDuelsVault.ts` — tipos de eventos

## Tests

### Tests unitarios (Node.js — sin graph-cli)

```bash
pnpm --filter @cryptoduels/subgraph run test
```

Prueba la función pura `gameName()` extraída en `src/game-name.ts`.

### Tests con Matchstick (graph-test)

Matchstick es el framework de tests oficial para subgraphs de The Graph.

```bash
# Instalar matchstick globally
npm install -g matchstick-as@0.5.0

# Correr tests de matchstick
graph test
```

Los tests requiren:
1. `@graphprotocol/graph-cli` instalado (v0.98.1)
2. `matchstick-as` instalado globalmente
3. Un archivo `tests/mapping.test.ts` con assertions de entidad

```typescript
// tests/mapping.test.ts — ejemplo de estructura matchstick
import { newMockEvent } from "matchstick-as"
import { ethereum } from "@graphprotocol/graph-ts"
import { Deposited } from "../generated/CryptoDuelsVault/CryptoDuelsVault"
import { handleDeposited } from "../src/mapping"
import { assert, describe, test, beforeAll, afterAll } from "matchstick-as/assembly/index"

beforeAll(() => {
  // Setup global si necesario
})

afterAll(() => {
  // Cleanup global si necesario
})

test("Should create a Deposit entity on Deposited event", () => {
  let event = buildDepositedEvent()
  handleDeposited(event)

  // Assertions
  let expectedDepositId = event.transaction.hash.concat(event.logIndex.toBytes())
  assert.entityCount("Deposit", 1)
  // ... más assertions
})

function buildDepositedEvent(): Deposited {
  let mockEvent = changetype<ethereum.MockEvent>(newMockEvent())
  // Configurar parameters según el evento real
  return changetype<Deposited>(mockEvent)
}
```

> **Nota:** Matchstick tests requieren `graph test` (del graph-cli) y no se incluyen
> en el script npm `pnpm test` para evitar la dependencia del CLI de The Graph.
> Se dejan listos para CI donde el graph-cli se instala.

## Despliegue con Goldsky

### Por qué Goldsky

- **Ronin soportado en mainnet** — The Graph NO soporta Ronin (ausente de sus supported networks)
- Goldsky Subgraphs es compatible con el formato `subgraph.yaml` existente
- No requiere GRT (señal de curación)
- Webhooks integrados

### Soporte de Goldsky en Ronin (2026-09-08)

| Producto | Ronin Mainnet | Ronin Testnet (Saigon) |
|----------|--------------|------------------------|
| Subgraphs | ✅ Sí | ❌ No |
| Mirror | ✅ Sí | ❌ No |
| Turbo | ✅ Sí | ❌ No |
| Edge RPC | ❌ No | ❌ No |
| Compose | ❌ No | ❌ No |

### Instalación del CLI (nunca version pinning)

```bash
# macOS / Linux — siempre la versión más reciente
curl https://goldsky.com | sh

# Windows — npm install
npm install -g @goldskycom/cli
```

### Autenticación

```bash
# Interactivo ( abre el navegador)
goldsky login

# Headless / CI — con token API
goldsky login --token $GOLDSKY_API_KEY

# Headless sin navegador — imprime URL
goldsky login --no-browser
```

### Desplegar

```bash
# Variables de entorno requeridas:
#   SUBGRAPH_NAME   — nombre del subgraph (ej: cryptoduels-vault)
#   SUBGRAPH_VERSION — versión semver (ej: 0.1.0)

SUBGRAPH_NAME="cryptoduels-vault" SUBGRAPH_VERSION="0.1.0" \
  pnpm --filter @cryptoduels/subgraph run deploy
```

Equivalente directo:

```bash
goldsky subgraph deploy cryptoduels-vault/0.1.0 --path .
```

### Verificar el deploy

```bash
# Endpoint Goldsky Ronin mainnet
GOLDSKY_ENDPOINT="https://gateway.goldsky.com/api/v1/subgraph/..."
curl "$GOLDSKY_ENDPOINT/graphql" \
  -H "Content-Type: application/json" \
  -d '{"query":"{ duels(first: 10) { id player1 player2 gameType status } }"}'
```

## Despliegue con Goldsky Instant Subgraphs

Para prototipado rápido, Goldsky genera subgraph.yaml + schema automáticamente:

```bash
goldsky subgraph deploy cryptoduels-vault-instant/0.1.0 \
  --from-abi 0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e \
  --chain ronin
```

Esto genera un subgraph mínimo con todos los eventos del ABI. Luego se puede refinar
manualmente con el schema custom definido en este repositorio.

## Migración a Goldsky desde Goldsky Instant

Si se empieza con instant subgraph (`--from-abi`), migrar al schema manual:

1. Reemplazar `subgraph.yaml` por este repositorio
2. Reemplazar `schema.graphql` por el schema manual
3. Reemplazar `src/mapping.ts` por el mapping manual
4. Re-deploy: `goldsky subgraph deploy cryptoduels-vault/0.2.0 --path .`

## GraphQL Queries útiles

### Leaderboard (top 10 jugadores por victorias)

```graphql
query Leaderboard {
  players(first: 10, orderBy: wins, orderDirection: desc) {
    id
    wins
    losses
    totalDuels
    totalWon
  }
}
```

### Historial de duelos de un jugador

```graphql
query PlayerHistory($address: Bytes!) {
  player(id: $address) {
    totalDuels
    wins
    losses
    totalEntered
    totalWon
    duelsAsPlayer1(first: 20, orderBy: blockTimestamp, orderDirection: desc) {
      id
      player2 { id }
      winner { id }
      entryAmount
      gameType
      blockTimestamp
    }
  }
}
```

### Stats de la plataforma

```graphql
query PlatformStats {
  duels(first: 1, orderBy: blockTimestamp, orderDirection: desc) {
    id
  }
  players(first: 1, orderBy: totalDuels, orderDirection: desc) {
    totalDuels
    totalEntered
  }
}
```

> **Siempre incluir `first`** en queries de producción. El default es 100 entidades
> por campo. Sin `first`, las queries pueden fallar o retornar resultados incompletos.

## Notas de Ronin

- **L2 Hardfork completado** el 12 de mayo de 2026, bloque #55,577,490
- Ronin es OP Stack — block time ~250ms (antes ~3s)
- The Graph NO soporta Ronin (ausente de supported networks)
- Goldsky Subgraphs es la opción recomendada para mainnet Ronin
- startBlock debe ser el bloque de deploy del Vault, NO 0
- Network name en subgraph.yaml: exactamente `ronin`