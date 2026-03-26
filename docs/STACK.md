# CryptoDuels — Stack Tecnológico

## Por Capa

| Capa | Tecnología | Propósito |
|------|------------|-----------|
| **Blockchain** | Ronin (EVM, chain ID 2020) | Red principal |
| **Smart Contracts** | Solidity 0.8.28 + Hardhat | Lógica on-chain |
| **Upgradeable** | OpenZeppelin UUPS Proxy | Contratos actualizables |
| **VRF** | Ronin VRF nativo | Aleatoriedad verificable |
| **USDC** | CCIP Bridged (`0x0b70...8adc`) | Moneda de juego |
| **Frontend** | Next.js 16.2 (App Router) | Aplicación web |
| **UI** | Tailwind CSS + shadcn/ui | Componentes y estilos |
| **Animaciones** | Framer Motion + tailwind-animations | Animaciones de juegos y transiciones CSS |
| **Wallet** | `@sky-mavis/tanto-widget` | Conexión Ronin Wallet |
| **Web3** | Wagmi v2 + viem | Interacción blockchain |
| **Backend** | Node.js worker | Matchmaking server |
| **WebSockets** | ws (Node.js) | Comunicación tiempo real |
| **Hosting Frontend** | Vercel | Deploy y CDN |
| **Hosting Backend** | Railway o Fly.io | Worker persistente |
| **Testing (contratos)** | Hardhat + Chai/Mocha | Tests de contratos |
| **Testing (worker)** | Vitest 4.1+ | Tests unitarios del backend worker |
| **Testnet** | Ronin Saigon (202601) | Desarrollo y QA |
| **Verificación** | Ronin Sourcify | Verificar contratos |
| **Monorepo** | Turborepo | Orquestación de builds |

## Estructura del Monorepo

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
│   │   │   ├── games/            # Plugin system (juegos)
│   │   │   ├── hooks/            # Custom hooks
│   │   │   ├── lib/              # Utilities, ABIs, config
│   │   │   └── providers/        # Wagmi, QueryClient
│   │   ├── public/
│   │   ├── next.config.ts
│   │   └── package.json
│   │
│   └── worker/                   # Backend matchmaking
│       ├── src/
│       │   ├── index.ts          # Entry point
│       │   ├── matchmaking.ts    # Queue logic
│       │   ├── operator.ts       # Contract interaction
│       │   └── websocket.ts      # WS server
│       └── package.json
│
├── packages/
│   └── shared/                   # Código compartido
│       ├── types.ts              # Tipos compartidos
│       ├── constants.ts          # Addresses, tiers, config
│       └── abis/                 # ABIs generados de contratos
│
├── docs/                         # Documentación
├── turbo.json                    # Turborepo config
├── package.json                  # Root workspace
└── CLAUDE.md                     # Instrucciones para IA
```

## Dependencias Clave

### Contratos
- `@openzeppelin/contracts-upgradeable` — UUPS, ReentrancyGuard, SafeERC20, Ownable, Pausable
- `@roninchain/vrf` — Integración VRF nativo de Ronin (VRFConsumer)
- `hardhat` — Compilación, testing, deployment
- `hardhat-deploy` — **Requerido por Ronin** para deployments (NO usar `openzeppelin-upgrades`)
- `hardhat-deploy` v2 + rocketh — Deploy scripts, UUPS proxy support

### Frontend
- `next` — Framework web
- `react`, `react-dom` — UI
- `@sky-mavis/tanto-widget` — Wallet connection (Wagmi v2 + viem)
- `wagmi`, `viem` — Interacción blockchain
- `@tanstack/react-query` — Cache de queries
- `framer-motion` — Animaciones
- `tailwind-animations` — +70 transiciones CSS para Tailwind (fade, slide, scroll-triggered)
- `tailwindcss` — Estilos
- `shadcn/ui` — Componentes UI (customizados — NUNCA en estado default genérico)
- `@phosphor-icons/react` — Iconos (Light weight). PROHIBIDO: Lucide, FontAwesome, Material Icons.

### Tipografía
- **Títulos/Display**: Outfit
- **Cuerpo**: Geist Sans
- **Monospace** (datos, stats, addresses): Geist Mono

### Next.js 16.2 Features Relevantes

- **87% faster `next dev`** — startup significativamente más rápido
- **25-60% faster SSR** — deserialización RSC optimizada
- **`unstable_retry()` en error.tsx** — re-fetch RSC data on retry (preferir sobre `reset()`)
- **`transitionTypes` en `<Link>`** — View Transitions para navegación fluida
- **Server Function logging** — logs automáticos de Server Actions en dev
- **Browser error forwarding** — errores del browser en terminal (`logging.browserToTerminal`)
- **SRI support** — Subresource Integrity para CSP sin renderizado dinámico forzado
- **`output: 'standalone'`** — requerido para deploy containerizado (Coolify/Docker)
- **Lock file `.next/dev/lock`** — previene doble dev server
- **`unstable_catchError()`** — error boundaries a nivel de componente (experimental)

### Backend Worker
- `ws` — WebSocket server
- `viem` — Interacción con contratos (enviar tx)
- `ioredis` — Cliente Redis (matchmaking queues, nonce counters, session state, caching, rate limiting, event checkpoints). Railway provee Redis como add-on.
- `dotenv` — Variables de entorno
- `vitest` 4.1+ — Testing (`--pool=forks`). Elegido sobre Jest (más lento) y Mocha (sin ESM nativo limpio). Pendiente validar: BigInt assertions de viem, ws mocking, fake timers para heartbeat.

### Shared
- `typescript` — Tipos compartidos entre frontend, backend y contratos
