# CryptoDuels — Stack Tecnologico

> Currency: verified against codebase 2026-10-05 (dependency versions read from each `package.json`).

## Por Capa

| Capa | Tecnologia | Version | Proposito |
|------|------------|---------|-----------|
| **Blockchain** | Ronin (EVM, chain ID 2020) | — | Red principal |
| **Smart Contracts** | Solidity 0.8.38 (EVM target `prague`) + Hardhat | ^3.16.0 | Logica on-chain. Bump desde 0.8.28 el 2026-10-25 por SOL-2026-7 y para fijar el EVM medido — ver ADR-0028 |
| **Upgradeable** | OpenZeppelin UUPS Proxy | — | Contratos actualizables |
| **VRF** | Ronin VRF nativo | — | Aleatoriedad verificable |
| **USDC** | CCIP Bridged (`0x0b70...8adc`) | — | Moneda de juego |
| **Frontend** | Next.js (App Router) | ^16.3.8 | Aplicacion web |
| **UI** | Tailwind CSS + shadcn/ui | 4.2.4 (pinned) | Componentes y estilos |
| **Animaciones** | motion + tw-animate-css | ^13.2.0 / ^1.2.0 | Animaciones de juegos y transiciones CSS |
| **Animaciones (landing)** | GSAP + @gsap/react | ^3.15.0 / ^2.1.2 | Scroll animations, landing page |
| **Wallet** | `@sky-mavis/tanto-widget` | ^0.0.5 | Conexión de wallet (Ronin Wallet, WalletConnect, EIP-6963). **Sin keyless**: ADR-0027 |
| **Web3** | Wagmi v2 + viem | ^2.56.3 | Interaccion blockchain |
| **Backend** | Node.js worker | — | Matchmaking server |
| **WebSockets** | ws (Node.js) | ^8.21.3 | Comunicacion tiempo real |
| **Auth** | SIWE (EIP-4361) | viem/siwe + `jose` ^6 | Verificacion server-side (EOA + EIP-1271) y JWT |
| **Hosting Frontend** | Vercel | — | Deploy y CDN |
| **Hosting Backend** | Railway | — | Worker persistente |
| **Testing (contratos)** | Hardhat 3 (`node:test` nativo) | ^3.16.0 | Tests de contratos |
| **Testing (frontend/worker)** | Vitest 4.1+ | ^4.1.11 | Tests unitarios |
| **Testnet** | Ronin Saigon (202601) | — | Desarrollo y QA |
| **Verificacion** | Ronin Sourcify | — | Verificar contratos |
| **Monorepo** | Turborepo + pnpm | ^2.10.11 (pnpm 12.1.0) | Orquestacion de builds |
| **Linter/Formatter** | Biome (+ ESLint en `apps/web` para `next lint`) | ^2.5.13 | Biome raiz; web conserva eslint-config-next para su script `lint` |
| **Lenguaje** | TypeScript | ~6.0.3 | Todos los workspaces |

> **Discrepancias de versión conocidas (2026-10-25).** Esta tabla y la tabla de dependencias de abajo no coinciden entre sí ni con `package.json`: pnpm figura como 12.1.0 (real: 12.5.1), Next.js como ^16.3.8 en la tabla superior y ^16.3.5 en dependencias (real: ^16.3.8), Vitest como 4.1.11 (real: ^5.0.1), Hardhat como ^3.16.0 (real: ^3.17.0), y se listan a la vez `hardhat-deploy` y `rocketh` cuando el pipeline real usa `rocketh`. El stack se reconcilia en una tarea aparte; hasta entonces, la verdad es `package.json`, no este documento.

> **Nota sobre Hardhat 3**: usa `node:test` nativamente, NO Chai/Mocha.

> **Nota sobre viem**: alineado a `2.56.3` en todos los workspaces (frontend, worker, contracts).

## Estructura del Monorepo

```
cryptoduels/
├── contracts/                    # Smart contracts (Hardhat project)
│   ├── contracts/                # CryptoDuelsVault.sol, GameResolver.sol, test/
│   ├── deploy/  scripts/  test/  foundry/
│   ├── hardhat.config.ts
│   └── package.json
│
├── apps/
│   ├── web/                      # Next.js frontend
│   │   ├── app/                  # App Router (layout, pages, api routes)
│   │   ├── src/                  # Dominio-first: auth, contracts, design, duels,
│   │   │                         #   games, history, landing, lobby, matchmaking,
│   │   │                         #   practice, security, shared, wallet, ws
│   │   ├── e2e/                  # Playwright
│   │   └── package.json
│   │
│   └── worker/                   # Backend matchmaking (WS + HTTP, mismo puerto)
│       ├── src/                  # bootstrap.ts, config.ts, logger.ts + dominios:
│       │                         #   auth, concurrency, duels, errors, events, games,
│       │                         #   health, infra, matchmaking, operator, redis, ws
│       └── package.json
│
├── packages/
│   └── shared/                   # @cryptoduels/shared
│       └── src/                  # types, constants, schemas, validation, games,
│                                 #   lib, testing (entry: src/index.ts)
│
├── .pi/                           # Skills e comandos de prompt
├── docs/                         # Documentacion
├── openspec/                     # Change specs (SDD)
├── turbo.json                    # Turborepo config
└── package.json                  # Root workspace
```

## Dependencias por Workspace

### Root (monorepo)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `turbo` | ^2.10.11 | Orquestacion de builds |
| `@biomejs/biome` | ^2.5.13 | Linter + formatter (reemplaza ESLint + Prettier) |
| `@commitlint/cli` + `config-conventional` | ^21.2.2 | Gate de Conventional Commits (hook commit-msg) |
| `simple-git-hooks` | ^2.14.0 | Hooks locales (pre-commit, pre-push, commit-msg, post-merge) |
| `@cucumber/cucumber` | ^13.2.1 | Runner BDD (`pnpm test:bdd`) |
| `jscpd` | 5.4.0 | Gate DRY (`pnpm test:dry`) + dead-code (`pnpm check:dead-code`) + clones semánticos (`pnpm check:semantic`, opt-in) |
| `typescript` | ~6.0.3 | Compartido en todos los workspaces |
| `pnpm` (packageManager) | 12.1.0 | Gestor de paquetes |

### Contratos (`contracts/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `@openzeppelin/contracts` | ^5.7.0 | UUPS, ReentrancyGuard, SafeERC20, AccessControl, Pausable |
| `@openzeppelin/contracts-upgradeable` | ^5.7.0 | Variantes upgradeable |
| `hardhat` | ^3.16.0 | Compilacion, testing (`node:test`), deployment |
| `@nomicfoundation/hardhat-node-test-runner` | ^3.1.0 | Runner node:test para Hardhat 3 |
| `@nomicfoundation/hardhat-viem` | ^3.0.9 | Clientes viem tipados |
| `hardhat-deploy` | ^2.0.26 | **Requerido por Ronin** (NO usar `openzeppelin-upgrades`) |
| `rocketh` | ^0.21.0 | Deploy framework para Hardhat 3 |
| `@rocketh/deploy` | ^0.19.21 | Deploy utilities |
| `@rocketh/node` | ^0.21.0 | Local node para tests |
| `@rocketh/proxy` | ^0.19.28 | Soporte proxy UUPS |
| `@rocketh/signer` | ^0.19.15 | Firmado de transacciones |
| `@rocketh/viem` | ^0.19.15 | Integracion viem |
| `viem` | 2.56.3 | Interaccion blockchain |
| `fast-check` | ^4.10.0 | Property-based testing |
| `dotenv` | ^18.0.0 | Variables de entorno |
| `typescript` | ~6.0.3 | Tipado |

> **Nota VRF**: `@roninchain/vrf` sigue sin instalarse como paquete — la integracion es
> on-chain contra el coordinator de Ronin (`VRFConsumer` en `CryptoDuelsVault.sol`).

### Frontend (`apps/web/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| **Framework** | | |
| `next` | ^16.3.5 | Framework web |
| `react` / `react-dom` | ^19.3.0 | UI |
| `typescript` | ~6.0.3 | Tipado |
| **Styling y UI** | | |
| `tailwindcss` | 4.2.4 (pinned) | Estilos |
| `@tailwindcss/postcss` | ^4.3.3 | Integracion PostCSS |
| `tw-animate-css` | ^1.2.0 | Transiciones CSS para Tailwind |
| `radix-ui` | ^1.6.7 | Primitivos headless UI (base de shadcn/ui) |
| `class-variance-authority` | ^0.7.1 | Estilos por variantes (shadcn/ui) |
| `clsx` | ^2.1.0 | Class names condicionales (shadcn/ui) |
| `tailwind-merge` | ^3.7.0 | Deduplicacion de clases Tailwind (shadcn/ui) |
| `cmdk` | ^1.1.1 | Command palette |
| `@phosphor-icons/react` | ^2.1.0 | Iconos (Light weight). PROHIBIDO: Lucide, FontAwesome |
| **Animaciones** | | |
| `motion` | ^13.2.0 | Animaciones de juegos y transiciones |
| `gsap` | ^3.15.0 | Animaciones premium (landing pages, scroll) |
| `@gsap/react` | ^2.1.2 | Integracion GSAP + React |
| **Data y estado** | | |
| `@tanstack/react-query` | ^5.101.4 | Cache de queries |
| `@tanstack/react-query-devtools` | ^5.101.4 | DevTools para desarrollo |
| `@tanstack/react-table` | ^9.2.4 | Tablas de datos |
| `@tanstack/react-virtual` | ^3.14.12 | Listas virtualizadas |
| **Web3** | | |
| `wagmi` | ^2 | Web3 hooks (Ethereum) |
| `viem` | ^2.56.3 | Interaccion blockchain |
| `@sky-mavis/tanto-widget` | ^0.0.5 | Wallet connection (Ronin). Keyless retirado con Waypoint: ADR-0027 |
| **UI feedback** | | |
| `sileo` | ^0.1.5 | Toasts (NO sonner) |
| **Juegos** | | |
| `chess.js` | ^1.4.0 | Motor de ajedrez (validacion, estado) |
| `react-chessboard` | ^5.12.1 | Componente visual de tablero |
| **Observabilidad** | | |
| `@vercel/analytics` | ^2.0.1 | Web analytics |
| `@vercel/speed-insights` | ^2.0.0 | Performance monitoring |
| **PWA** | | |
| `serwist` + `@serwist/next` | ^9.5.12 | Service Worker runtime |
| **Tooling** | | |
| `babel-plugin-react-compiler` | ^1.0.0 | React Compiler (auto-memorizacion) |
| `@next/bundle-analyzer` | ^16.3.5 | Analisis de bundle |
| `agentation` | ^3.0.1 | Toolbar de feedback visual/anotaciones |
| **Testing** (dev) | | |
| `vitest` | 4.1.11 | Test runner |
| `@testing-library/react` | ^16.3.3 | Testing de componentes React |
| `@testing-library/jest-dom` | ^7.0.1 | Matchers de DOM |
| `@testing-library/user-event` | ^14.6.7 | Simulacion de interacciones |
| `jsdom` | ^30.0.1 | DOM virtual para tests |
| `@vitejs/plugin-react` | ^6.1.1 | Plugin Vite para React |
| `@playwright/test` + `@axe-core/playwright` | ^1.63.0 / ^4.13.0 | E2E + accesibilidad |
| `@stryker-mutator/core` + `vitest-runner` | ^10.0.0 | Mutation testing |
| `fast-check` | ^4.10.0 | Property-based testing |

> **No planificado**: error tracking externo (Sentry y similares) fue descartado por decision del director (2026-09-20). La observabilidad de errores se cubre con logs estructurados (wide events) y alertas sobre metricas — ver skill `monitoring-observability`.

### Backend Worker (`apps/worker/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `ws` | ^8.21.3 | WebSocket server |
| `ioredis` | ^6.0.0 | Cliente Redis (queues, sessions, rate limiting) |
| `viem` | ^2.56.3 | Interaccion con contratos + verificacion SIWE (`viem/siwe`) |
| `jose` | ^6.2.12 | Validación JWT. **Waypoint retirado (2026-10-16)**: `auth/waypoint.ts` valida contra un backend apagado y debe retirarse (ADR-0027). `jose` sigue en uso para JWT de sesión |
| `zod` | ^4.6 | Validacion de mensajes/fronteras |
| `p-limit` | ^7.3.2 | Concurrencia acotada |
| `pino` | ^10.3.1 | Logger JSON estructurado (redaccion de dos capas en boundary) |
| `effect` | 4.0.0-rc.115 | Resiliencia RPC/operator (pin exacto, ADR-0009) |
| `chess.js` | ^1.4.0 | Motor de ajedrez server-side |
| `dotenv` | ^18.0.0 | Variables de entorno |
| `tsx` | ^4.23.13 | Ejecucion TypeScript en desarrollo |
| `tsup` | ^8.5.1 | Bundling de produccion |
| `vitest` | ^4.1.11 | Testing (`--pool=forks`) |
| `@types/ws` | ^8.5.0 | Tipos para ws |
| `typescript` | ~6.0.3 | Tipado |

### Shared (`packages/shared/`)

| Paquete | Version | Proposito |
|---------|---------|-----------|
| `zod` | ^4.6 | Validacion transversal (schemas exportados) |
| `viem` | ^2.56.3 | Tipos de cadena/direccion en constantes y schemas |
| `xstate` | ^5.33.0 | Definiciones de maquinas de estado compartidas |
| `nanoid` | 6.0.1 | Identificadores (schemas) |
| `ulidx` | ^2.4.1 | IDs ordenables por tiempo |
| `typescript` | ~6.0.3 | Tipos compartidos entre frontend, backend y contratos |

> Solo tipos, constantes y validacion transversal — las dependencias de runtime
> existen exclusivamente para soportar esas funciones (zod, viem tipos, xstate
> como definiciones de dominio). Logica de negocio: prohibida aqui.

## Tipografia

- **Titulos/Display**: Outfit
- **Cuerpo**: Geist Sans
- **Monospace** (datos, stats, addresses): Geist Mono

## Next.js 16.x Features relevantes (instalado: ^16.3.5)

- **87% faster `next dev`** / **25-60% faster SSR** — startup y deserializacion RSC optimizada
- **`unstable_retry()` en error.tsx** — re-fetch RSC data on retry (preferir sobre `reset()`)
- **`transitionTypes` en `<Link>`** — View Transitions para navegacion fluida
- **Server Function logging** — logs automaticos de Server Actions en dev
- **Browser error forwarding** — errores del browser en terminal (`logging.browserToTerminal`)
- **SRI support** — Subresource Integrity para CSP sin renderizado dinamico forzado
- **`output: 'standalone'`** — requerido para deploy containerizado (Coolify/Docker)
- **Lock file `.next/dev/lock`** — previene doble dev server
- **`unstable_catchError()`** — error boundaries a nivel de componente (experimental)
