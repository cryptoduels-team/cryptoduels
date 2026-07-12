# CryptoDuels — Stack Tecnologico

## Por Capa

| Capa | Tecnologia | Version | Proposito |
|------|------------|---------|-----------|
| **Blockchain** | Ronin (EVM, chain ID 2020) | — | Red principal |
| **Smart Contracts** | Solidity 0.8.28 + Hardhat | ^3.0.0 | Logica on-chain |
| **Upgradeable** | OpenZeppelin UUPS Proxy | — | Contratos actualizables |
| **VRF** | Ronin VRF nativo | — | Aleatoriedad verificable |
| **USDC** | CCIP Bridged (`0x0b70...8adc`) | — | Moneda de juego |
| **Frontend** | Next.js (App Router) | ^16.2.0 | Aplicacion web |
| **UI** | Tailwind CSS + shadcn/ui | 4.2.2 (pinned) | Componentes y estilos |
| **Animaciones** | Framer Motion + tw-animate-css | ^12.38.0 / ^1.2.0 | Animaciones de juegos y transiciones CSS |
| **Animaciones (landing)** | GSAP + @gsap/react | ^3.14.2 / ^2.1.2 | Scroll animations, landing page |
| **Wallet** | `@sky-mavis/tanto-widget` *(planificado)* | — | Conexion Ronin Wallet |
| **Web3** | Wagmi v2 + viem *(Wagmi planificado)* | viem 2.21.0 (worker) / 2.47.5 (contracts) | Interaccion blockchain |
| **Backend** | Node.js worker | — | Matchmaking server |
| **WebSockets** | ws (Node.js) | ^8.18.0 | Comunicacion tiempo real |
| **Auth** | SIWE (EIP-4361) | 3.0.0 | Sign-In with Ethereum |
| **Hosting Frontend** | Vercel | — | Deploy y CDN |
| **Hosting Backend** | Railway | — | Worker persistente |
| **Testing (contratos)** | Hardhat 3 (`node:test` nativo) | ^3.0.0 | Tests de contratos |
| **Testing (frontend)** | Vitest + Testing Library | 4.1.2 | Tests unitarios del frontend |
| **Testing (worker)** | Vitest 4.1+ | ^4.1.0 | Tests unitarios del backend worker |
| **Testnet** | Ronin Saigon (202601) | — | Desarrollo y QA |
| **Verificacion** | Ronin Sourcify | — | Verificar contratos |
| **Monorepo** | Turborepo | ^2.5.0 | Orquestacion de builds |
| **Linter/Formatter** | Biome | ^2.4.8 | Reemplaza ESLint + Prettier |
| **Lenguaje** | TypeScript | ~6.0.0 | Todos los workspaces |

> **Nota sobre Hardhat 3**: usa `node:test` nativamente, NO Chai/Mocha.

> **Nota sobre viem**: hay inconsistencia de versiones entre worker (`2.21.0` pinned) y contracts (`2.47.5`). Pendiente alinear.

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
├── package.json                  # Root workspace
└── AGENTS.md                     # Instrucciones para IA
```

## Dependencias por Workspace

### Root (monorepo)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `turbo` | ^2.5.0 | Orquestacion de builds |
| `@biomejs/biome` | ^2.4.8 | Linter + formatter (reemplaza ESLint + Prettier) |
| `typescript` | ~6.0.0 | Compartido en todos los workspaces |

### Contratos (`contracts/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `@openzeppelin/contracts` | ^5.1.0 | UUPS, ReentrancyGuard, SafeERC20, Ownable, Pausable |
| `hardhat` | ^3.0.0 | Compilacion, testing (`node:test`), deployment |
| `hardhat-deploy` | ^2.0.3 | **Requerido por Ronin** (NO usar `openzeppelin-upgrades`) |
| `rocketh` | ^0.19.3 | Deploy framework para Hardhat 3 |
| `@rocketh/deploy` | ^0.19.1 | Deploy utilities |
| `@rocketh/node` | ^0.19.3 | Local node para tests |
| `@rocketh/proxy` | ^0.19.5 | Soporte proxy UUPS |
| `@rocketh/signer` | ^0.19.0 | Firmado de transacciones |
| `@rocketh/viem` | ^0.19.0 | Integracion viem |
| `viem` | 2.47.5 | Interaccion blockchain |
| `dotenv` | ^17.0.0 | Variables de entorno |
| `typescript` | ~6.0.0 | Tipado |

> **Planificado**: `@roninchain/vrf` — Integracion VRF nativo de Ronin (VRFConsumer). Aun no instalado.

### Frontend (`apps/web/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| **Framework** | | |
| `next` | ^16.2.0 | Framework web |
| `react` / `react-dom` | ^19.0.0 | UI |
| `typescript` | ~6.0.0 | Tipado |
| **Styling y UI** | | |
| `tailwindcss` | 4.2.2 (pinned) | Estilos |
| `@tailwindcss/postcss` | ^4.2.0 | Integracion PostCSS |
| `tw-animate-css` | ^1.2.0 | Transiciones CSS para Tailwind |
| `radix-ui` | ^1.4.3 | Primitivos headless UI (base de shadcn/ui) |
| `class-variance-authority` | ^0.7.1 | Estilos por variantes (shadcn/ui) |
| `clsx` | ^2.1.0 | Class names condicionales (shadcn/ui) |
| `tailwind-merge` | ^3.0.0 | Deduplicacion de clases Tailwind (shadcn/ui) |
| `cmdk` | ^1.1.1 | Command palette |
| `@phosphor-icons/react` | ^2.1.0 | Iconos (Light weight). PROHIBIDO: Lucide, FontAwesome |
| **Animaciones** | | |
| `framer-motion` | ^12.38.0 | Animaciones de juegos y transiciones |
| `gsap` | ^3.14.2 | Animaciones premium (landing pages, scroll) |
| `@gsap/react` | ^2.1.2 | Integracion GSAP + React |
| **Data y estado** | | |
| `@tanstack/react-query` | ^5.95.2 | Cache de queries |
| `@tanstack/react-query-devtools` | ^5.95.2 | DevTools para desarrollo |
| `@tanstack/react-table` | ^8.21.3 | Tablas de datos |
| `@tanstack/react-virtual` | ^3.13.23 | Listas virtualizadas |
| **Juegos** | | |
| `chess.js` | ^1.4.0 | Motor de ajedrez (validacion, estado) |
| `react-chessboard` | ^5.10.0 | Componente visual de tablero |
| **Observabilidad** | | |
| `@sentry/nextjs` | ^10.46.0 | Error tracking y monitoring |
| `@vercel/analytics` | ^2.0.1 | Web analytics |
| `@vercel/speed-insights` | ^2.0.0 | Performance monitoring |
| **PWA** | | |
| `serwist` | ^9.5.7 | Service Worker runtime |
| `@serwist/next` | ^9.5.7 | Integracion Serwist + Next.js |
| **Tooling** | | |
| `babel-plugin-react-compiler` | ^1.0.0 | React Compiler (auto-memorizacion) |
| `@next/bundle-analyzer` | ^16.2.1 | Analisis de bundle |
| `agentation` | ^3.0.1 | Toolbar de feedback visual/anotaciones |
| **Testing** | | |
| `vitest` | 4.1.2 | Test runner |
| `@testing-library/react` | ^16.3.2 | Testing de componentes React |
| `@testing-library/jest-dom` | ^6.9.1 | Matchers de DOM |
| `@testing-library/user-event` | ^14.6.1 | Simulacion de interacciones |
| `jsdom` | ^29.0.1 | DOM virtual para tests |
| `@vitejs/plugin-react` | ^6.0.1 | Plugin Vite para React |
| `vite-tsconfig-paths` | ^6.1.1 | Resolucion de paths en tests |

> **Planificado**: `@sky-mavis/tanto-widget` — Wallet connection (Wagmi v2 + viem). Aun no instalado.
> **Planificado**: `wagmi` v2 — Web3 hooks. Aun no instalado.

### Backend Worker (`apps/worker/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `ws` | ^8.18.0 | WebSocket server |
| `viem` | 2.21.0 | Interaccion con contratos |
| `siwe` | 3.0.0 | Sign-In with Ethereum (EIP-4361) |
| `ioredis` | ^5.4.0 | Cliente Redis (queues, sessions, rate limiting) |
| `dotenv` | ^17.0.0 | Variables de entorno |
| `@types/ws` | ^8.5.0 | Tipos para ws |
| `tsx` | ^4.19.0 | Ejecucion TypeScript en desarrollo |
| `vitest` | ^4.1.0 | Testing (`--pool=forks`) |
| `typescript` | ~6.0.0 | Tipado |

### Shared (`packages/shared/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `typescript` | ~6.0.0 | Tipos compartidos entre frontend, backend y contratos |

> Solo tipos, constantes y validacion transversal. Sin dependencias de runtime.

## Tipografia

- **Titulos/Display**: Outfit
- **Cuerpo**: Geist Sans
- **Monospace** (datos, stats, addresses): Geist Mono

## Next.js 16.2 Features relevantes

- **87% faster `next dev`** — startup significativamente mas rapido
- **25-60% faster SSR** — deserializacion RSC optimizada
- **`unstable_retry()` en error.tsx** — re-fetch RSC data on retry (preferir sobre `reset()`)
- **`transitionTypes` en `<Link>`** — View Transitions para navegacion fluida
- **Server Function logging** — logs automaticos de Server Actions en dev
- **Browser error forwarding** — errores del browser en terminal (`logging.browserToTerminal`)
- **SRI support** — Subresource Integrity para CSP sin renderizado dinamico forzado
- **`output: 'standalone'`** — requerido para deploy containerizado (Coolify/Docker)
- **Lock file `.next/dev/lock`** — previene doble dev server
- **`unstable_catchError()`** — error boundaries a nivel de componente (experimental)
