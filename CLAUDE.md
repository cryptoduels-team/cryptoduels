# CLAUDE.md

## Resumen del Proyecto

**CryptoDuels** es una plataforma de duelos 1v1 P2P en la blockchain Ronin. Juegos instantaneos (Cara o Cruz, Dados, Higher/Lower) con USDC. Facilitador P2P, NO casino — NUNCA "bet/gamble/wager", SIEMPRE "duel/challenge/entry fee/prize pool".

**Flujo:** Conectar wallet -> Depositar USDC -> Seleccionar juego+tier -> Matchmaking -> VRF resuelve -> Ganador acreditado -> Retirar.

**Estado**: Pre-implementacion. Documentacion completa en `docs/`. **Equipo**: 1 dev + IA

## Stack Tecnologico

- **Blockchain:** Ronin (EVM, Chain ID 2020, EIP-1559), Solidity 0.8.28, Hardhat 3, `hardhat-deploy`, OpenZeppelin UUPS, viem 2.47.5
- **VRF:** Ronin VRF nativo (pago directo `msg.value`, NO subscriptions)
- **USDC:** CCIP Bridged (`0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`, 6 decimales)
- **Frontend:** Next.js 16.2 (App Router), TypeScript ~6.0, React 19, Tailwind CSS 4.2.2 + shadcn/ui, Framer Motion 12, GSAP 3.14
- **Wallet:** `@sky-mavis/tanto-widget` + Wagmi v2 + viem *(planificado)*
- **Backend:** Node.js worker, `ws` (NO Socket.IO), auth SIWE (EIP-4361), viem 2.21.0, ioredis
- **Hosting:** Vercel (frontend), Railway (backend worker)
- **Testing:** Hardhat 3 + `node:test` (contratos), Vitest 4.1+ (worker + frontend) — Testnet: Saigon (202601)
- **Tooling:** Biome 2.4 (linter), Serwist 9.5 (PWA), Sentry 10.46, React Compiler 1.0, Turborepo + pnpm 9.15
- **Games:** chess.js 1.4 + react-chessboard 5.10

## Modelo por Tarea

Opus para arquitectura/security/debugging. Sonnet para implementacion/review/tests. **NEVER Haiku.**

## Comandos

```bash
cd contracts && npx hardhat compile
cd contracts && npx hardhat test
cd contracts && npx hardhat test test/archivo-especifico.ts
cd contracts && npx hardhat deploy --network saigon
cd contracts && npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
cd apps/web && pnpm run dev
cd apps/web && pnpm run build
cd apps/worker && pnpm run dev
cd apps/worker && pnpm run build
cd apps/worker && npx vitest run
cd apps/worker && npx vitest --reporter=agent
```

## Arquitectura (screaming architecture)

Tres capas: **Smart Contracts** (`contracts/`) -> **Backend Worker** (`apps/worker/`) -> **Frontend** (`apps/web/`). Shared en `packages/shared/`.

- **On-chain**: Fondos, VRF, resolucion, fees. **Off-chain**: Matchmaking, WebSocket, UX.
- Jugadores depositan 1 vez, juegan N duelos sin firmar (operator envia `createDuel`), retiran on-chain.
- Estructura por **dominio de negocio** (Screaming Architecture), NO por capa tecnica. Detalle en `docs/ARCHITECTURE.md`.

## Gotchas de Ronin (CRITICO)

1. **Solo UUPS** — TransparentProxy + OZ v5 ROTO en Ronin
2. **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` (ProxyAdmin no whitelisted)
3. **VRF NO subscription** — `msg.value` directo. Override `_fulfillRandomSeed(bytes32, uint256)` (internal)
4. **EIP-1559 activo** — Floor 20 gwei + basefee. NEVER hardcodear gas
5. **No `selfdestruct`**, no `returnbomb`
6. **CREATE2 `0x4e59b...` blacklisted** — Usar `0x47211...`
7. **Sourcify** — URL con trailing slash: `.../server/`
8. **RPC limits** — HTTP: 100/s, 140k/dia. WS: 10/s, 100 subs/dia. Produccion = provider dedicado
9. **WS requiere API key** — `X-API-Key` header

## Convenciones

### General

- Maximo 400 lineas por archivo. Codigo en **ingles**, UI en **espanol de Espana (norma RAE)**.
- **Sin title case** en espanol: solo mayuscula en la primera palabra de titulos/headings. "Cara o cruz", no "Cara o Cruz".
- **pnpm obligatorio** (`packageManager: pnpm@9.15.0`). NEVER `npm install` ni `yarn` — usar `pnpm add`, `pnpm install`, `pnpm run`.
- NUNCA carpetas genericas `components/`, `services/`, `utils/` en la raiz — van dentro de su dominio.
- Bug fix: test que falle PRIMERO, luego corregir.
- Importacion explicita, NEVER barrel imports. Importar desde archivo fuente directo.
- No adivinar rendimiento — medir primero, optimizar despues.

### Smart Contracts (`contracts/`)

- Custom errors (no `require` strings). Checks-effects-interactions pattern.
- `initialize()` no constructor (UUPS proxy). Storage gaps en contratos base.
- Fees: `fee = (2 x entryAmount x feeBps) / 10000` sobre pot total.
- `withdraw()` y `cancelDuel()` NEVER se pausan.
- `inDuel` mapping obligatorio — NEVER dos duelos simultaneos por jugador.
- Verificar `duel.status == ACTIVE` en callback VRF (late callbacks).
- Emitir eventos para TODA operacion que mueva fondos o cambie estado. Los eventos son la audit trail on-chain.

### Frontend (`apps/web/`)

- Server Components por defecto. `'use client'` solo cuando necesario.
- Verificar resultado vs evento on-chain. Exact approval USDC (no unlimited).
- `BigInt` -> `string` en JSON serialization.
- Dominio-first: `duels/`, `games/`, `wallet/`, `lobby/`, `auth/` — cada uno autocontenido.
- App Router (`app/`) = route groups minimos que importan de los dominios.
- Accesibilidad obligatoria: HTML semantico, ARIA roles, focus management.
- `min-h-[100dvh]` en vez de `h-screen` (fix iOS Safari viewport bug).
- React Compiler activo (`babel-plugin-react-compiler`). NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza automaticamente. Evitar patrones que rompan las Rules of React (mutacion de estado, efectos en render).
- Icons: `@phosphor-icons/react` (Light). No Lucide, no FontAwesome.
- shadcn/ui customizado — nunca en estado default generico.
- Tailwind CSS v4 pinned (`4.2.2`, NO `^`). NO actualizar sin validar breaking changes en tokens y `@theme` inline.
- Redirect URLs validadas contra allow-list. NEVER redirect a URLs externas sin validar.
- Cero hex literals en componentes. Todo color via token: `bg-background-subtle`, no `bg-[#131316]`. Si falta un token, crearlo en `globals.css` primero.

### Backend (`apps/worker/`)

- Auth SIWE (EIP-4361). Mutex por jugador para operaciones criticas.
- Nonce queue para operator transactions. Reconstruir estado de duelos al arrancar.
- WS + HTTP en el mismo `process.env.PORT`. Heartbeat ping/pong cada 30s.
- Graceful shutdown: `drainingSeconds = 30` para conexiones activas.
- Upload validation: verificar por content signature (magic bytes), NEVER por extension de archivo.
- Log critico obligatorio para: deposits, withdrawals, duel creation/resolution, operator tx, fee collection. Formato structured (JSON) con `action`, `playerId`, `amount`, `txHash`, `timestamp`.
- Tests con Vitest 4.1+ (`vitest --pool=forks`).

### Shared (`packages/shared/`)

- Solo tipos, constantes y validacion transversal.
- NEVER logica de negocio ni dependencias de runtime.
- Exportar tipos con `type` keyword explicito.

## Flujo de Git

- **NUNCA** trabajar en `main`. Rama por feature/fix. Conventional Commits obligatorio.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`
- Ramas: `feature/nombre`, `fix/nombre`, `refactor/nombre`, `chore/nombre`
- Review antes de merge: `/enterprise-review` o `/pr-review-toolkit:review-pr`

## Skills

Meta-skills: `/enforce-skills <tarea>`, `/learn <tema>`, `/update-skills <nombre>`, `/verify-skills --group <grupo>`, `/enterprise-review [PR]`

Skills de dominio y conocimiento auto-loaded desde `AGENTS.md`.

## Documentacion

Docs en `docs/`: SPEC.md (master), RONIN.md (chain/addresses), SECURITY.md, ECONOMY.md, GAMES.md, PHASES.md, ARCHITECTURE.md, CONVENTIONS.md, COMPETITORS.md, STACK.md. **Leer el doc relevante ANTES de implementar.** Los docs son la fuente de verdad.

## Entorno de Desarrollo

- Windows 11, Git Bash. Forward slashes en paths. Hooks en `.mjs` con `node script.mjs`
- Preferir Edit/Write sobre Bash para archivos. `gh` CLI para PRs
- CLI sobre MCP cuando ambos pueden hacer el trabajo

## Verificacion de Runtime

- Tests != runtime. Contratos: test + deploy Saigon manual. Backend: 2 clientes WS simultaneos
- Frontend: flujo completo connect->deposit->duel->withdraw
- Invariante: `sum(balances) + sum(escrows) == USDC.balanceOf(contract)`

## Reglas de Comportamiento

- Sesgo hacia accion — no pedir permiso para tareas obvias dentro del scope solicitado
- Exhaustivo en primer intento — no entregar codigo parcial que requiera "ahora agrega X"
- Verificar antes de afirmar — Grep/Read para confirmar patrones antes de decir "el proyecto usa X"
- No resumir sin pedir — el usuario lee el diff. Problemas encontrados: documentar, NO corregir sin autorizacion
- Mantente enfocado en lo solicitado. NO ejecutes servidores sin pedir. Completa la tarea actual antes de sugerir siguientes pasos
- Cerrar sesion con Engram — SIEMPRE ejecutar protocolo de cierre al finalizar

## Idioma

Toda comunicacion en **espanol**. Codigo e identificadores en ingles.
