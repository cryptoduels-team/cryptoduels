# CryptoDuels — Especificación y Plan del Proyecto

## Contexto

CryptoDuels es una plataforma de duelos 1v1 P2P en la blockchain Ronin donde los usuarios compiten en juegos instantáneos apostando USDC. La plataforma actúa como intermediario entre dos jugadores, facilitando el enfrentamiento y cobrando una comisión por el servicio. No es una casa de apuestas — es un facilitador P2P.

**Equipo**: 1 desarrollador + IA (parte técnica) + 1 socia (Web3/Ronin, teoría y documentación).

---

## 1. Qué es CryptoDuels

### Concepto
Plataforma web donde dos usuarios se enfrentan en juegos simples e instantáneos (Cara o Cruz, Dados, Higher/Lower). Cada jugador entra con un monto fijo de USDC. El ganador se lleva el bote menos una comisión de la plataforma.

### Posicionamiento
- **Intermediario P2P**, no casa de apuestas
- Terminología: "duel", "challenge", "entry fee", "prize pool" — nunca "bet", "gamble", "wager"
- La plataforma no es la banca; facilita enfrentamientos entre pares

### Flujo del Usuario
1. Conectar Ronin Wallet (única forma de autenticación)
2. Depositar USDC en el smart contract (balance/escrow)
3. Seleccionar juego (ej: Cara o Cruz)
4. Seleccionar tier (ej: 5 USDC)
5. Entrar en cola de matchmaking automático
6. Sistema empareja con otro jugador del mismo juego+tier
7. VRF on-chain genera resultado verificable (~6 segundos)
8. Ganador recibe el bote (2x entry - fee) acreditado en su balance
9. Retirar USDC del contrato cuando quiera

---

## 2. Ecosistema Ronin (datos 2026)

| Aspecto | Detalle |
|---------|---------|
| Tipo | EVM-compatible L1 (migrando a OP Stack L2 en Q1-Q2 2026) |
| Chain ID | Mainnet: 2020 / Testnet Saigon: 202601 |
| Gas | EIP-1559, ~21 gwei mínimo, bloques cada ~3s, finalidad ~6s |
| VRF | Nativo. Coordinator mainnet: `0x16a62a921e7fec5bf867ff5c805b662db757b778` |
| VRF Coste | ~0.02 RON por request (~$0.08 USD) |
| USDC | CCIP bridged: `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` (6 decimales) |
| Wallet SDK | `@sky-mavis/tanto-widget` (Wagmi v2 + viem) |
| Smart Contracts | Hardhat + Solidity 0.8.28, verificación via Ronin Sourcify |
| RPC Mainnet | `https://api.roninchain.com/rpc` (público) |
| RPC WS | `wss://api-gateway.skymavis.com/rpc/socket` |
| Explorer | `https://app.roninchain.com` |

### Nota L2 Migration
Ronin está migrando a OP Stack L2. El chain ID mainnet se mantiene en 2020. Habrá que monitorear cambios en gas model (componente L1 data fee) y RPC endpoints post-migración.

---

## 3. Arquitectura: Híbrido Pragmático

### Principio
- **On-chain**: Todo lo que involucra fondos, aleatoriedad y resolución de juegos
- **Off-chain**: Matchmaking en tiempo real, notificaciones, UX

### Modelo híbrido de resolución (dos caminos)

La resolución de duelos sigue uno de dos caminos según el tipo de juego:

- **Camino VRF** (`resolutionMode: 'vrf'`): El resultado se calcula **completamente on-chain** en `_fulfillRandomSeed` → `GameResolver.resolve()`. El worker solo escucha el evento `DuelResolved` para notificar a los jugadores. Es trustless — el backend no puede influir en el resultado. Todos los juegos del MVP usan este camino.
- **Camino Skill** (`resolutionMode: 'skill'`): El resultado lo calcula el **worker** tras verificar el replay de acciones. Llama `resolveSkillDuel(duelId, winner, replayHash)` en el contrato para publicar el resultado y el hash del replay on-chain. Es trusted pero auditable y disputable. Para juegos post-MVP (ajedrez, trivia, etc.).

### Componentes

```
┌─────────────────────────────────────────────────────────┐
│                    FRONTEND (Next.js / Vercel)           │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐             │
│  │ Lobby    │  │ Game UI  │  │ Wallet    │             │
│  │ (colas)  │  │ (anim.)  │  │ (deposit/ │             │
│  │          │  │          │  │  withdraw)│             │
│  └────┬─────┘  └────┬─────┘  └─────┬─────┘             │
│       │              │              │                    │
│       │ WebSocket    │ Events       │ Direct tx          │
└───────┼──────────────┼──────────────┼────────────────────┘
        │              │              │
        ▼              │              ▼
┌───────────────┐      │    ┌──────────────────────────┐
│ BACKEND       │      │    │ RONIN BLOCKCHAIN          │
│ (Worker)      │      │    │                           │
│               │      │    │  ┌─────────────────────┐  │
│ • Colas en    │──────┼───▶│  │ CryptoDuelsVault.sol│  │
│   memoria     │ createDuel │  │ • deposit/withdraw  │  │
│ • WebSocket   │      │    │  │ • createDuel        │  │
│   server      │      │    │  │ • VRF integration   │  │
│ • Operator    │      │    │  │ • fee distribution  │  │
│   wallet      │◀─────┼────│  │ • cancelDuel        │  │
│               │  Events   │  └─────────┬───────────┘  │
└───────────────┘      │    │            │               │
                       │    │  ┌─────────▼───────────┐  │
                       │    │  │ GameResolver.sol     │  │
                       │    │  │ • resolve(type,seed) │  │
                       │    │  │ • CoinFlip, Dice,    │  │
                       │    │  │   HigherLower        │  │
                       │    │  └─────────────────────┘  │
                       │    │                           │
                       │    │  ┌─────────────────────┐  │
                       │    │  │ Ronin VRF Oracle     │  │
                       │    │  │ (nativo del chain)   │  │
                       │    │  └─────────────────────┘  │
                       │    └──────────────────────────┘
                       │
                       └── El frontend escucha eventos on-chain
                           para mostrar resultados
```

### Flujo técnico de un duelo

1. **Jugador A** deposita USDC → tx directa a `CryptoDuelsVault.deposit()`
2. **Jugador A** selecciona juego+tier → request firmado al backend via WebSocket
3. **Backend** verifica firma + balance on-chain → agrega a cola
4. **Jugador B** hace lo mismo → backend detecta match
5. **Backend** llama `CryptoDuelsVault.createDuel(playerA, playerB, gameType, tier)` con operator wallet
6. **Contrato** re-verifica balances atómicamente (`require(balances[p1] >= amount && balances[p2] >= amount)`), mueve fondos a escrow, solicita VRF, guarda `vrfRequestToDuelId[requestHash] = duelId`
7. **VRF Oracle** callback en ~6s → `_fulfillRandomSeed(reqHash, seed)` ejecuta (nombre debe coincidir con interfaz Ronin VRF — verificar contra docs oficiales)
8. **Contrato** busca `duelId = vrfRequestToDuelId[reqHash]`, verifica `status == ACTIVE`, resuelve juego via `GameResolver.resolve()`, acredita ganador, distribuye fee a 3 wallets, emite `DuelResolved(duelId, winner, seed, gameType, prize, fee)`
9. **Backend** escucha evento, notifica ambos jugadores via WebSocket
10. **Frontend** muestra animación del resultado con Framer Motion

---

## 4. Smart Contracts

### CryptoDuelsVault.sol (~400 líneas)
- **Hereda**: VRFConsumer (Ronin VRF), UUPSUpgradeable, PausableUpgradeable, ReentrancyGuardUpgradeable (OpenZeppelin)
- **IMPORTANTE (Ronin-specific)**: NO usar TransparentUpgradeableProxy ni `openzeppelin-upgrades` library — rompen en Ronin. Usar UUPS (como ya hacemos) con `hardhat-deploy` para deployment.
- **Inicialización**: `initialize(address _owner, address _operator, address _feeRON, address _feeTreasury, address _feeOps, address _gameResolver, address _usdc)` — se llama una vez post-deploy del proxy. No usa constructor (patrón UUPS).
- **Storage**:
  - `mapping(address => uint256) public balances` — balance USDC de cada jugador
  - `mapping(uint256 => Duel) public duels` — duelos en progreso
  - `mapping(bytes32 => uint256) public vrfRequestToDuelId` — mapeo VRF requestHash → duelId
  - `mapping(uint8 => TierConfig) public tiers` — configuración de tiers
  - `mapping(address => bool) public inDuel` — previene participación en dos duelos simultáneos
  - `address public operator` — wallet del backend (solo puede crear duelos)
  - `address public gameResolver` — dirección del GameResolver contract
  - `address public immutable feeReceiverRON` — wallet para compra de RON (20%) — **INMUTABLE**, fijada en `initialize()`, no modificable
  - `address public immutable feeReceiverTreasury` — wallet treasury (20%) — **INMUTABLE**, fijada en `initialize()`, no modificable
  - `address public feeReceiverOps` — wallet operaciones (60%) — modificable por owner (necesidad operacional)
  - `uint256 public constant CANCEL_DELAY = 300` — bloques para cancelar (~10 min en Ronin L2 @ ~2s)
  - `uint256 public emergencyTimeoutBlocks` — bloques para `emergencyCancel` operator-only, admin-tunable en `[75, 6000]` (default 300 = ~10 min @ ~2s; reemplaza la antigua constante `EMERGENCY_TIMEOUT`)
- **Struct TierConfig**: `{ uint256 amount, uint16 feeBps, bool active }` — feeBps en basis points (350 = 3.5%)
- **Struct Duel**: `{ address player1, address player2, uint256 amount, uint8 gameType, uint8 tier, DuelStatus status, uint256 createdBlock, bytes32 vrfRequestHash }`
- **Enum DuelStatus**: `{ NONE, ACTIVE, RESOLVED, CANCELLED }`
- **Funciones principales**:
  - `deposit(uint256 amount)` — transferir USDC al contrato (whenNotPaused)
  - `withdraw(uint256 amount)` — retirar USDC del contrato (NUNCA pausable, nonReentrant)
  - `createDuel(address p1, address p2, uint8 gameType, uint8 tier)` — solo operator, whenNotPaused. Re-verifica balances atómicamente: `require(balances[p1] >= amount && balances[p2] >= amount)`. Verifica `!inDuel[p1] && !inDuel[p2]`. Mueve fondos a escrow, solicita VRF, guarda `vrfRequestToDuelId[requestHash] = duelId`.
  - `_fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)` — callback VRF (internal override de `VRFConsumer`). El coordinator llama `rawFulfillRandomSeed` externalmente, que routea a esta función internal. Verifica `duel.status == ACTIVE` antes de resolver. Si duelo fue cancelado, ignora.
  - `cancelDuel(uint256 duelId)` — solo jugadores del duelo, tras CANCEL_DELAY bloques. Verifica `status == ACTIVE`. Devuelve fondos a ambos.
  - `setGameResolver(address _resolver)` — onlyOwner, para actualizar resolver sin UUPS upgrade
  - `setOperator(address _operator)` — onlyOwner, para rotar operator key
  - `setFeeReceiverOps(address _feeOps)` — onlyOwner, solo la wallet de operaciones es modificable
  - `pause()` / `unpause()` — onlyOwner. Pausa `createDuel` y `deposit`. NUNCA pausa `withdraw` ni `cancelDuel`.
- **Eventos**:
  - `Deposited(address indexed player, uint256 amount)`
  - `Withdrawn(address indexed player, uint256 amount)`
  - `DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint256 amount)`
  - `DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)`
  - `DuelCancelled(uint256 indexed duelId)`
- **Upgradeable**: UUPS proxy, `_authorizeUpgrade()` es onlyOwner (Gnosis Safe). Post-MVP considerar timelock.

### GameResolver.sol (~150 líneas)
- **Funciones puras** (sin estado, sin gas de storage):
  - `resolve(uint8 gameType, uint256 randomSeed) returns (uint8 winner)` — winner es 1 o 2
  - CoinFlip: `randomSeed % 2 == 0 ? 1 : 2`
  - Dice: `player1Roll = (randomSeed % 6) + 1`, `player2Roll = ((randomSeed >> 8) % 6) + 1`, mayor gana. Empate: `(randomSeed >> 16) % 2 == 0 ? 1 : 2` (tiebreaker con bits adicionales del seed).
  - HigherLower: `p1Value = (randomSeed % 100) + 1`, `p2Value = ((randomSeed >> 8) % 100) + 1`, mayor gana. Empate: `(randomSeed >> 16) % 2 == 0 ? 1 : 2` (mismo tiebreaker).
- **Nota sobre modulo bias**: Para uint256 (Ronin VRF output), el bias de `% 6` y `% 100` es despreciable (~10^-77). El VRF de Ronin retorna un hash keccak256 que es uniforme en 256 bits.
- **Extensible**: Para agregar juego nuevo, deploy nuevo GameResolver y llamar `setGameResolver(address)` en el Vault (onlyOwner). No requiere UUPS upgrade del Vault.

### Seguridad
- `onlyOperator` modifier para `createDuel`
- `onlyOwner` para funciones admin (cambiar operator, fees, tiers, resolver, pause)
- Reentrancy guard en `withdraw` y resolución (guard + check-effects-interactions pattern)
- `cancelDuel`: solo `player1` o `player2` del duelo, solo si `block.number > duel.createdBlock + CANCEL_DELAY` y `duel.status == ACTIVE`
- VRF callback tardío: verifica `duel.status == ACTIVE` antes de resolver
- Balance re-check atómico en `createDuel()`: previene race condition con `withdraw()`
- `inDuel` mapping: previene participación en dos duelos simultáneos
- OpenZeppelin libs para ERC20 interaction (SafeERC20)
- Owner = multisig (Gnosis Safe) para máxima seguridad

---

## 5. Economía

### Tiers de Entrada (USDC)

| Tier | Monto | Fee (bps) | Fee % | Fee por duelo | Bote ganador |
|------|-------|-----------|-------|---------------|-------------|
| 1 | 1 USDC | 500 | 5% | 0.10 USDC | 1.90 USDC |
| 2 | 5 USDC | 400 | 4% | 0.40 USDC | 9.60 USDC |
| 3 | 10 USDC | 350 | 3.5% | 0.70 USDC | 19.30 USDC |
| 4 | 25 USDC | 300 | 3% | 1.50 USDC | 48.50 USDC |
| 5 | 50 USDC | 250 | 2.5% | 2.50 USDC | 97.50 USDC |
| 6 | 100 USDC | 200 | 2% | 4.00 USDC | 196.00 USDC |

*Los bps se configuran en el contrato como `uint16 feeBps` en `TierConfig` y pueden ajustarse sin migrar fondos.*

### Fórmula del Fee

```
fee = (2 × entryAmount × feeBps) / 10000       // en USDC (6 decimals)
prize = (2 × entryAmount) - fee                 // lo que recibe el ganador
```

**IMPORTANTE**: El fee se calcula sobre el pot total (2 × entry), no sobre el entry individual. Se usa basis points (bps) en Solidity para evitar decimales.

### Distribución del Fee

| Destino | % del Fee | Propósito |
|---------|-----------|-----------|
| Compra RON | 20% | Gobernanza en la red Ronin |
| Treasury | 20% | Reserva del proyecto |
| Operaciones | 60% | Mantenimiento y developers |

El fee se cobra en USDC. Las wallets de destino se configuran en el contrato. La compra de RON se haría periódicamente (manual o via DEX en futuras iteraciones).

### Coste operacional por duelo
- VRF: ~0.02 RON (~$0.08 USD) — pagado por el operator wallet, cubierto por el fee
- Gas de `createDuel`: ~0.001 RON — pagado por operator
- VRF fee (service charge + callback gas): ~0.02 RON, pagado por el contrato con RON balance via `msg.value`
- **Coste neto por duelo**: ~$0.10 USD, ampliamente cubierto incluso por el tier más bajo

---

## 6. Backend

### Worker de Matchmaking (Node.js)
- **Hosting**: Railway o Fly.io (~$5/mes) — necesita persistencia de conexión WebSocket
- **Responsabilidades**:
  - Colas de matchmaking en memoria: `Map<"tier", Queue<PlayerEntry>>`
  - WebSocket server para comunicación en tiempo real con frontends
  - Operator wallet: firma y envía `createDuel()` al contrato
  - Escucha eventos `DuelResolved` del contrato y notifica jugadores
- **Sin base de datos**: si el worker se reinicia, las colas se vacían. Los jugadores simplemente re-join. No hay fondos en riesgo.
- **Operator wallet**: wallet dedicada con RON para gas. Recarga periódica. Solo tiene permisos de `createDuel` en el contrato.

### Vercel Serverless Functions (opcionales, fase posterior)
- `GET /api/stats` — estadísticas cacheadas de eventos on-chain
- `GET /api/recent-duels` — últimos duelos resueltos

### Autenticación
- **Método**: SIWE (Sign-In With Ethereum) — estándar EIP-4361
- **Incluye**: domain, nonce, expiry → protección contra replay attacks
- **Flujo**: Frontend genera mensaje SIWE → usuario firma con Ronin Wallet → backend verifica firma

**Instant games queue**: Coin Flip, Dice y Higher/Lower comparten una unica cola de matchmaking por tier. El servidor asigna el juego aleatoriamente (con distribucion uniforme) tras el emparejamiento. El mensaje `queue:join` omite `gameType` para juegos instantaneos — el servidor lo selecciona. El mensaje `match:found` siempre incluye el `gameType` asignado.

### Validaciones del Backend
Antes de agregar un jugador a la cola:
1. Verificar firma SIWE del mensaje (nonce, domain, expiry)
2. Verificar balance on-chain >= monto del tier
3. Verificar que el jugador no está ya en otra cola (mutex in-memory)

---

## 7. Frontend

### Stack
- **Framework**: Next.js 16.2 (App Router)
- **Hosting**: Vercel
- **Wallet**: `@sky-mavis/tanto-widget` (Wagmi v2 + viem) — soporta Ronin Wallet + Ronin Waypoint (keyless)
- **Waypoint (keyless)**: Wallet no-custodial sin extensión. Login con email/social. Reduce fricción de onboarding.
- **Animaciones**: Framer Motion
- **UI**: Tailwind CSS + shadcn/ui
- **Estética**: Minimalismo escandinavo + dark tech elegance

### Páginas

| Ruta | Tipo | Descripción |
|------|------|-------------|
| `/` | Landing | Presentación del producto, CTA para conectar wallet |
| `/lobby` | App | Selección de juego y tier, cola de matchmaking |
| `/duel/[id]` | App | Pantalla de duelo activo + animación de resultado |
| `/wallet` | App | Balance, historial de depósitos/retiros, últimas partidas |

### Flujo de UI
1. **Landing**: Hero con concepto, botón "Connect Wallet"
2. **Lobby**: Grid de juegos disponibles → seleccionar juego → ver tiers → click "Buscar Duelo" → animación de búsqueda → match encontrado
3. **Duel**: Pantalla de enfrentamiento → animación del juego (moneda girando, dado rodando, etc.) → resultado → vuelta al lobby
4. **Wallet**: Balance USDC en contrato, botones depositar/retirar, lista de últimas partidas

---

## 8. Sistema de Plugins (Juegos)

### Estructura
```
src/games/
  coin-flip/
    config.ts        -- metadata: nombre, descripción, icono, reglas
    animation.tsx     -- componente React con Framer Motion
    resolver.ts       -- lógica de display (interpretar resultado del VRF)
  dice/
    config.ts
    animation.tsx
    resolver.ts
  higher-lower/
    config.ts
    animation.tsx
    resolver.ts
  types.ts            -- interfaces comunes (GameConfig, GameAnimation, etc.)
  registry.ts         -- registro de todos los juegos disponibles
```

### Interfaz de un plugin
```typescript
interface GamePlugin {
  id: number;              // Debe coincidir con el gameType en el contrato
  name: string;
  description: string;
  icon: string;            // Nombre del icono Phosphor (variante Light)
  Animation: React.ComponentType<GameAnimationProps>;
  interpretResult: (seed: bigint, players: [string, string]) => GameResult;
}
```

### Criterio de Juegos Permitidos
**Solo juegos de habilidad o duelo directo entre pares.** Nada que se asemeje a un casino o casa de apuestas. Prohibido: ruletas, blackjack, slots, poker, o cualquier juego con mecánica "la casa vs el jugador".

### Agregar un juego nuevo
1. Deploy nuevo GameResolver con la lógica adicional, llamar `setGameResolver(address)` en el Vault
2. Crear carpeta en `src/games/` con config, animation, resolver
3. Registrar en `registry.ts`
4. El backend ya soporta cualquier gameType (es solo un número en la cola)

---

## 9. Juegos del MVP

### Cara o Cruz (Coin Flip)
- **Resolución**: `randomSeed % 2` → 0 = Cara, 1 = Cruz
- **Asignación**: Player1 siempre es Cara, Player2 es Cruz (o se asigna aleatoriamente con otro bit del seed)
- **Animación**: Moneda 3D girando con Framer Motion, resultado tras ~2s de animación
- **Duración total**: ~8s (6s VRF + 2s animación)

### Dados (Dice Roll)
- **Resolución**: `p1Roll = (seed % 6) + 1`, `p2Roll = ((seed >> 8) % 6) + 1`. Mayor gana. Empate: `(seed >> 16) % 2` desempata.
- **Animación**: Dos dados 3D rodando, revelan resultado
- **Duración total**: ~9s

### Higher/Lower
- **Resolución**: `p1Value = (seed % 100) + 1`, `p2Value = ((seed >> 8) % 100) + 1`. Mayor gana. Empate: `(seed >> 16) % 2` desempata (mismo patrón que Dados).
- **Animación**: Dos cartas/números revelándose progresivamente
- **Duración total**: ~8s

---

## 10. Seguridad y Edge Cases

### Fondos
- El contrato es el único custodio de fondos
- `withdraw()` siempre funciona sin depender del backend
- Reentrancy guards en todas las funciones que mueven fondos
- SafeERC20 para interacción con USDC

### VRF no responde
- `cancelDuel()` disponible si VRF no callback en N bloques (~5 minutos)
- Cualquier jugador del duelo puede cancelar → fondos vuelven a balances

### Backend se cae
- No se pueden crear nuevos duelos
- Duelos en progreso se resuelven normalmente (VRF es independiente)
- Los jugadores siempre pueden retirar fondos on-chain
- Al reiniciar, las colas se vacían → jugadores re-join

### Jugador se desconecta durante espera
- Se elimina de la cola (timeout o WebSocket disconnect)
- No hay fondos en riesgo (no se ha creado duelo aún)

### Operator wallet sin RON
- Monitoreo de balance de la operator wallet
- Alerta cuando el balance baja de un umbral
- Recarga manual (o automática en futuras iteraciones)

---

## 11. Stack Tecnológico Completo

| Capa | Tecnología |
|------|------------|
| **Blockchain** | Ronin (EVM, chain ID 2020) |
| **Smart Contracts** | Solidity 0.8.28, Hardhat, OpenZeppelin, Ronin VRF |
| **USDC** | CCIP Bridged (`0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`) |
| **Frontend** | Next.js 16.2, React, TypeScript |
| **UI** | Tailwind CSS, shadcn/ui |
| **Animaciones** | Framer Motion |
| **Wallet** | `@sky-mavis/tanto-widget` (Wagmi v2 + viem) |
| **Backend** | Node.js worker (Railway/Fly.io) |
| **WebSockets** | ws (Node.js) |
| **Hosting Frontend** | Vercel |
| **Hosting Backend** | Railway o Fly.io |
| **Testing Contracts** | Hardhat + Chai/Mocha, testnet Saigon |
| **Contract Verification** | Ronin Sourcify |

---

## 12. Preparación para el Futuro

### Token propio (post-MVP)
- El contrato es upgradeable (UUPS) → se puede añadir soporte para token propio
- Fee split puede redirigir % a staking/rewards del token

### Juegos con turnos (post-MVP)
- Patrón "escrow sin VRF" → `resolutionMode: 'skill'`: el contrato bloquea fondos, el worker maneja turnos y calcula el resultado, llama `resolveSkillDuel(duelId, winner, replayHash)` para publicar on-chain
- El `replayHash` permite auditar cualquier resolución — cualquier nodo puede re-ejecutar el replay y verificar que el resultado es correcto
- Se necesitará un sistema de disputa para juegos con estado complejo

### Geo-blocking (si se necesita)
- Middleware en Next.js para detección de IP/jurisdicción
- Edge Config de Vercel para lista de países bloqueados (actualizable sin deploy)

### Mobile (post-MVP)
- PWA como primera aproximación (Next.js ya lo soporta)
- Luego app nativa con React Native + Ronin Wallet mobile (Reown/WalletConnect)

### Indexador (post-MVP)
- Satsuma (partnership con Ronin) para subgraph
- Leaderboards, historial completo, estadísticas avanzadas

---

## 13. Estructura del Proyecto

```
cryptoduels/
├── contracts/                    # Smart contracts (Hardhat project)
│   ├── contracts/
│   │   ├── CryptoDuelsVault.sol
│   │   ├── GameResolver.sol
│   │   └── interfaces/
│   ├── test/
│   ├── deploy/
│   ├── hardhat.config.ts
│   └── package.json
│
├── apps/
│   ├── web/                      # Next.js frontend
│   │   ├── src/
│   │   │   ├── app/              # App Router pages
│   │   │   ├── components/       # UI components
│   │   │   ├── games/            # Plugin system
│   │   │   ├── hooks/            # Custom hooks (useWallet, useDuel, etc.)
│   │   │   ├── lib/              # Utilities, contract ABIs, config
│   │   │   └── providers/        # Wagmi, QueryClient providers
│   │   ├── public/
│   │   ├── next.config.ts
│   │   └── package.json
│   │
│   └── worker/                   # Backend matchmaking worker
│       ├── src/
│       │   ├── index.ts          # Entry point
│       │   ├── matchmaking.ts    # Queue logic
│       │   ├── operator.ts       # Contract interaction
│       │   └── websocket.ts      # WS server
│       └── package.json
│
├── packages/                     # Shared code
│   └── shared/
│       ├── types.ts              # Shared types
│       ├── constants.ts          # Tier configs, addresses, etc.
│       └── abis/                 # Contract ABIs (generated)
│
├── docs/                         # Documentación del proyecto
├── turbo.json                    # Turborepo config
├── package.json                  # Root workspace
└── CLAUDE.md
```

---

## 14. Verificación

### Smart Contracts
- Tests unitarios con Hardhat (deposit, withdraw, createDuel, VRF callback, cancelDuel, fee distribution)
- Deploy y test en Saigon testnet
- Verificación Sourcify

### Backend
- Test de matchmaking: simular N jugadores entrando en colas
- Test de reconexión: worker se reinicia, jugadores re-join
- Test de operator: createDuel se ejecuta correctamente on-chain

### Frontend
- Conectar wallet en testnet Saigon
- Depositar/retirar USDC de test
- Flujo completo: seleccionar juego → tier → buscar duelo → resolver → ver resultado
- Verificar animaciones de cada juego

### End-to-End (Testnet)
- 2 wallets de test juegan un duelo completo
- Verificar que el ganador recibe el monto correcto
- Verificar que el fee se distribuyó a las 3 wallets
- Verificar cancelDuel si VRF no responde
- Verificar withdraw funciona independientemente del backend

---

## 15. Fases de Implementación

### Fase 1: Smart Contracts (2-3 semanas)
- CryptoDuelsVault.sol + GameResolver.sol
- Tests exhaustivos
- Deploy en Saigon testnet

### Fase 2: Backend Worker (1-2 semanas)
- Matchmaking engine
- WebSocket server
- Operator wallet integration
- Conexión con contrato en testnet

### Fase 3: Frontend (2-3 semanas)
- Wallet connection
- Deposit/withdraw UI
- Lobby (selección de juego y tier)
- Pantalla de duelo con animaciones
- Página de wallet/balance

### Fase 4: Integración y Polish (1 semana)
- End-to-end testing en testnet
- Polish de UX y animaciones
- Error handling y edge cases
- Performance optimization

### Fase 5: Launch (1 semana)
- Deploy contratos en mainnet
- Verificación Sourcify
- Deploy frontend en Vercel (producción)
- Deploy worker en Railway/Fly.io
- Soft launch con tiers bajos
