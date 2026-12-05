# CryptoDuels — Seguridad y Edge Cases

> **Status: normative** · **Clase N** para invariantes y edge cases · Versión **1.3** · 2026-11-18
>
> La definición de producto (alcance, dinero, catálogo, estados) está en [`SPEC.md`](SPEC.md).
> Aquí viven los invariantes formales y el comportamiento en casos límite. Si hay discrepancia
> sobre una regla de producto, gana el SPEC.
>
> Currency: verified against codebase 2026-08-31 (RBAC roles, rate limits, emergency timeout,
> skill-game set), revisado 2026-10-25 contra `SPEC.md` v1.0 y 2026-10-26 contra `SPEC.md` v1.2
> (regla de sin empates).

## Smart Contract Security

### Protecciones
- **ReentrancyGuard**: En `withdraw()` y resolución de duelos (OpenZeppelin)
- **SafeERC20**: Para todas las interacciones con USDC
- **AccessControl (roles)**: `OPERATOR_ROLE` firma `createDuel()`/`emergencyCancel()`; `DEFAULT_ADMIN_ROLE` gobierna config y pausas (en mainnet, Gnosis Safe; hoy en Saigon, EOA)
  - **Estado real (2026-10-25):** en Saigon el owner **todavía es el EOA del deployer**, no un Safe. Tratarlo como Safe es un error de lectura: ver `PRE-MAINNET-CHECKLIST.md` B1-B4 y `ENVIRONMENTS.md`. El Safe es requisito de mainnet, no estado actual.
  - **Desde ADR-0022**, `OPERATOR_ROLE` no participa en el camino normal del duelo: queda para break-glass y administración. El rol que liquida duelos de habilidad es `ATTESTOR_ROLE` (ADR-0024).
- **Fee wallets inmutables**: `feeReceiverRON` y `feeReceiverTreasury` se fijan en `initialize()` y no pueden ser modificadas. Solo `feeReceiverOps` es modificable por owner. Esto es una garantía on-chain verificable para los usuarios.
- **UUPS Proxy**: Upgradeable, pero solo el owner puede autorizar upgrades
- **Owner = Gnosis Safe**: objetivo de mainnet. Hoy es un EOA (ver arriba); el paso a multisig es el ítem B1 del checklist y es **blocker**.

### Invariantes del Contrato
1. **`INV-Accounting`** — `sum(balances[]) + sum(activeEscrows[]) + sum(accumulatedFees[]) == USDC.balanceOf(contract)` siempre, después de toda operación. El contrato usa **pull pattern** para los fees: se acumulan en `accumulatedFees[receiver]` y se reclaman vía `claimFees(receiver)`. Cualquier remainder por redondeo (del fee o del split de fees) se acredita explícitamente al ganador o a `feeOps`, sin fugas — por eso la suma cuadra.
2. **`INV-InDuel`** — un jugador no puede estar en dos duelos simultáneos. Enforced on-chain con `mapping(address => bool) public inDuel`, verificado en `createDuel()` y reseteado en resolución/cancelación.
3. **`INV-VRFIdempotency`** — el callback VRF solo lo invoca el coordinator hardcoded (verificado por `VRFConsumer.rawFulfillRandomSeed`) Y el handler aplica el guard `duel.status == ACTIVE` antes de cualquier write. Los callbacks duplicados o tardíos (tras `cancelDuel`/`emergencyCancel`) son no-op silenciosos, sin doble resolución ni doble pago.
4. **`INV-FeeExactness`** — el fee nunca excede los bps configurados para el tier: `fee = (2 × entry × feeBps) / 10000`, calculado con división entera Solidity (**floor**). El remainder lo absorbe el `prize` del ganador (`prize = pot - fee`), por lo que `INV-Accounting` se mantiene sin fugas.
5. **`INV-StructFieldsAlignment`** (sentinel) — los índices de la constante `DUEL_FIELD` en `contracts/test/helpers/constants.ts` deben coincidir con el orden del `struct Duel` on-chain (`contracts/contracts/CryptoDuelsVaultAdmin.sol:48`). Toda lectura del struct vía tupla (`vault.read.duels(id)[INDEX]`) depende de esta alineación.

   **Estado real (medido 2026-10-26): el struct tiene 12 campos; la constante cubre 8.**

   | Índice | Campo | ¿Cubierto por el centinela? |
   |---|---|---|
   | 0-7 | `player1`, `player2`, `amount`, `gameType`, `tier`, `status`, `createdBlock`, `vrfRequestHash` | **Sí** |
   | 8 | `drawSeed` | **No** |
   | 9 | `drawSeedStored` | **No** |
   | 10 | `feeBpsAtMatch` | **No** |
   | 11 | `skillAtMatch` | **No** |

   Consecuencia: si el contrato reordena o inserta campos **después** de `vrfRequestHash`, ningún test falla y los consumidores leen el campo equivocado en silencio. Es exactamente la clase de bug que ya ocurrió: tres archivos desestructuraban 10 de 12 campos y se compilaba sin error hasta que la suite de Foundry los ejecutó. **Deuda declarada:** extender `DUEL_FIELD` y el centinela a los 12 campos.

6. **`INV-NoDraw`** — ningún duelo termina con ganador nulo. El enum `DuelStatus` no tiene estado de empate y no existe ruta de reembolso por empate. Cada juego tiene su mecanismo de desempate (`GAMES.md` §«Sin empates», decisión en ADR-0029):
   - **Azar**: `distinctPair` garantiza valores distintos; el empate es imposible por construcción.
   - **Pong**: reloj a cero con marcador desigual → gana el líder; empatados → punto de oro; tope del punto de oro → `resolveSkillDraw` (azar on-chain, verificable desde `SkillDuelDrawDecided`).
   - **Ajedrez**: cualquier posición de tablas (`stalemate`, `insufficient_material`, `threefold_repetition`, 50 movimientos, ambos desconectados) → **gana quien tenga más reloj**.
   - **Duelo estancado sin final** → `expireDuel`, permissionless, reembolso proporcional.

   **Por qué es un invariante de seguridad y no solo de juego:** un empate en un PvP donde ambos pagan lo mismo es una **opción gratis**. El jugador que va perdiendo puede buscarlo en vez de perder, y si además devolviera dinero, sería una apuesta sin riesgo. La regla existe para cerrar esa opción, y por eso el criterio de desempate debe **castigar** la búsqueda del empate — de ahí que el ajedrez use el reloj (buscar tablas lo consume) y no el azar (que convertiría una derrota segura en un 50 % de victoria).
---

## Edge Cases

### VRF no responde — dos mecanismos distintos

Hay **dos** salidas, con economías distintas. No confundirlas.

**(a) Cancelación por jugador — reembolso íntegro**
- **Trigger**: el oráculo no envía callback en `CANCEL_DELAY` bloques (300 bloques @ ~2s ≈ 10 min en Ronin L2)
- **Función**: `cancelDuel(duelId)`
- **Quién**: solo `duel.player1` o `duel.player2`
- **Condición**: `block.number > duel.createdBlock + CANCEL_DELAY` y `duel.status == ACTIVE`
- **Resultado**: estado `CANCELLED`; **el bote completo vuelve a los balances** de ambos jugadores (sin comisión, sin bounty); `inDuel[p1] = inDuel[p2] = false`

**(b) Expiración permissionless — reembolso parcial**
- **Trigger**: `duelExpirationBlocks` vencidos sin resolución
- **Función**: `expireDuel(duelId)`
- **Quién**: **cualquier cuenta** (keeper del worker o un tercero)
- **Resultado**: estado `EXPIRED`; se retiene la comisión del tier, se paga el bounty al ejecutor y el resto se reparte a partes iguales
- **Por qué no es íntegro**: la comisión se gana al emparejar; devolverla entera convertiría la expiración en una opción gratuita sobre el matchmaking. Tabla de devoluciones en [`ECONOMY.md`](ECONOMY.md) §«Reembolso cuando un duelo se queda colgado»

> **Errata corregida (2026-10-25).** Este documento decía que ante un VRF que no responde «los fondos vuelven a los balances de ambos jugadores», sin distinguir los dos caminos. Eso es cierto para `cancelDuel` (CANCELLED) y **falso** para `expireDuel` (EXPIRED), que retiene comisión y bounty. La versión anterior contradecía a `ECONOMY.md` y a la evidencia en cadena del 2026-10-20.

### VRF callback tardío (después de cancelación)
- **Escenario**: Jugador cancela tras timeout, pero VRF callback llega tarde
- **Protección**: El callback verifica `duel.status == ACTIVE`. Si el duelo ya fue cancelado (`status == CANCELLED`), el callback ignora/revierte sin modificar estado.
- **Resultado**: No hay doble resolución ni pérdida de fondos

### Backend se cae
- **Impacto**: No se pueden crear nuevos duelos (matchmaking offline)
- **Duelos de azar activos**: Se resuelven normalmente — el VRF y el resolver son on-chain, independientes del backend
- **Duelos de habilidad activos**: **NO** se resuelven solos. El worker es la fuente del resultado; si cae, la partida queda en pausa hasta que el worker vuelva o el duelo expire. Esto es inherente al modelo `trusted, auditable` de `SPEC.md` §7 y no un defecto.
- **Fondos**: Los jugadores siempre pueden retirar on-chain (`withdraw()`)
- **Recuperación**: Al reiniciar, las colas se vacían. Jugadores re-join automáticamente.

### Jugador se desconecta durante espera en cola
- **Detección**: WebSocket disconnect o timeout
- **Acción**: Se elimina de la cola de matchmaking
- **Fondos**: No hay riesgo — no se ha creado duelo aún
- **Re-entrada**: El jugador puede volver a unirse a la cola

### Operator wallet sin RON (gas)
- **Estado v1**: no se pueden enviar transacciones `createDuel()`; el juego se detiene.
- **Estado objetivo (ADR-0022)**: el operator no crea duelos, así que quedarse sin RON solo afecta a break-glass. La partida no depende de su saldo.
- **Prevención**: monitoreo de balance con alertas. Ver [Operator Wallet Security](#operator-wallet-security)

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
| **Azar** | El contrato, en `_fulfillRandomSeed` | **Trustless** — el worker solo observa el evento, no puede influir | `GameResolver.resolve(gameType, seed)` |
| **Habilidad** | El worker, tras verificar la partida | **Trusted, auditable** — se liquida con atestación pre-autorizada | `settleSkillDuel(...)` (ADR-0024) |

**Juegos de azar (activos)**: Cara o Cruz, Dados, Higher/Lower, Piedra-Papel-Tijera. La semilla llega
del oráculo on-chain y `GameResolver.resolve()` determina el ganador completamente on-chain. El worker
escucha el evento `DuelResolved` para notificar a los jugadores, pero no interviene en la resolución.

**Juegos de habilidad (activos)**: Ajedrez y Pong. El resultado lo calcula el worker tras observar las
acciones de ambos jugadores y se publica un `replayHash` on-chain para auditabilidad. **Ya no son
post-MVP**: forman parte del alcance actual (`SPEC.md` §5).

> **Deuda declarada.** El flujo de disputa —que un jugador impugne un resultado de habilidad— **no
existe todavía**. El `replayHash` permite auditar, pero hoy no hay mecanismo formal para que el jugador
lo solicite. Hasta que exista, la confianza en juegos de habilidad es institucional, no verificable por
el usuario.

**Anti-patrón crítico**: implementar la resolución de un juego de azar en el worker cuando puede hacerse
on-chain. Si la semilla ya está disponible en el contrato, el `GameResolver` debe calcularlo — no el
backend.

```
                    ┌──────────────────────────────────┐
                    │   TRUSTLESS (on-chain)            │
                    │                                   │
                    │ • Custodia de fondos              │
                    │ • Resolución de azar             │
                    │   (CoinFlip, Dice, HigherLower,  │
                    │   RPS) — cálculo on-chain        │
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
                    │   (activo, auditable)            │
                    └──────────────────────────────────┘
```

**El backend es un "facilitador optimista"**: si miente o falla, lo peor que pasa es que no se crean
duelos o no llegan notificaciones. Nunca puede robar fondos ni alterar resultados de juegos de azar.
En juegos de habilidad **sí determina el resultado**, y por eso se liquida con atestación
pre-autorizada y `replayHash`: el modelo no es trustless, es auditable.

---

### UUPS Upgrades
- **Autorización**: `_authorizeUpgrade()` es `onlyRole(DEFAULT_ADMIN_ROLE)` — en mainnet, el Gnosis Safe multisig; hoy en Saigon, un EOA (checklist B1)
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

### Desconexiones

**El reloj no se pausa (ADR-0038):** la desconexión consume el reloj del jugador en turno.
Quien se cae, vuelve con esos segundos ya descontados; si su reloj llega a cero, el rival gana
por timeout. Sin grace period, sin forfeit especial por desconectarse. Fondos NUNCA confiscados.

  > **Historia (ADR-0029 → ADR-0038).** El handler de gracia original resolvía «ambos
  > desconectados» como empate por acuerdo mutuo — vector de colusión (dos cuentas coordinadas
  > podían desconectarse a la vez para no perder). ADR-0029 lo cambió a desempate; ADR-0038
  > eliminó el handler entero (era código muerto: el WS server nunca lo armaba). Hoy no existe
  > flujo especial de desconexión: el reloj corre, el timeout resuelve, y las tablas de la partida
  > van al desempate por VRF. Desconectarse a propósito solo consume reloj propio.

Ver [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md) para las 5 invariantes formales.

---

## Colusión y cuentas múltiples

Superficie de riesgo **no cubierta por los contratos**, porque es un problema de comportamiento, no de
código. En un P2P con dinero real, dos wallets del mismo dueño pueden emparejarse y producir efectos
que no son un robo pero sí un abuso.

| Ataque | Efecto | Estado |
|---|---|---|
| Auto-duelo (dos wallets propias) | Paga comisión a la plataforma sin mover riqueza neta. Sirve para farmear volumen, leaderboard o requisitos de campaña | **Mitigación: detección (P-BW) + revisión humana (P-BX)** — el detector de colusión registra cada emparejamiento y marca pares repetidos en una ventana de 7 días (`collusion-detector.ts`); la revisión y el corte de incentivos son humanos (`docs/runbooks/collusion-review.md`) |
| Lavado de volumen | Métricas y recompensas infladas | **Mitigación: detección (P-BW) + revisión humana (P-BX)** — mismo detector: el par que se fabrica volumen se repite, y la repetición es exactamente la señal |
| Emparejamiento dirigido | Dos cuentas coordinadas se buscan para evitar rivales reales | **Mitigación: detección (P-BW) + revisión humana (P-BX)** — el emparejamiento dirigido ES la repetición; en ventanas largas el par dirigido es el más constante de la tabla |
| Multi-cuenta por IP/dispositivo | Evade límites por jugador | **Sin mitigación** — la señal es de infraestructura (hashed-IP ledger por sesión), pendiente de decisión del director |

Consecuencia normativa: **ningún programa de recompensas, leaderboard con premio o campaña de
incentivos puede lanzarse mientras estas filas estén sin mitigación.** El riesgo no es la pérdida de
fondos: es pagar incentivos por volumen fabricado.

Deuda declarada (no bloquea el MVP de duelos; bloquea incentivos hasta que su fila
pase de «detección» a «mitigado de punta a punta con caso real juzgado»):

- ~~Señal de colusión por historial de emparejamientos repetidos entre la misma pareja de direcciones~~ **Construido (T1, 2026-12-05)**: `apps/worker/src/matchmaking/collusion-detector.ts` (P-BW, ventana 7 días, cap 10k, best-effort) + reporte periódico `collusion:report` (P-BX) con alerta Axiom `collusion-report`.
- Señal por patrón temporal (ambas cuentas conectadas desde el mismo origen de red) — **pendiente** (módulo de infra-
  estructura, no matchmaking: bloqueado por la decisión de hashed-IP ledger del director).
- Revisión manual antes de pagar cualquier recompensa — **norma vigente** (runbook `docs/runbooks/collusion-review.md`:
  recomendación → segunda revisión → mayoría si difieren; el código emite evidencia, nunca sanciona).

## WebSocket Security

Frontera de transporte — validar origen, rate-limit, gestionar sesiones.

- **Origin validation**: whitelist de dominios en upgrade — previene CSWSH. El allowlist de *origen* conserva el comodín `*.vercel.app` a propósito: responde «desde dónde puede llegar la conexión»
- **SIWE domain**: lista **exacta** de autoridades (host, con puerto si no es el de por defecto) — responde «a qué dominio está ligada esta identidad». Un comodín aquí regalaría un dominio de autenticación válido a cualquiera; un preview que necesite iniciar sesión se declara por nombre en `SIWE_DOMAINS`
- **Rate limiting**: token bucket por conexión y por tipo de mensaje (`ws/rate-limiter.ts`), **también antes de autenticar**: pre-auth `auth` capacity 5 + refill 1/s; global 60 msg/min; `queue:join`/`queue:leave` capacity 3 + refill 1/s; `duel:choose` 2+1/s; `pong:paddle_input` 40+30/s (exenta del global); default 10+5/s. 3 violaciones → close `4003`
- **SIWE nonce**: server-side, consume en primer uso, invalida en disconnect — previene replay
- **Sessions**: 1 por address (replace con `4002`) + heartbeat 30s. Auth token NUNCA en query string
- **Validation**: schemas Zod en boundaries. Mensajes críticos at-least-once con ACK. Backpressure >64KB → skip

Ver [WS-SERVER-CONSTITUTION.md](../constitutions/WS-SERVER-CONSTITUTION.md) para las 7 propiedades del transport layer.

---

## Operator Wallet Security

> **Cambio de modelo (ADR-0022, 2026-10-25).** En el camino normal de mainnet el operator **no crea
duelos ni paga VRF**: eso lo hace el jugador con cuenta abstractada. Todo lo que sigue describe el
estado v1 (que aún corre en Saigon) y la capacidad de **break-glass**. Si lees esta sección como el
diseño de mainnet, estás leyendo el diseño antiguo.

**Estado v1 (el que corre hoy en Saigon):** la operator wallet crea duelos on-chain y paga el fee del
VRF — vector de mayor impacto después del contrato.

- **Volume caps**: Redis counter con TTL (tx/hour limit, default 100 — `operator/volume-cap.ts`)
- **Key rotation**: revocar `OPERATOR_ROLE` del signer viejo y grantear al nuevo (`grantRole`/`revokeRole` via `DEFAULT_ADMIN_ROLE`, multisig) — MVP: env var. Producción: KMS/HSM
- **Nonce queue**: cola serializada propia (`operator/nonce-queue.ts`) + persistencia Redis de inflight — startup sync con `getTransactionCount('pending')`
- **Balance monitoring**: 4-tier threshold (HEALTHY ≥5 / WARNING <5 / CRITICAL <1 / EMERGENCY <0.1 RON — `operator/balance-monitor.ts`) — en EMERGENCY dispara callback que pausa el matchmaking

**Estado objetivo (ADR-0022):** el operator queda para `emergencyCancel`, administración y el rol de
atestación de skill duels (separado en `ATTESTOR_ROLE`, ADR-0024). Su saldo de RON baja a un mínimo
operativo y las alertas de balance dejan de ser críticas para el juego.

Si se compromete: en v1 puede crear duelos falsos (inflando fees) pero **NO** puede robar fondos
(on-chain verificado). Mitigación: rotación inmediata.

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

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Primera versión normativa: invariantes de contrato, edge cases, modelo de confianza, anti-cheat, colusión, WS y operator wallet. |
| 1.2 | 2026-11-18 | Alineación post-ADR-0036 tras la entrevista de docs v3: la «Superficie de intents y expiración» queda reescrita como **superficie de cola** — `enterQueue` bloquea el stake con TTL, `createDuelFromQueue` consume la pareja atómicamente con el `msg.value` del VRF pagado por quien firma (el worker no firma nada del flujo de duelo), `leaveQueue`/`releaseExpiredEntry` son las dos salidas de la entrada, y la clasificación se congela en `skillAtMatch`. Verificado contra `CryptoDuelsVaultQueue.sol`. |
| 1.3 | 2026-11-18 | ADR-0038: «Orphan games» reescrita como «Desconexiones» — el reloj corre durante la desconexión (sin grace period); el handler de gracia era código muerto y se eliminó. La nota de historia ADR-0029→0038 reemplaza la que citaba `orphan-handler.ts`. |
| 1.1 | 2026-10-26 | Añade **`INV-NoDraw`** como invariante de seguridad: ningún duelo termina con ganador nulo, con el mecanismo de desempate por juego y la razón económica. Corrige **`INV-OrphanBothDisconnectedDraw`**: ambos desconectados ya no resuelve como empate por acuerdo (era un vector de colusión) sino por la regla del reloj. Corrige **`INV-StructFieldsAlignment`**: el `struct Duel` tiene **12 campos** y la constante `DUEL_FIELD` cubre 8; los índices 8-11 (`drawSeed`, `drawSeedStored`, `feeBpsAtMatch`, `skillAtMatch`) quedan sin centinela, documentado como deuda. |

---

## Superficie de cola y expiración (verificado 2026-11-18, ADR-0036)

El camino de emparejamiento por cola añade superficie que este documento cubre así:

- `enterQueue(gameType, tierId)` bloquea el importe del tier al entrar y crea una entrada con TTL:
  una entrada sin pareja caduca sola y el stake vuelve íntegro al balance (sin comisión, sin
  bounty — no hubo duelo ni servicio).
- `createDuelFromQueue(p1, p2, gameType, tierId)` es permisionless y consume ambas marcas
  atómicamente: una pareja no puede producir dos duelos. La firma la envía cualquiera de los dos
  jugadores con el `msg.value` del VRF; el worker no firma nada del flujo de duelo.
- `leaveQueue` y `releaseExpiredEntry(player)` son la salida del dueño y la salida permisionless de
  la entrada de cola, así que la entrada nunca se queda sin camino de salida — ni en pausa.
- El estado `EXPIRED` del duelo y `expireDuel` permisionless ya están descritos arriba; el duelo
  jugado tiene su propio par de salidas, y cada entidad (entrada de cola, duelo) tiene el suyo.
- La clasificación del juego se congela al emparejar: `setSkillGameType` no reclasifica duelos vivos
  (la snapshot `skillAtMatch` viaja con el duelo).
