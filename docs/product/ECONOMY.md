# CryptoDuels — Modelo Económico

> Currency: verified against codebase 2026-08-31.

## Tiers de Entrada (USDC)

| Tier | Monto | Fee (bps) | Fee % equiv. | Fee por duelo | Bote ganador |
|------|-------|-----------|:------------:|---------------|-------------|
| 1 | 1 USDC | 1000 bps | 10% | 0.20 USDC | 1.80 USDC |
| 2 | 5 USDC | 600 bps | 6% | 0.60 USDC | 9.40 USDC |
| 3 | 10 USDC | 500 bps | 5% | 1.00 USDC | 19.00 USDC |
| 4 | 25 USDC | 400 bps | 4% | 2.00 USDC | 48.00 USDC |
| 5 | 50 USDC | 300 bps | 3% | 3.00 USDC | 97.00 USDC |
| 6 | 100 USDC | 250 bps | 2.5% | 5.00 USDC | 195.00 USDC |

### Fórmula Canónica del Fee

```
pot = 2 × entryAmount                          // pot total del duelo
fee = pot × feeBps / 10000                      // fee en USDC (6 decimals)
prize = pot - fee                               // lo que recibe el ganador

Ejemplo Tier 2 (5 USDC, 400 bps):
  pot   = 2 × 5_000000 = 10_000000             // 10 USDC (6 decimals)
  fee   = 10_000000 × 400 / 10000 = 400000     // 0.40 USDC
  prize = 10_000000 - 400000 = 9_600000         // 9.60 USDC
```

**IMPORTANTE**: El fee se calcula sobre el **pot total** (2 × entry), NO sobre el entry individual. En Solidity se usa **basis points** (bps) para evitar decimales: `350 bps = 3.5%`.

*Los bps son orientativos. Se configuran en el contrato como `uint16 feeBps` en `TierConfig` y pueden ajustarse sin migrar fondos (UUPS upgradeable).*

## Distribución del Fee

```
Fee total (ej: 0.40 USDC en tier de 5 USDC)
├── 20% → Compra de RON (gobernanza Ronin)     = 0.08 USDC
├── 20% → Treasury del proyecto                 = 0.08 USDC
└── 60% → Operaciones y developers              = 0.24 USDC
```

| Destino | % del Fee | Propósito | Wallet |
|---------|-----------|-----------|--------|
| Compra RON | 20% | Gobernanza en la red Ronin | `feeReceiverRON` |
| Treasury | 20% | Reserva del proyecto | `feeReceiverTreasury` |
| Operaciones | 60% | Mantenimiento y developers | `feeReceiverOps` |

- El fee se cobra en USDC directamente en el contrato
- **`feeReceiverRON`** y **`feeReceiverTreasury`** son **INMUTABLES** — se fijan en `initialize()` y no pueden ser modificadas por nadie, ni siquiera el owner. Esto garantiza al usuario que los fondos destinados a RON y Treasury no pueden ser redirigidos.
- **`feeReceiverOps`** es la única wallet modificable (onlyOwner), por necesidad operacional (cambio de equipo, rotación de cuentas).
- La compra de RON se haría periódicamente (manual o via DEX en futuras iteraciones)

## Quién paga qué

ADR-0022: la plataforma no aporta cripto en ningún flujo.

| Concepto | Pagado por | Nota |
|----------|-----------|------|
| Gas de `deposit` / `withdraw` | Jugador | Las únicas 2 transacciones de su saldo |
| Gas de creación del duelo | Jugador que se une al intent | Sin operator en el camino de pago |
| Fee de VRF (>0,1 RON reales; se envían 1 RON y el oráculo devuelve el sobrante) | Jugador que se une, vía `msg.value` | El vault no adelanta ni retiene RON. Medido en Saigon el 2026-10-19: 0,02 y 0,1 RON son rechazados con `VRFRequestFailed` |
| Gas de resolución de skill duel | Quien reclama el resultado | Mecanismo en ADR-0024 |
| Gas del reembolso automático a los 10 minutos | Plataforma (keeper del worker) | Una transacción `expireDuel` por duelo colgado; permissionless, así que un tercero puede hacerlo si el keeper falla |
| Infraestructura (worker, RPC, hosting, subgraph) | Plataforma | Fuera de la cadena, sin exposición a precio de token |

El jugador paga en total: USDC de la entrada (con la comisión ya incluida en
el reparto del bote) + RON de gas y aleatoriedad. La plataforma ingresa el fee y
no adelanta nada.

### Reembolso cuando un duelo se queda colgado

Si la aleatoriedad no llega en **10 minutos**, el duelo se cancela y se devuelve
el dinero **automáticamente**, sin que el jugador haga nada. El reembolso no es
del 100 % y es a propósito:

| Concepto | Destino | Por qué |
|---|---|---|
| Comisión de entrada (misma que un duelo jugado, 8 % del bote) | Reparto 20/20/60 | La comisión se gana al emparejar, no al resolver: un reembolso completo sería una opción gratis sobre el matchmaking |
| Bounty de reembolso (0,10 USDC por defecto, máximo 0,5) | Quien ejecuta `expireDuel` | Paga el gas del reembolso con margen: **la plataforma no gasta nada**. Si el worker no lo hace, cualquier tercero gana lo mismo haciéndolo |
| Resto, a partes iguales | Los dos jugadores | Con la tabla canonica y el bounty fijo de 0,10: Nano devuelve **0,85 = 85 %**; Micro **4,65 = 93 %**; Standard **9,45 = 94,5 %**; Pro 95,8 %; Elite 96,9 %; Champion 97,45 %. Lo que le queda a la plataforma es la comision menos el bounty: 0,10 / 0,50 / 0,90 / 1,90 / 2,90 / 4,90.

El bounty nunca puede superar la mitad de lo que queda tras la comisión, así que
una configuración absurda no puede dejar a los jugadores sin nada. El ejecutor
recibe también los wei impares, para que no quede polvo atrapado.

**Invariante**: `CryptoDuelsVault` custodia solo USDC, nunca RON, y jamás gasta
de su propio saldo. Cualquier función que necesite `msg.value` lo recibe del
llamante en la misma transacción.

### Estado anterior (superseded por ADR-0022)

Hasta 2026-10-18 el operator creaba los duelos y pagaba el VRF: ~0,10 USD por
duelo, es decir ~200 USD/día a 2.000 duelos/día, con riesgo de quedarse sin RON.
Los documentos previos hablaban de un balance de RON en el contrato; el código
nunca lo tuvo — el operator enviaba `msg.value` directamente.

### Costes de Deployment (uno solo)

| Concepto | Coste | Nota |
|----------|-------|------|
| Deploy contratos (Proxy + Implementation) | **$0** | Ronin Developer Console sponsorea el gas de deployment |
| Fondeo de RON para VRF | **$0** | Lo paga cada jugador en su `joinDuel` (ADR-0022) |
| Cuenta de bundler (ERC-4337) | Coste operativo | Se paga por userOp enviado, no por gas del jugador |

### Palancas comerciales (opcionales, no arquitectura)

- **Gas Sponsoring de Ronin**: campaña con grant y cupo que cubriría `deposit()` y `withdraw()` para usuarios nuevos. Si se activa, es una mejora de conversión; si no, el jugador paga y la UI lo dice. Nunca se usa para crear duelos ni para el VRF.
- **Fiat On-Ramp**: Transak/Ramp/MoonPay integrados en Ronin. Los usuarios compran USDC con tarjeta sin salir de la app.
- **Revenue Share**: Programa de Ronin para revenue sharing por usuarios onboarded.

## Patrón de Balance/Escrow

```
1. Depositar (1 tx)     → USDC sale de wallet → balance[jugador] += amount
2. createDuel (0 tx*)   → balance[p1] -= entry, balance[p2] -= entry
                           escrow[duelId] = 2 × entry
3. Resolución VRF       → balance[ganador] += (escrow - fee)
                           fee se transfiere a las 3 wallets de fee
                           escrow[duelId] = 0
4. Retirar (1 tx)       → balance[jugador] -= amount → USDC vuelve a wallet

* El jugador no firma tx para jugar. El operator wallet envía createDuel().
```

**Nota**: Los fondos se bloquean en escrow al momento de `createDuel()`, NO en la resolución. El perdedor no necesita una deducción adicional — sus fondos ya fueron movidos a escrow. La resolución solo acredita al ganador y distribuye el fee.

**Ventajas:**
- El usuario paga gas solo 2 veces (depositar + retirar)
- Puede jugar múltiples partidas sin firmar transacciones
- Retiro disponible en cualquier momento, sin depender del backend

## Proyecciones (Ejemplo)

| Escenario | Duelos/día | Fee medio | Ingreso diario | Ingreso mensual |
|-----------|------------|-----------|----------------|-----------------|
| Arranque | 50 | 0.40 USDC | 20 USDC | 600 USDC |
| Crecimiento | 500 | 0.70 USDC | 350 USDC | 10,500 USDC |
| Madurez | 2,000 | 1.00 USDC | 2,000 USDC | 60,000 USDC |

*Solo orientativo. Depende de adopción, marketing, y mercado.*
