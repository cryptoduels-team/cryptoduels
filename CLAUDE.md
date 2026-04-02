# CLAUDE.md

Este archivo proporciona contexto a Claude Code para trabajar con el código de este repositorio.

## Resumen del Proyecto

**CryptoDuels** es una plataforma de duelos 1v1 P2P en la blockchain Ronin. Juegos instantáneos (Cara o Cruz, Dados, Higher/Lower) con USDC. Facilitador P2P, NO casino — NUNCA "bet/gamble/wager", SIEMPRE "duel/challenge/entry fee/prize pool".

**Flujo:** Conectar wallet → Depositar USDC → Seleccionar juego+tier → Matchmaking → VRF resuelve → Ganador acreditado → Retirar.

**Estado**: Pre-implementación. Documentación completa en `docs/`. **Equipo**: 1 dev + IA

## Stack Tecnológico

- **Blockchain:** Ronin (EVM, Chain ID 2020, EIP-1559 activo)
- **Smart Contracts:** Solidity 0.8.28, Hardhat 3, `hardhat-deploy`, OpenZeppelin UUPS, viem 2.47.5
- **VRF:** Ronin VRF nativo (pago directo `msg.value`, NO subscriptions)
- **USDC:** CCIP Bridged (`0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`, 6 decimales)
- **Frontend:** Next.js 16.2 (App Router), TypeScript ~6.0, Tailwind CSS 4.2.2 + shadcn/ui + tw-animate-css, React 19
- **Animaciones:** GSAP 3.14 (landing/scroll) + Framer Motion 12 (game UI)
- **Wallet:** `@sky-mavis/tanto-widget` + Wagmi v2 + viem *(planificado — no instalado aún)*
- **Backend:** Node.js worker, `ws` (NO Socket.IO), auth SIWE (EIP-4361), viem 2.21.0, ioredis
- **Hosting:** Vercel (frontend), Railway (backend worker)
- **Testing:** Hardhat 3 + `node:test` (contratos), Vitest 4.1+ (worker + frontend) — **Testnet:** Saigon (202601)
- **Linter:** Biome 2.4 (reemplaza ESLint + Prettier)
- **PWA:** Serwist 9.5 (service worker, offline)
- **Error Tracking:** Sentry (`@sentry/nextjs` 10.46)
- **Analytics:** Vercel Analytics + Speed Insights
- **Games:** chess.js 1.4 + react-chessboard 5.10
- **React Compiler:** `babel-plugin-react-compiler` 1.0
- **Monorepo:** Turborepo, pnpm 9.15

## Modelo por Tarea

| Tarea | Modelo | Por qué |
|-------|--------|---------|
| Code review, refactoring | Sonnet | Rápido, preciso para patrones |
| Feature implementation | Sonnet | Balance velocidad/calidad |
| Arquitectura, diseño sistema | Opus | Razonamiento profundo |
| Security audit, edge cases | Opus | Análisis exhaustivo |
| Debugging complejo | Opus | Tracing multi-capa |
| Tests, scripts utilitarios | Sonnet | Velocidad, patterns claros |

**NEVER Haiku** — no se usa en este proyecto para ninguna tarea.

## Comandos

```bash
# Contratos
cd contracts && npx hardhat compile
cd contracts && npx hardhat test
cd contracts && npx hardhat test test/archivo-especifico.ts
cd contracts && npx hardhat deploy --network saigon
cd contracts && npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon

# Frontend
cd apps/web && pnpm run dev
cd apps/web && pnpm run build

# Backend
cd apps/worker && pnpm run dev
cd apps/worker && pnpm run build

# Worker tests
cd apps/worker && npx vitest
cd apps/worker && npx vitest run          # CI mode (no watch)
cd apps/worker && npx vitest --reporter=agent  # Reduced output for AI

# Monorepo (raíz)
npx turbo run build
npx turbo run test
```

## Arquitectura (screaming architecture)

Tres capas: **Smart Contracts** (`contracts/`) → **Backend Worker** (`apps/worker/`) → **Frontend** (`apps/web/`). Shared en `packages/shared/`.

- **On-chain**: Fondos, VRF, resolución, fees. **Off-chain**: Matchmaking, WebSocket, UX.
- Jugadores depositan 1 vez, juegan N duelos sin firmar (operator envía `createDuel`), retiran on-chain.
- Estructura por **dominio de negocio** (Screaming Architecture), NO por capa técnica. Detalle en `docs/ARCHITECTURE.md`.

## Variables de Entorno

### `apps/web/` (Vercel)

| Variable | Descripción |
|----------|-------------|
| `NEXT_PUBLIC_WS_URL` | URL WebSocket del worker (`wss://ws.cryptoduels.gg`) |
| `NEXT_PUBLIC_CHAIN_ID` | `2020` (mainnet) / `202601` (Saigon) |
| `NEXT_PUBLIC_USDC_ADDRESS` | Dirección USDC según red |
| `NEXT_PUBLIC_VAULT_ADDRESS` | Dirección del Vault según red |
| `SENTRY_DSN` | Sentry error tracking |

### `apps/worker/` (Railway)

| Variable | Descripción |
|----------|-------------|
| `RONIN_RPC_URL` | RPC endpoint (HTTP) |
| `RONIN_WS_URL` | RPC endpoint (WebSocket, requiere API key) |
| `OPERATOR_PRIVATE_KEY` | Clave privada del operator (sealed) |
| `VAULT_ADDRESS` | Dirección del contrato Vault |
| `USDC_ADDRESS` | Dirección USDC |
| `VRF_ADDRESS` | Dirección VRF |
| `SENTRY_DSN` | Sentry error tracking |

### `contracts/`

| Variable | Descripción |
|----------|-------------|
| `DEPLOYER_PRIVATE_KEY` | Clave privada para deploy |
| `SAIGON_RPC_URL` | RPC testnet Saigon |
| `MAINNET_RPC_URL` | RPC mainnet Ronin |

## Gotchas de Ronin (CRÍTICO)

1. **Solo UUPS** — TransparentProxy + OZ v5 ROTO en Ronin
2. **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` (ProxyAdmin no whitelisted)
3. **VRF NO subscription** — `msg.value` directo. Override `_fulfillRandomSeed(bytes32, uint256)` (internal)
4. **EIP-1559 activo** — Floor 20 gwei + basefee. NEVER hardcodear gas
5. **No `selfdestruct`**, no `returnbomb`
6. **CREATE2 `0x4e59b...` blacklisted** — Usar `0x47211...`
7. **Sourcify** — URL con trailing slash: `.../server/`
8. **RPC limits** — HTTP: 100/s, 140k/día. WS: 10/s, 100 subs/día. Producción = provider dedicado
9. **WS requiere API key** — `X-API-Key` header

### Addresses

| Contrato | Mainnet | Testnet (Saigon) |
|----------|---------|------------------|
| **USDC** | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| **VRF** | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| **Chain ID** | 2020 | 202601 |

## Convenciones

### General

- Máximo 400 líneas por archivo. Código en **inglés**, UI en **español de España (norma RAE)**.
- **Sin title case** en español: solo mayúscula en la primera palabra de títulos/headings. "Cara o cruz", no "Cara o Cruz".
- **pnpm obligatorio** (`packageManager: pnpm@9.15.0`). NEVER `npm install` ni `yarn` — usar `pnpm add`, `pnpm install`, `pnpm run`.
- NUNCA carpetas genéricas `components/`, `services/`, `utils/` en la raíz — van dentro de su dominio.
- Bug fix: test que falle PRIMERO, luego corregir.
- Importación explícita, NEVER barrel imports. Importar desde archivo fuente directo.
- No adivinar rendimiento — medir primero, optimizar después.

### Smart Contracts (`contracts/`)

- Custom errors (no `require` strings). Checks-effects-interactions pattern.
- `initialize()` no constructor (UUPS proxy). Storage gaps en contratos base.
- Fees: `fee = (2 × entryAmount × feeBps) / 10000` sobre pot total.
- `withdraw()` y `cancelDuel()` NEVER se pausan.
- `inDuel` mapping obligatorio — NEVER dos duelos simultáneos por jugador.
- Verificar `duel.status == ACTIVE` en callback VRF (late callbacks).
- Emitir eventos para TODA operación que mueva fondos o cambie estado. Los eventos son la audit trail on-chain.

### Frontend (`apps/web/`)

- Server Components por defecto. `'use client'` solo cuando necesario.
- Verificar resultado vs evento on-chain. Exact approval USDC (no unlimited).
- `BigInt` → `string` en JSON serialization.
- Dominio-first: `duels/`, `games/`, `wallet/`, `lobby/`, `auth/` — cada uno autocontenido.
- App Router (`app/`) = route groups mínimos que importan de los dominios.
- Accesibilidad obligatoria: HTML semántico, ARIA roles, focus management.
- `min-h-[100dvh]` en vez de `h-screen` (fix iOS Safari viewport bug).
- React Compiler activo (`babel-plugin-react-compiler`). NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza automáticamente. Evitar patrones que rompan las Rules of React (mutación de estado, efectos en render).
- Icons: `@phosphor-icons/react` (Light). No Lucide, no FontAwesome.
- shadcn/ui customizado — nunca en estado default genérico.
- Tailwind CSS v4 pinned (`4.2.2`, NO `^`). NO actualizar sin validar breaking changes en tokens y `@theme` inline.
- Redirect URLs validadas contra allow-list. NEVER redirect a URLs externas sin validar.
- Cero hex literals en componentes. Todo color via token: `bg-background-subtle`, no `bg-[#131316]`. Si falta un token, crearlo en `globals.css` primero.

### Backend (`apps/worker/`)

- Auth SIWE (EIP-4361). Mutex por jugador para operaciones críticas.
- Nonce queue para operator transactions. Reconstruir estado de duelos al arrancar.
- WS + HTTP en el mismo `process.env.PORT`. Heartbeat ping/pong cada 30s.
- Graceful shutdown: `drainingSeconds = 30` para conexiones activas.
- Upload validation: verificar por content signature (magic bytes), NEVER por extensión de archivo.
- Log critico obligatorio para: deposits, withdrawals, duel creation/resolution, operator tx, fee collection. Formato structured (JSON) con `action`, `playerId`, `amount`, `txHash`, `timestamp`.
- Tests con Vitest 4.1+ (`vitest --pool=forks`). Alternativas evaluadas: Jest (más lento), Mocha (sin ESM nativo limpio). Pendiente validar: compatibilidad viem BigInt assertions + ws mocking + fake timers para heartbeat.

### Shared (`packages/shared/`)

- Solo tipos, constantes y validación transversal.
- NEVER lógica de negocio ni dependencias de runtime.
- Exportar tipos con `type` keyword explícito.

## Rules (auto-loaded)

Las instrucciones específicas por dominio pueden organizarse en `.claude/rules/` con `paths` frontmatter para cargar solo cuando se trabaja en archivos relevantes. Ejemplo:
- `.claude/rules/contracts.md` — paths: `contracts/**`
- `.claude/rules/frontend.md` — paths: `apps/web/**`
- `.claude/rules/worker.md` — paths: `apps/worker/**`

Los subdirectorios del monorepo también soportan su propio `CLAUDE.md` que se carga automáticamente al trabajar en ese directorio.

## Flujo de Git

- **NUNCA** trabajar en `main`. Rama por feature/fix. Conventional Commits obligatorio.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`
- Ramas: `feature/nombre`, `fix/nombre`, `refactor/nombre`, `chore/nombre`
- Review antes de merge: `/enterprise-review` o `/pr-review-toolkit:review-pr`

## Skills

### Meta-skills

| Acción | Comando |
|--------|---------|
| Tarea multi-archivo | `/enforce-skills <tarea>` |
| Investigar tema nuevo | `/learn <tema>` |
| Actualizar skill existente | `/update-skills <nombre>` |
| Verificar skills vs proyecto | `/verify-skills --group <grupo>` |
| Review PR enterprise | `/enterprise-review [PR]` |

### Skills de dominio CryptoDuels

| Dominio | Skill | Trigger |
|---------|-------|---------|
| Smart contracts Ronin | `solidity-ronin` | `.sol`, hardhat, deploy scripts |
| Security contratos | `defi-security` | audit, vulnerability, reentrancy |
| Testing contratos | `solidity-testing` | `.test.ts`, loadFixture, coverage |
| Deploy Ronin | `deploy-ronin` | deploy, Saigon, Sourcify |
| WebSocket protocol | `ws-protocol` | WebSocket, ws, matchmaking, SIWE |
| Frontend Web3 | `frontend-web3` | wallet, Wagmi, Tanto, USDC flow |
| Agregar juego | `add-game` | new game, GameResolver, game plugin |
| Deploy Railway | `railway-general-knowledge` | Railway, railway.toml, deploy worker |

### Skills de conocimiento

| Categoría | Skills |
|-----------|--------|
| **Testing** | `test-driven-development`, `testing-patterns`, `e2e-testing-patterns`, `verification-before-completion`, `react-component-testing` |
| **Debugging** | `systematic-debugging` |
| **TypeScript** | `typescript-expert`, `typescript-advanced-types` |
| **Next.js** | `next-best-practices`, `nextjs16-skills`, `nextjs-rate-limiting-protection` |
| **Data Fetching** | `tanstack-query`, `tanstack-table` |
| **UI/CSS** | `shadcn-ui`, `tailwind-v4-shadcn`, `web-design-guidelines`, `landing-page-patterns` |
| **Arquitectura** | `clean-architecture`, `clean-code`, `api-patterns`, `state-machine-patterns`, `error-handling-patterns` |
| **Patrones** | `idempotency-patterns`, `money-decimal-handling`, `logging-best-practices` |
| **DevOps/CI** | `deployment-strategies`, `github-actions-templates`, `secrets-management` |
| **Observabilidad** | `sentry`, `monitoring-observability`, `core-web-vitals`, `performance-load-testing` |
| **Seguridad** | `vulnerability-scanner` |

Detalle de auto-invocación en `AGENTS.md`.

## Documentación

| Archivo | Contenido |
|---------|-----------|
| `docs/SPEC.md` | **Spec maestra** — contratos, backend, frontend, economía |
| `docs/RONIN.md` | Ecosistema Ronin — addresses, VRF, SDKs, RPC, guidelines |
| `docs/SECURITY.md` | Invariantes, edge cases, checklist auditoría |
| `docs/ECONOMY.md` | Tiers fee (bps), distribución, costes |
| `docs/GAMES.md` | Specs juegos, plugins, seed→resultado |
| `docs/PHASES.md` | Checklist implementación (5 fases) |
| `docs/STACK.md` | Stack tecnológico, dependencias |
| `docs/ARCHITECTURE.md` | Diagrama componentes, modelo confianza |
| `docs/CONVENTIONS.md` | Convenciones vivas — restricciones, imports, a11y, PRs |
| `docs/COMPETITORS.md` | Estudio de mercado, competidores, ideas post-MVP |

**Leer el doc relevante ANTES de implementar.** Los docs son la fuente de verdad. Usar `@docs/SPEC.md`, `@docs/RONIN.md`, etc. para inline import cuando se necesite contexto completo.

## Entorno de Desarrollo

- Windows 11, Git Bash. Forward slashes en paths. Hooks en `.mjs` con `node script.mjs`
- Preferir Edit/Write sobre Bash para archivos. `gh` CLI para PRs
- CLI sobre MCP cuando ambos pueden hacer el trabajo

## Verificación de Runtime

- Tests ≠ runtime. Contratos: test + deploy Saigon manual. Backend: 2 clientes WS simultáneos
- Frontend: flujo completo connect→deposit→duel→withdraw
- Invariante: `sum(balances) + sum(escrows) == USDC.balanceOf(contract)`

## Foco en la Tarea

- Mantente enfocado en lo solicitado. NO ejecutes servidores sin pedir. NO resumas sin pedir
- Completa la tarea actual antes de sugerir siguientes pasos
- Problemas encontrados: documentar, NO corregir sin autorización
- Al cerrar sesión: SIEMPRE ejecutar protocolo de cierre Engram

## Reglas de Comportamiento

Derivadas de fricción real en sesiones anteriores:

| Regla | Contexto |
|-------|----------|
| Sesgo hacia acción | No pedir permiso para tareas obvias dentro del scope solicitado |
| Exhaustivo en primer intento | No entregar código parcial que requiera "ahora agrega X" |
| Verificar antes de afirmar | Grep/Read para confirmar patrones antes de decir "el proyecto usa X" |
| No resumir sin pedir | El usuario lee el diff — no repetir lo que se hizo |
| CLI sobre MCP | Preferir herramientas CLI cuando ambas opciones existen |
| No corregir sin pedir | Problemas encontrados → documentar, no arreglar sin autorización |
| Cerrar sesión con Engram | SIEMPRE ejecutar protocolo de cierre al finalizar |

## Checklist de Cierre

Antes de declarar una tarea completada:

1. Archivos modificados listados
2. Tests pasan (si aplica)
3. Sin warnings de TypeScript/Solidity
4. Commit con conventional commit message (si el usuario lo pide)
5. `mem_save` ejecutado para decisiones/descubrimientos
6. Sin TODOs ni placeholders en código entregado

## Idioma

Toda comunicación en **español**. Código e identificadores en inglés.
