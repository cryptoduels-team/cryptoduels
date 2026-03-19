# CLAUDE.md

Este archivo proporciona contexto a Claude Code para trabajar con el código de este repositorio.

## Resumen del Proyecto

**CryptoDuels** es una plataforma de duelos 1v1 P2P en la blockchain Ronin. Juegos instantáneos (Cara o Cruz, Dados, Higher/Lower) con USDC. Facilitador P2P, NO casino — NUNCA "bet/gamble/wager", SIEMPRE "duel/challenge/entry fee/prize pool".

**Flujo:** Conectar wallet → Depositar USDC → Seleccionar juego+tier → Matchmaking → VRF resuelve → Ganador acreditado → Retirar.

**Estado**: Pre-implementación. Documentación completa en `docs/`. **Equipo**: 1 dev + IA + 1 socia (Web3/Ronin).

## Stack Tecnológico (DEBE ESTAR ACTUALIZADO)

- **Blockchain:** Ronin (EVM, Chain ID 2020, EIP-1559 activo)
- **Smart Contracts:** Solidity 0.8.28, Hardhat, `hardhat-deploy`, OpenZeppelin UUPS
- **VRF:** Ronin VRF nativo (pago directo `msg.value`, NO subscriptions)
- **USDC:** CCIP Bridged (`0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`, 6 decimales)
- **Frontend:** Next.js 16 (App Router), TypeScript strict, Tailwind CSS + shadcn/ui, Framer Motion
- **Wallet:** `@sky-mavis/tanto-widget` (Wagmi v2 + viem)
- **Backend:** Node.js worker, `ws` (NO Socket.IO), auth SIWE (EIP-4361)
- **Hosting:** Vercel (frontend), Railway/Fly.io (backend)
- **Testing:** Hardhat + Chai/Mocha — **Testnet:** Saigon (202601)
- **Monorepo:** Turborepo

## Comandos

```bash
# Contratos
cd contracts && npx hardhat compile
cd contracts && npx hardhat test
cd contracts && npx hardhat test test/archivo-especifico.ts
cd contracts && npx hardhat deploy --network saigon
cd contracts && npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon

# Frontend
cd apps/web && npm run dev
cd apps/web && npm run build

# Backend
cd apps/worker && npm run dev
cd apps/worker && npm run build

# Monorepo (raíz)
npx turbo run build
npx turbo run test
```

## Arquitectura

Tres capas: **Smart Contracts** (`contracts/`) → **Backend Worker** (`apps/worker/`) → **Frontend** (`apps/web/`). Shared en `packages/shared/`.

- **On-chain**: Fondos, VRF, resolución, fees. **Off-chain**: Matchmaking, WebSocket, UX.
- Jugadores depositan 1 vez, juegan N duelos sin firmar (operator envía `createDuel`), retiran on-chain.

### Screaming Architecture

Estructura por **dominio de negocio**, NO por capa técnica. Las carpetas gritan "plataforma de duelos P2P":

- **Frontend**: `duels/`, `games/`, `wallet/`, `lobby/`, `auth/` — cada dominio autocontenido (components + hooks + types)
- **Backend**: `matchmaking/`, `duels/`, `operator/`, `events/`, `auth/`, `ws/`
- **Shared**: Solo lo transversal (types, constants, validation)
- **NUNCA** carpetas genéricas `components/`, `services/`, `utils/` en la raíz — van dentro de su dominio
- **App Router** (`app/`) = route groups mínimos que importan de los dominios
- Detalle completo en `docs/ARCHITECTURE.md` → sección "Screaming Architecture"

### Entidades Principales

| Entidad | Propósito |
|---------|-----------|
| `CryptoDuelsVault` | Contrato: escrow, VRF, fees, pausable (UUPS) |
| `GameResolver` | Contrato puro: seed → winner (sin storage) |
| `Duel` | Struct: player1, player2, amount, gameType, status, createdBlock |
| `TierConfig` | Struct: amount, feeBps, active |
| `DuelStatus` | Enum: NONE, ACTIVE, RESOLVED, CANCELLED |

## Reglas de Negocio Críticas

- **Fee**: `fee = (2 × entryAmount × feeBps) / 10000` — sobre POT TOTAL. Distribución: 20% RON + 20% treasury + 60% ops
- **Fee wallets**: `feeReceiverRON` y `feeReceiverTreasury` son **INMUTABLES**. Solo `feeReceiverOps` modificable
- ALWAYS `withdraw()` y `cancelDuel()` accesibles — NEVER se pausan
- ALWAYS re-verificar balances atómicamente en `createDuel()` (race condition con `withdraw()`)
- ALWAYS verificar `duel.status == ACTIVE` en callback VRF (late callbacks)
- ALWAYS `inDuel` mapping — NEVER dos duelos simultáneos por jugador
- **No-Casino**: NEVER ruleta/blackjack/slots/poker. Solo duelos P2P

### Lógica de Juegos (seed → resultado)

- **CoinFlip** (0): `seed % 2 → 0=P1, 1=P2`
- **Dice** (1): `(seed%6)+1` vs `((seed>>8)%6)+1`, desempate `(seed>>16)%2`
- **Higher/Lower** (2): `(seed%100)+1` vs `((seed>>8)%100)+1`, mismo desempate

## Gotchas de Ronin (CRÍTICO — sobreescribe conocimiento general)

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

## Flujo de Git

- **NUNCA** trabajar en `main`. Rama por feature/fix. Conventional Commits obligatorio.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`
- Ramas: `feature/nombre`, `fix/nombre`, `refactor/nombre`, `chore/nombre`
- Review antes de merge: `/enterprise-review` o `/pr-review-toolkit:review-pr`

## Convenciones

- Máximo 400 líneas por archivo. Código en **inglés**, UI en español
- Contratos: custom errors (no require strings), checks-effects-interactions, `initialize()` no constructor
- Frontend: verificar resultado vs evento on-chain, exact approval USDC, BigInt→string en JSON
- Backend: SIWE auth, mutex por jugador, nonce queue para operator, reconstruir duelos al arrancar
- Bug fix: test que falle PRIMERO, luego corregir

## Skills: Auto-invocación Obligatoria

### Meta-skills (siempre disponibles)

| Acción | Skill |
|--------|-------|
| Tarea multi-archivo | `/enforce-skills <tarea>` |
| Investigar tema nuevo | `/learn <tema>` |
| Actualizar skill existente | `/update-skills <nombre>` |
| Review PR enterprise | `/enterprise-review [PR]` |

### Skills de dominio CryptoDuels (crear con `/learn`)

| Acción | Skill |
|--------|-------|
| Smart contracts | `solidity-ronin` |
| Security contratos | `defi-security` |
| Testing contratos | `solidity-testing` |
| Deploy Ronin | `deploy-ronin` |
| WebSocket protocol | `ws-protocol` |
| Frontend Web3 | `frontend-web3` |
| Agregar juego | `add-game` |
| Deploy Railway | `railway-general-knowledge` |

### Skills de conocimiento (copiadas, listas para usar)

| Categoría | Skills |
|-----------|--------|
| **Testing** | `test-driven-development`, `testing-patterns`, `e2e-testing-patterns`, `verification-before-completion` |
| **Debugging** | `systematic-debugging` |
| **TypeScript** | `typescript-expert`, `typescript-advanced-types` |
| **Next.js** | `next-best-practices`, `nextjs16-skills`, `nextjs-rate-limiting-protection` |
| **UI/CSS** | `shadcn-ui`, `tailwind-v4-shadcn`, `web-design-guidelines`, `landing-page-patterns` |
| **Arquitectura** | `clean-architecture`, `clean-code`, `api-patterns`, `state-machine-patterns`, `error-handling-patterns` |
| **Patrones** | `idempotency-patterns`, `money-decimal-handling`, `logging-best-practices` |
| **DevOps/CI** | `deployment-strategies`, `github-actions-templates`, `secrets-management` |
| **Observabilidad** | `sentry`, `monitoring-observability`, `core-web-vitals`, `performance-load-testing` |
| **Seguridad** | `vulnerability-scanner` |

## Protocolo Engram (Memoria Persistente)

Engram está SIEMPRE ACTIVO como MCP. Llamar `mem_save` **inmediatamente sin que te lo pidan** después de:

### Guardar obligatoriamente tras:

**Decisiones/convenciones:**
- Decisiones de arquitectura o diseño
- Convenciones del equipo establecidas
- Elección de herramienta/librería con tradeoffs

**Después de completar trabajo:**
- Bug fix (incluir root cause)
- Implementación de feature no obvia
- Cambios de configuración/entorno

**Después de descubrimientos:**
- Hallazgos no obvios del codebase
- Gotchas, edge cases, comportamiento inesperado
- Patrones establecidos (naming, estructura)

### Self-check después de CADA tarea

> "¿Acabo de tomar una decisión, arreglar un bug, aprender algo no obvio, o establecer una convención? Si sí → `mem_save` AHORA."

### Formato `mem_save`

- `title`: Verbo + qué (corto, buscable)
- `type`: bugfix | decision | architecture | discovery | pattern | config
- `scope`: project
- `topic_key`: clave estable como `architecture/vault-design` o `bugfix/vrf-callback`
- `content`: Qué / Por qué / Dónde / Qué se aprendió

### Protocolo de búsqueda

Buscar en Engram cuando:
1. El usuario pida recordar/referenciar trabajo previo
2. Al iniciar trabajo que podría haberse hecho antes
3. Primer mensaje que referencia un feature o módulo

Orden: `mem_context` (rápido) → `mem_search` (keywords) → `mem_get_observation` (contenido completo)

### Protocolo de cierre de sesión (obligatorio)

Antes de terminar una sesión, llamar `mem_session_summary` con:
- **Goal**: qué se trabajó
- **Discoveries**: hallazgos técnicos, gotchas
- **Accomplished**: items completados con detalles clave
- **Next Steps**: qué queda para la próxima sesión
- **Relevant Files**: archivos tocados o referenciados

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

**Leer el doc relevante ANTES de implementar.** Los docs son la fuente de verdad.

## Entorno de Desarrollo (Windows)

- Windows 11, Git Bash. Forward slashes en paths. Hooks en `.mjs` con `node script.mjs`
- Preferir Edit/Write sobre Bash para archivos. `gh` CLI para PRs

## Verificación de Runtime

- Tests ≠ runtime. Contratos: test + deploy Saigon manual. Backend: 2 clientes WS simultáneos
- Frontend: flujo completo connect→deposit→duel→withdraw
- Invariante: `sum(balances) + sum(escrows) == USDC.balanceOf(contract)`

## Foco en la Tarea

- Mantente enfocado en lo solicitado. NO ejecutes servidores sin pedir. NO resumas sin pedir
- Completa la tarea actual antes de sugerir siguientes pasos
- Problemas encontrados: documentar, NO corregir sin autorización
- Al cerrar sesión: SIEMPRE ejecutar protocolo de cierre Engram

## Idioma

Toda comunicación en **español**. Código e identificadores en inglés.
