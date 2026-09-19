# CryptoDuels — Seguridad y Edge Cases

> Currency: verified against codebase 2026-08-31 (RBAC roles, rate limits, emergency timeout, skill-game set).

## Smart Contract Security

### Protecciones
- **ReentrancyGuard**: En `withdraw()` y resolución de duelos (OpenZeppelin)
- **SafeERC20**: Para todas las interacciones con USDC
- **AccessControl (roles)**: `OPERATOR_ROLE` firma `createDuel()`/`emergencyCancel()`; `DEFAULT_ADMIN_ROLE` (Gnosis Safe multisig) gobierna config y pausas
- **Fee wallets inmutables**: `feeReceiverRON` y `feeReceiverTreasury` se fijan en `initialize()` y no pueden ser modificadas. Solo `feeReceiverOps` es modificable por owner. Esto es una garantía on-chain verificable para los usuarios.
- **UUPS Proxy**: Upgradeable, pero solo el owner puede autorizar upgrades
- **Owner = Gnosis Safe**: Multisig para máxima seguridad en operaciones admin

### Invariantes del Contrato
1. **`INV-Accounting`** — `sum(balances[]) + sum(activeEscrows[]) + sum(accumulatedFees[]) == USDC.balanceOf(contract)` siempre, después de toda operación. El contrato usa **pull pattern** para los fees: se acumulan en `accumulatedFees[receiver]` y se reclaman vía `claimFees(receiver)`. Cualquier remainder por redondeo (del fee o del split de fees) se acredita explícitamente al ganador o a `feeOps`, sin fugas — por eso la suma cuadra.
2. **`INV-InDuel`** — un jugador no puede estar en dos duelos simultáneos. Enforced on-chain con `mapping(address => bool) public inDuel`, verificado en `createDuel()` y reseteado en resolución/cancelación.
3. **`INV-VRFIdempotency`** — el callback VRF solo lo invoca el coordinator hardcoded (verificado por `VRFConsumer.rawFulfillRandomSeed`) Y el handler aplica el guard `duel.status == ACTIVE` antes de cualquier write. Los callbacks duplicados o tardíos (tras `cancelDuel`/`emergencyCancel`) son no-op silenciosos, sin doble resolución ni doble pago.
4. **`INV-FeeExactness`** — el fee nunca excede los bps configurados para el tier: `fee = (2 × entry × feeBps) / 10000`, calculado con división entera Solidity (**floor**). El remainder lo absorbe el `prize` del ganador (`prize = pot - fee`), por lo que `INV-Accounting` se mantiene sin fugas.
5. **`INV-StructFieldsAlignment`** (sentinel) — los índices de la constante `DUEL_FIELD` en `contracts/test/helpers/constants.ts` deben coincidir con el orden del `struct Duel` on-chain (`CryptoDuelsVault.sol`). Toda lectura del struct vía tupla (`vault.read.duels(id)[INDEX]`) depende de esta alineación. Verificado por `contracts/test/helpers/duel-field.sentinel.test.ts` con tipo + valor conocido en cada uno de los 8 fields. Si el contrato reordena el struct sin actualizar la constante, el sentinel falla en CI.

---

## Edge Cases

### VRF no responde
- **Trigger**: VRF oracle no envía callback en `CANCEL_DELAY` bloques (300 bloques @ ~2s = ~10 minutos en Ronin L2)
- **Solución**: `cancelDuel(duelId)` disponible para cualquier jugador del duelo
- **Access control**: `require(msg.sender == duel.player1 || msg.sender == duel.player2)`
- **Condición**: `require(block.number > duel.createdBlock + CANCEL_DELAY)`
- **Guard**: `require(duel.status == DuelStatus.ACTIVE)` — previene doble cancelación
- **Resultado**: Fondos vuelven a los balances de ambos jugadores, `inDuel[p1] = false`, `inDuel[p2] = false`

### VRF callback tardío (después de cancelación)
- **Escenario**: Jugador cancela tras timeout, pero VRF callback llega tarde
- **Protección**: El callback verifica `duel.status == ACTIVE`. Si el duelo ya fue cancelado (`status == CANCELLED`), el callback ignora/revierte sin modificar estado.
- **Resultado**: No hay doble resolución ni pérdida de fondos

### Backend se cae
- **Impacto**: No se pueden crear nuevos duelos (matchmaking offline)
- **Duelos activos**: Se resuelven normalmente (VRF es independiente del backend)
- **Fondos**: Los jugadores siempre pueden retirar on-chain (`withdraw()`)
- **Recuperación**: Al reiniciar, las colas se vacían. Jugadores re-join automáticamente.

### Jugador se desconecta durante espera en cola
- **Detección**: WebSocket disconnect o timeout
- **Acción**: Se elimina de la cola de matchmaking
- **Fondos**: No hay riesgo — no se ha creado duelo aún
- **Re-entrada**: El jugador puede volver a unirse a la cola

### Operator wallet sin RON (gas)
- **Impacto**: No se pueden enviar transacciones `createDuel()`
- **Prevención**: Monitoreo de balance con alertas. Ver [Operator Wallet Security](#operator-wallet-security)

### Doble-match (race condition)
- **Escenario**: Dos matches se detectan simultáneamente para el mismo jugador
- **Prevención off-chain**: Mutex por jugador en la cola del backend
- **Prevención on-chain**: `createDuel()` verifica `require(!inDuel[p1] && !inDuel[p2])` y `require(balances[p1] >= amount && balances[p2] >= amount)` atómicamente

### Race condition: withdraw entre balance check y createDuel
- **Escenario**: Backend verifica balance → jugador hace `withdraw()` directo → `createDuel()` aterriza con fondos insuficientes
- **Protección**: `createDuel()` re-verifica balances atómicamente on-chain con `require`. La verificación del backend es solo una optimización para evitar gas desperdiciado, NO una garantía de seguridad.

### USDC despegged
- **Impacto**: Tiers valen menos en USD real
- **Riesgo adicional**: USDC en Ronin es CCIP bridged, no nativo. Un exploit en el bridge CCIP podría causar depeg.
- **Acción**: Monitoreo externo, pausa de tiers altos si es necesario
- **Contrato**: `pause()` function para emergencias (owner only)

### Alcance de `pause()`
- **Se pausan**: `createDuel()`, `deposit()`
- **NUNCA se pausa**: `withdraw()` — los usuarios siempre deben poder retirar sus fondos
- **NUNCA se pausa**: `cancelDuel()` — los jugadores deben poder recuperar fondos de duelos activos
- **Owner puede**: `pause()` y `unpause()`. No hay auto-unpause — requiere acción explícita del multisig.

---

## Modelo de Confianza

### Arquitectura de resolución de dos caminos

CryptoDuels usa un modelo **híbrido** de resolución según el tipo de juego:

| Tipo de juego | ¿Quién calcula el resultado? | Confianza | Función |
|---------------|------------------------------|-----------|---------|
| **VRF** (azar puro) | El contrato, en `_fulfillRandomSeed` | **Trustless** — el worker solo observa el evento, no puede influir |
| **Skill** (habilidad) | El worker, tras verificar el replay | **Trusted** — el worker llama `resolveSkillDuel(duelId, winner, replayHash)` |

**Juegos VRF (MVP)**: Cara o Cruz, Dados, Higher/Lower. El seed llega del oracle on-chain, `GameResolver.resolve()` determina el ganador completamente on-chain. El worker escucha el evento `DuelResolved` para notificar a los jugadores, pero no interviene en la resolución.

**Juegos Skill (post-MVP)**: Ajedrez, Trivia, etc. El resultado lo calcula el worker tras observar las acciones de ambos jugadores. Publica un `replayHash` on-chain para auditabilidad. Estos duelos son **disputables** — si un jugador no acepta el resultado, puede abrir una disputa.

**Anti-patrón crítico**: implementar la resolución de un juego VRF en el worker cuando puede hacerse on-chain. Si el seed ya está disponible en el contrato, el `GameResolver` debe calcularlo — no el backend.

```
                    ┌──────────────────────────────────┐
                    │   TRUSTLESS (on-chain)            │
                    │                                   │
                    │ • Custodia de fondos              │
                    │ • Resolución VRF (CoinFlip, Dice, │
                    │   HigherLower) — cálculo on-chain │
                    │ • Fee distribution                │
                    │ • Withdraw anytime                │
                    └─────────────┬────────────────────┘
                                  │
                    ┌─────────────▼────────────────────┐
                    │   TRUSTED (off-chain)             │
                    │                                   │
                    │ • Matchmaking                     │
                    │ • Notificaciones (observa eventos)│
                    │ • UX en tiempo real               │
                    │ • Resolución skill games          │
                    │   (post-MVP, disputable)          │
                    └──────────────────────────────────┘
```

**El backend es un "facilitador optimista"**: si miente o falla, lo peor que pasa es que no se crean duelos. Nunca puede robar fondos ni alterar resultados de juegos VRF. En juegos skill, el `replayHash` on-chain permite auditar cualquier resolución.

---

### UUPS Upgrades
- **Autorización**: `_authorizeUpgrade()` es `onlyRole(DEFAULT_ADMIN_ROLE)` (Gnosis Safe multisig)
- **Timelock**: Para MVP no se requiere timelock. Post-MVP considerar timelock de 24h para dar tiempo a los usuarios de salir antes de un upgrade.
- **Riesgo**: Upgrade malicioso podría robar todos los fondos. Mitigado por multisig.

### Respuesta a Incidentes
1. **Detectar**: Monitoreo de invariantes contables, alertas on-chain
2. **Pausar**: Owner (Gnosis Safe) ejecuta `pause()` — bloquea `createDuel()` y `deposit()`
3. **Comunicar**: Notificar usuarios via frontend banner
4. **Investigar**: Analizar logs on-chain
5. **Resolver**: Upgrade del contrato si es necesario, o unpause si era falsa alarma
6. **Nota**: `withdraw()` SIEMPRE disponible durante incidentes

---

## Chess Security — Anti-cheat

De los dos skill games (Chess, Pong), el ajedrez es donde la asistencia de motor es el vector de ataque principal.

### Defensa en profundidad
1. **Servidor autoritativo**: chess.js valida movimientos — `INV-MoveLegality` + `INV-TurnEnforcement` + `INV-ClockDeductedOnMove`
2. **Detección post-partida**: ACPL, timing CV, correlación con Stockfish — flags cuando ACPL > 20 o correlation > 0.85
3. **Flagging multi-partida**: score en Redis — escalación: monitoreo → restricción → suspensión → ban

### Orphan games
- Grace period para desconexiones — reconexión cancela forfeit (`INV-OrphanGraceCancelOnReconnect`)
- Ambos desconectados = DRAW (`INV-OrphanBothDisconnectedDraw`). Fondos NUNCA confiscados

Ver [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md) para las 7 invariantes formales.

---

## WebSocket Security

Frontera de transporte — validar origen, rate-limit, gestionar sesiones.

- **Origin validation**: whitelist de dominios en upgrade — previene CSWSH
- **Rate limiting**: token bucket por conexión y por tipo de mensaje (`ws/rate-limiter.ts`): global 60 msg/min; `queue:join`/`queue:leave` capacity 3 + refill 1/s; `duel:choose` 2+1/s; `pong:paddle_input` 40+30/s (exenta del global); default 10+5/s. 3 violaciones → close `4003`
- **SIWE nonce**: server-side, consume en primer uso, invalida en disconnect — previene replay
- **Sessions**: 1 por address (replace con `4002`) + heartbeat 30s. Auth token NUNCA en query string
- **Validation**: schemas Zod en boundaries. Mensajes críticos at-least-once con ACK. Backpressure >64KB → skip

Ver [WS-SERVER-CONSTITUTION.md](../constitutions/WS-SERVER-CONSTITUTION.md) para las 7 propiedades del transport layer.

---

## Operator Wallet Security

La operator wallet puede crear duelos on-chain — vector de mayor impacto después del contrato.

- **Volume caps**: Redis counter con TTL (tx/hour limit, default 100 — `operator/volume-cap.ts`)
- **Key rotation**: revocar `OPERATOR_ROLE` del signer viejo y grantear al nuevo (`grantRole`/`revokeRole` via `DEFAULT_ADMIN_ROLE`, multisig) — MVP: env var. Producción: KMS/HSM
- **Nonce queue**: cola serializada propia (`operator/nonce-queue.ts`) + persistencia Redis de inflight — startup sync con `getTransactionCount('pending')`
- **Balance monitoring**: 4-tier threshold (HEALTHY ≥5 / WARNING <5 / CRITICAL <1 / EMERGENCY <0.1 RON — `operator/balance-monitor.ts`) — en EMERGENCY dispara callback que pausa el matchmaking

Si se compromete: duelos falsos (inflando fees) pero **NO** robo de fondos (on-chain verificado). Mitigación: rotación inmediata.

Ver [GGA-rules.md](../../GGA-rules.md) §Seguridad para volume caps y key rotation.

---

## Checklist de Auditoría

- [ ] Reentrancy en withdraw y resolución (guard + check-effects-interactions pattern)
- [ ] Integer overflow/underflow (Solidity 0.8+ tiene checks built-in)
- [ ] Access control en todas las funciones admin
- [ ] VRF callback solo acepta del coordinator autorizado (address hardcoded)
- [ ] Fee calculation en basis points no pierde precisión (USDC = 6 decimals, redondeo floor; remainder absorbido por `prize`, contabilizado vía `INV-Accounting`)
- [ ] cancelDuel delay es suficiente para VRF normal (CANCEL_DELAY = 300 bloques ~10 min en Ronin L2 @ ~2s)
- [ ] emergencyCancel timeout es razonable para incidentes (`emergencyTimeoutBlocks` — admin-tunable en [75, 6000] bloques, default 300 ≈ 10 min @ ~2s Ronin L2; reemplaza la antigua constante EMERGENCY_TIMEOUT)
- [ ] VRF callback tardío tras cancelación no causa doble resolución
- [ ] Doble cancelación no devuelve fondos dos veces (status check)
- [ ] Pause mechanism: `withdraw()` y `cancelDuel()` NUNCA se pausan
- [ ] UUPS upgrade path es seguro (onlyOwner + multisig)
- [ ] `initialize()` solo se puede llamar una vez (initializer modifier)
- [ ] No hay fondos atrapados (todos los paths devuelven fondos)
- [ ] Gas optimization en funciones llamadas frecuentemente
- [ ] ERC-20 approval: frontend usa exact approval, no unlimited
- [ ] Frontend verifica resultado contra evento on-chain, no solo WebSocket
- [ ] Invariante contable se mantiene tras cada resolución y cancelación
