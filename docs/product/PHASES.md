# CryptoDuels — Fases de Implementación

> Last updated: 2026-10-05 — Currency: verified against codebase 2026-10-05. RPS phase completion verified against contracts/ and apps/worker/src/. Checked items confirmed present in `contracts/`, `apps/worker/src/`, `apps/web/src/`. Unchecked items remain unimplemented. PWA manifest/installability still pending.

## Fase 1: Smart Contracts
- [x] Setup Hardhat project con Solidity 0.8.28
- [x] CryptoDuelsVault.sol (deposit, withdraw, createDuel, VRF, fees)
- [x] GameResolver.sol (CoinFlip, Dice, HigherLower)
- [x] UUPS Proxy pattern + `initialize()` + balance re-check atómico
- [x] Tests unitarios exhaustivos + invariants property tests (`contracts/test/invariants/`)
- [x] Deploy en Saigon testnet (Proxy + Implementation + initialize)
- [x] ANULADO por ADR-0022: el VRF lo paga el jugador en `joinDuel`; el vault nunca retiene RON. Ya no es una tarea.
- [ ] Configurar Gnosis Safe como owner del contrato
- [ ] Verificación Sourcify

## Fase 2: Backend Worker
- [x] Setup Node.js project con TypeScript (`apps/worker/`)
- [x] Matchmaking engine (colas por gameType+tier con Redis sorted sets) — `apps/worker/src/matchmaking/`
  - [x] Mutex por jugador (SETNX+TTL) — `apps/worker/src/concurrency/`
  - [x] Nonce management para tx del operator — `apps/worker/src/operator/nonce-queue.ts`
- [x] WebSocket server (`ws`) con autenticación SIWE — `apps/worker/src/ws/`
  - [x] Heartbeat ping/pong, rate limiting, draining shutdown
  - [x] Schemas Zod + message serializer
- [x] Operator wallet (firma y envía createDuel) — `apps/worker/src/operator/`
  - [x] Balance monitor, volume cap, tx limiter
- [x] Listener de eventos on-chain (DuelCreated, DuelResolved) — `apps/worker/src/events/`
  - [x] Event dedup (txHash+logIndex), processor con mutation coverage
  - [x] Chess handlers, skill handlers, pong handlers
- [x] Reconstrucción de duelos en vuelo al arrancar — `apps/worker/src/duels/reconcile.ts`
- [x] Chess game manager + bot + orphan handler — `apps/worker/src/chess/`
- [x] Saga orchestration — `apps/worker/src/ws/saga/`
- [x] SIWE auth (nonce, verify) — `apps/worker/src/auth/`
  - [ ] Retirar `auth/waypoint.ts`: Waypoint venció el 2026-10-16 y su JWKS ya no existe (ADR-0027)
- [x] Validaciones (firma SIWE, balance on-chain, duplicados)
- [x] Conexión con contrato en testnet

## Fase 3: Frontend
- [x] Setup Next.js 16 App Router — `apps/web/` (versión instalada ^16.3.8; esta línea decía «16.2», obsoleto)
- [x] Wagmi/viem providers + QueryClient setup — `apps/web/src/contracts/`
- [x] Ronin Wallet connection (Tanto Widget) — `apps/web/src/wallet/connect/`
  - [ ] WalletConnect/Reown para móvil — requisito del MVP (ADR-0027: solo wallets de firma propia)
  - [ ] Keyless (Privy directo) — **post-MVP**, no bloquea el lanzamiento (ADR-0027)
- [x] Landing page (Hero, Games, HowItWorks, Stats, CTA, Footer) — `apps/web/src/landing/`
- [x] Deposit/Withdraw UI (exact approval por cada deposit) — `apps/web/src/wallet/`
- [x] Lobby (selección de juego y tier) — `apps/web/src/lobby/`
- [x] Sistema de plugins de juegos — `apps/web/src/games/registry.ts`
  - [x] `types.ts`, `registry.ts`, `interpret-seed.ts`
- [x] Game implementations:
  - [x] Coin Flip — `apps/web/src/games/coin-flip/`
  - [x] Dice — `apps/web/src/games/dice/`
  - [x] Higher/Lower — `apps/web/src/games/higher-lower/`
  - [x] Chess (board, bot, timer, controls, reducer) — `apps/web/src/games/chess/`
  - [x] Pong (canvas, bot, input, game loop) — `apps/web/src/games/pong/`
- [x] WebSocket client (auto-reconnect, SIWE auth flow) — `apps/web/src/ws/`
- [x] Duel screen + result verification — `apps/web/src/duels/`
- [x] Wallet/balance page (`/wallet`) — `apps/web/src/wallet/`

## Fase 4: Integración y Polish
- [x] End-to-end unit + property tests por módulo (matchmaking, duels, events, chess, games)
- [x] Verificar invariante contable post-resolución — `apps/worker/src/duels/reconcile.ts`
- [x] Test de reinicio del backend con duelos en vuelo — `apps/worker/src/duels/reconcile.integration.test.ts`
- [x] Operator wallet balance bajo (alertas) — `apps/worker/src/operator/balance-monitor.ts`
- [x] Chess anti-cheat — `apps/web/src/games/chess/anticheat.ts`
- [ ] End-to-end testing en testnet (2 wallets) — smoke test manual
- [ ] Verificar que ganador recibe monto correcto (on-chain verification)
- [ ] Verificar distribución de fees a 3 wallets
- [ ] Verificar cancelDuel si VRF no responde (~300 bloques / ~10 min)
- [ ] Verificar withdraw independiente del backend
- [ ] Verificar que VRF callback tardío tras cancelDuel no causa doble resolución
- [ ] Verificar pause() no bloquea withdraw()
- [ ] Test de operator wallet balance bajo en producción
- [ ] Polish de UX y animaciones
- [ ] Error handling completo (error boundaries en rutas de fondos)
- [ ] Performance optimization (Core Web Vitals, bundle size)

## Fase 5: Launch
- [ ] Deploy contratos en mainnet Ronin (Proxy + Implementation + initialize)
- [ ] Configurar Gnosis Safe como owner en mainnet
- [ ] Verificación Sourcify mainnet
- [ ] Deploy frontend en Vercel (producción)
- [ ] Deploy worker en Railway
- [ ] Configurar wallets de fee (RON, Treasury, Ops)
- [ ] Fondear operator wallet con RON
- [x] ANULADO por ADR-0022: el vault no retiene RON en mainnet.
- [ ] Establecer TVL cap inicial (10,000 USDC) durante soft launch
- [ ] Soft launch con tiers bajos (1-5 USDC)
- [ ] Monitoreo de operator wallet balance
- [ ] Monitoreo del RON del jugador y del bundler (ADR-0022), no del contrato.

---

## Post-MVP (Roadmap)

### Corto plazo
- ~~Más juegos instantáneos (Piedra/Papel/Tijera con resolución VRF)~~ ✅ **COMPLETADO** merged PR #1324 (2026-09-27) — `RockPaperScissorsPlugin` con cyclic mod-3, `distinctPair(seed, 3)` sin empates, gameType 5 integrado en `INSTANT_GAME_TYPES`.
- Trivia/Quiz (multi-turno rápido con timer)
- Leaderboard básico (desde eventos on-chain)
- PWA para mobile — en curso: service worker Serwist existe (`apps/web/src/sw.ts`), manifest/installabilidad pendientes

### Medio plazo
- Token propio del proyecto
- App nativa (React Native + Ronin Wallet mobile)
- Indexador (The Graph / SubQuery)

### Largo plazo
- Geo-blocking si regulación lo requiere
- Torneos y brackets
- Sistema de referidos on-chain
- Gobernanza con token propio
