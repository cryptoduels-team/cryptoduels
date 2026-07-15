# CryptoDuels — Stack Tecnologico

## Por Capa

| Capa | Tecnologia | Version | Proposito |
|------|------------|---------|-----------|
| **Blockchain** | Ronin (EVM, chain ID 2020) | — | Red principal |
| **Smart Contracts** | Solidity 0.8.28 + Hardhat | ^3.0.0 | Logica on-chain |
| **Upgradeable** | OpenZeppelin UUPS Proxy | — | Contratos actualizables |
| **VRF** | Ronin VRF nativo | — | Aleatoriedad verificable |
| **USDC** | CCIP Bridged (`0x0b70...8adc`) | — | Moneda de juego |
| **Frontend** | Next.js (App Router) | ^16.2.10 | Aplicacion web |
| **UI** | Tailwind CSS + shadcn/ui | 4.2.4 (pinned) | Componentes y estilos |
| **Animaciones** | motion + tw-animate-css | ^12.42.2 / ^1.2.0 | Animaciones de juegos y transiciones CSS |
| **Animaciones (landing)** | GSAP + @gsap/react | ^3.15.0 / ^2.1.2 | Scroll animations, landing page |
| **Wallet** | `@sky-mavis/tanto-widget` | ^0.0.5 | Conexion Ronin Wallet |
| **Web3** | Wagmi v2 + viem | 2.55.0 | Interaccion blockchain |
| **Backend** | Node.js worker | — | Matchmaking server |
| **WebSockets** | ws (Node.js) | ^8.21.0 | Comunicacion tiempo real |
| **Auth** | SIWE (EIP-4361) | 3.0.0 | Sign-In with Ethereum (server-side JWT via `jose`) |
| **Hosting Frontend** | Vercel | — | Deploy y CDN |
| **Hosting Backend** | Railway | — | Worker persistente |
| **Testing (contratos)** | Hardhat 3 (`node:test` nativo) | ^3.9.1 | Tests de contratos |
| **Testing (frontend/worker)** | Vitest 4.1+ | 4.1.10 | Tests unitarios |
| **Testnet** | Ronin Saigon (202601) | — | Desarrollo y QA |
| **Verificacion** | Ronin Sourcify | — | Verificar contratos |
| **Monorepo** | Turborepo | ^2.10.4 | Orquestacion de builds |
| **Linter/Formatter** | Biome | ^2.5.3 | Reemplaza ESLint + Prettier |
| **Lenguaje** | TypeScript | ~6.0.3 | Todos los workspaces |

> **Nota sobre Hardhat 3**: usa `node:test` nativamente, NO Chai/Mocha.

> **Nota sobre viem**: alineado a `2.55.0` en todos los workspaces (frontend, worker, contracts).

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
│   └── shared/                   # Codigo compartido
│       ├── types.ts              # Tipos compartidos
│       ├── constants.ts          # Addresses, tiers, config
│       └── abis/                 # ABIs generados de contratos
│
├── docs/                         # Documentacion
├── turbo.json                    # Turborepo config
└── package.json                  # Root workspace
```

## Dependencias por Workspace

### Root (monorepo)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `turbo` | ^2.10.4 | Orquestacion de builds |
| `@biomejs/biome` | ^2.5.3 | Linter + formatter (reemplaza ESLint + Prettier) |
| `typescript` | ~6.0.3 | Compartido en todos los workspaces |

### Contratos (`contracts/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `@openzeppelin/contracts` | ^5.6.1 | UUPS, ReentrancyGuard, SafeERC20, Ownable, Pausable |
| `hardhat` | ^3.9.1 | Compilacion, testing (`node:test`), deployment |
| `hardhat-deploy` | ^2.0.8 | **Requerido por Ronin** (NO usar `openzeppelin-upgrades`) |
| `rocketh` | ^0.19.8 | Deploy framework para Hardhat 3 |
| `@rocketh/deploy` | ^0.19.9 | Deploy utilities |
| `@rocketh/node` | ^0.19.8 | Local node para tests |
| `@rocketh/proxy` | ^0.19.15 | Soporte proxy UUPS |
| `@rocketh/signer` | ^0.19.4 | Firmado de transacciones |
| `@rocketh/viem` | ^0.19.4 | Integracion viem |
| `viem` | 2.55.0 | Interaccion blockchain |
| `dotenv` | ^17.4.2 | Variables de entorno |
| `typescript` | ~6.0.3 | Tipado |

> **Planificado**: `@roninchain/vrf` — Integracion VRF nativo de Ronin (VRFConsumer). Aun no instalado.

### Frontend (`apps/web/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| **Framework** | | |
| `next` | ^16.2.10 | Framework web |
| `react` / `react-dom` | ^19.2.7 | UI |
| `typescript` | ~6.0.3 | Tipado |
| **Styling y UI** | | |
| `tailwindcss` | 4.2.4 (pinned) | Estilos |
| `@tailwindcss/postcss` | ^4.3.2 | Integracion PostCSS |
| `tw-animate-css` | ^1.2.0 | Transiciones CSS para Tailwind |
| `radix-ui` | ^1.6.2 | Primitivos headless UI (base de shadcn/ui) |
| `class-variance-authority` | ^0.7.1 | Estilos por variantes (shadcn/ui) |
| `clsx` | ^2.1.0 | Class names condicionales (shadcn/ui) |
| `tailwind-merge` | ^3.6.0 | Deduplicacion de clases Tailwind (shadcn/ui) |
| `cmdk` | ^1.1.1 | Command palette |
| `@phosphor-icons/react` | ^2.1.0 | Iconos (Light weight). PROHIBIDO: Lucide, FontAwesome |
| **Animaciones** | | |
| `motion` | ^12.42.2 | Animaciones de juegos y transiciones (Framer Motion) |
| `gsap` | ^3.15.0 | Animaciones premium (landing pages, scroll) |
| `@gsap/react` | ^2.1.2 | Integracion GSAP + React |
| **Data y estado** | | |
| `@tanstack/react-query` | ^5.101.2 | Cache de queries |
| `@tanstack/react-query-devtools` | ^5.101.2 | DevTools para desarrollo |
| `@tanstack/react-table` | ^8.21.3 | Tablas de datos |
| `@tanstack/react-virtual` | ^3.14.5 | Listas virtualizadas |
| **Web3** | | |
| `wagmi` | ^2 | Web3 hooks (Ethereum) |
| `viem` | ^2.55.0 | Interaccion blockchain |
| `@sky-mavis/tanto-widget` | ^0.0.5 | Wallet connection (Ronin) |
| **Juegos** | | |
| `chess.js` | ^1.4.0 | Motor de ajedrez (validacion, estado) |
| `react-chessboard` | ^5.10.0 | Componente visual de tablero |
| **Observabilidad** | | |
| `@sentry/nextjs` | ^10.46.0 | Error tracking y monitoring |
| `@vercel/analytics` | ^2.0.1 | Web analytics |
| `@vercel/speed-insights` | ^2.0.0 | Performance monitoring |
| **PWA** | | |
| `serwist` | ^9.5.11 | Service Worker runtime |
| `@serwist/next` | ^9.5.11 | Integracion Serwist + Next.js |
| **Tooling** | | |
| `babel-plugin-react-compiler` | ^1.0.0 | React Compiler (auto-memorizacion) |
| `@next/bundle-analyzer` | ^16.2.10 | Analisis de bundle |
| `agentation` | ^3.0.1 | Toolbar de feedback visual/anotaciones |
| **Testing** | | |
| `vitest` | 4.1.10 | Test runner |
| `@testing-library/react` | ^16.3.2 | Testing de componentes React |
| `@testing-library/jest-dom` | ^6.9.1 | Matchers de DOM |
| `@testing-library/user-event` | ^14.6.1 | Simulacion de interacciones |
| `jsdom` | ^29.1.1 | DOM virtual para tests |
| `@vitejs/plugin-react` | ^6.0.3 | Plugin Vite para React |
| `vite-tsconfig-paths` | ^6.1.1 | Resolucion de paths en tests |

### Backend Worker (`apps/worker/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `ws` | ^8.21.0 | WebSocket server |
| `viem` | ^2.55.0 | Interaccion con contratos |
| `ioredis` | ^5.11.1 | Cliente Redis (queues, sessions, rate limiting) |
| `dotenv` | ^17.4.2 | Variables de entorno |
| `@types/ws` | ^8.5.0 | Tipos para ws |
| `tsx` | ^4.23.0 | Ejecucion TypeScript en desarrollo |
| `vitest` | ^4.1.10 | Testing (`--pool=forks`) |
| `typescript` | ~6.0.3 | Tipado |

### Shared (`packages/shared/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `typescript` | ~6.0.3 | Tipos compartidos entre frontend, backend y contratos |
> Solo tipos, constantes y validacion transversal. Sin dependencias de runtime.

## Tipografia

- **Titulos/Display**: Outfit
- **Cuerpo**: Geist Sans
- **Monospace** (datos, stats, addresses): Geist Mono

## Next.js 16.2 Features relevantes

- **87% faster `next dev`** / **25-60% faster SSR** — startup y deserializacion RSC optimizada
- **`unstable_retry()` en error.tsx** — re-fetch RSC data on retry (preferir sobre `reset()`)
- **`transitionTypes` en `<Link>`** — View Transitions para navegacion fluida
- **Server Function logging** — logs automaticos de Server Actions en dev
- **Browser error forwarding** — errores del browser en terminal (`logging.browserToTerminal`)
- **SRI support** — Subresource Integrity para CSP sin renderizado dinamico forzado
- **`output: 'standalone'`** — requerido para deploy containerizado (Coolify/Docker)
- **Lock file `.next/dev/lock`** — previene doble dev server
- **`unstable_catchError()`** — error boundaries a nivel de componente (experimental)
