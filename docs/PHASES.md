# CryptoDuels — Fases de Implementación

## Fase 1: Smart Contracts
- [x] Setup Hardhat project con Solidity 0.8.28
- [x] CryptoDuelsVault.sol (deposit, withdraw, createDuel, VRF, fees)
  - [x] UUPS Proxy pattern con `initialize()` (no constructor)
  - [x] Mapping `vrfRequestToDuelId` para routear callbacks VRF
  - [x] Balance re-check atómico dentro de `createDuel()`
  - [x] `setGameResolver(address)` para actualizar resolver sin UUPS upgrade
  - [x] `pause()` / `unpause()` — solo pausa `createDuel()` y `deposit()`, NUNCA `withdraw()`
  - [x] Manejo de VRF callback tardío (verificar `duel.status == ACTIVE`)
- [x] GameResolver.sol (CoinFlip, Dice, HigherLower)
- [x] Tests unitarios exhaustivos (Hardhat + 7 invariants property tests + storage layout sentinel — ver `contracts/test/invariants/README.md`)
- [ ] Fondear contrato con RON para VRF requests en Saigon testnet
- [x] Deploy en Saigon testnet (Proxy + Implementation + initialize)
- [ ] Configurar Gnosis Safe como owner del contrato
- [ ] Verificación Sourcify

## Fase 2: Backend Worker
- [ ] Setup Node.js project con TypeScript
- [ ] Matchmaking engine (colas por gameType+tier)
  - [ ] Mutex por jugador para prevenir doble-match
  - [ ] Nonce management para tx del operator (cola de transacciones)
- [ ] WebSocket server (`ws`) con autenticación SIWE
- [ ] Operator wallet (firma y envía createDuel)
- [ ] Listener de eventos on-chain (DuelCreated, DuelResolved)
  - [ ] Polling fallback si WebSocket RPC se desconecta
  - [ ] Replay desde último bloque procesado al reconectar
- [ ] Reconstrucción de duelos en vuelo al arrancar (query on-chain)
- [ ] Validaciones (firma SIWE, balance on-chain, duplicados)
- [ ] Conexión con contrato en testnet

## Fase 3: Frontend
- [ ] Setup Next.js 16.2 (App Router)
- [ ] Wagmi/viem providers + QueryClient setup
- [ ] Ronin Wallet connection (Tanto Widget)
- [ ] Landing page
- [ ] Deposit/Withdraw UI (exact approval por cada deposit, no unlimited)
- [ ] Lobby (selección de juego y tier)
- [ ] Sistema de plugins de juegos
  - [ ] `types.ts`, `registry.ts`
  - [ ] Cada juego: `config.ts`, `animation.tsx`, `resolver.ts`
- [ ] Animaciones de cada juego (Coin Flip, Dice, Higher/Lower)
- [ ] Pantalla de duelo activo
  - [ ] Verificar resultado contra evento on-chain (no confiar solo en WebSocket)
- [ ] Página de wallet/balance (`/wallet`)

## Fase 4: Integración y Polish
- [ ] End-to-end testing en testnet (2 wallets)
- [ ] Verificar que ganador recibe monto correcto
- [ ] Verificar distribución de fees a 3 wallets
- [ ] Verificar cancelDuel si VRF no responde (~100 bloques)
- [ ] Verificar withdraw independiente del backend
- [ ] Verificar que VRF callback tardío tras cancelDuel no causa doble resolución
- [ ] Verificar invariante contable post-resolución
- [ ] Verificar pause() no bloquea withdraw()
- [ ] Test de reinicio del backend con duelos en vuelo
- [ ] Test de operator wallet balance bajo (alertas)
- [ ] Polish de UX y animaciones
- [ ] Error handling completo
- [ ] Performance optimization

## Fase 5: Launch
- [ ] Deploy contratos en mainnet Ronin (Proxy + Implementation + initialize)
- [ ] Configurar Gnosis Safe como owner en mainnet
- [ ] Verificación Sourcify mainnet
- [ ] Deploy frontend en Vercel (producción)
- [ ] Deploy worker en Railway o Fly.io
- [ ] Configurar wallets de fee (RON, Treasury, Ops)
- [ ] Fondear operator wallet con RON
- [ ] Fondear contrato con RON para VRF requests en mainnet
- [ ] Establecer TVL cap inicial (10,000 USDC) durante soft launch
- [ ] Soft launch con tiers bajos (1-5 USDC)
- [ ] Monitoreo de operator wallet balance
- [ ] Monitoreo de RON balance del contrato (para VRF requests)

---

## Post-MVP (Roadmap)

### Corto plazo
- Más juegos instantáneos (Piedra/Papel/Tijera con commit-reveal)
- Trivia/Quiz (multi-turno rápido con timer)
- Leaderboard básico (desde eventos on-chain)
- PWA para mobile

### Medio plazo
- Token propio del proyecto
- Juegos con turnos (Ajedrez, Pong/Mini-juego arcade)
- App nativa (React Native + Ronin Wallet mobile)
- Indexador (Satsuma subgraph)

### Largo plazo
- Geo-blocking si regulación lo requiere
- Torneos y brackets
- Sistema de referidos on-chain
- Gobernanza con token propio
