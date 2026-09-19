# CryptoDuels — Modelo Económico

> Currency: verified against codebase 2026-08-31.

## Tiers de Entrada (USDC)

| Tier | Monto | Fee (bps) | Fee % equiv. | Fee por duelo | Bote ganador |
|------|-------|-----------|:------------:|---------------|-------------|
| 1 | 1 USDC | 500 bps | 5% | 0.10 USDC | 1.90 USDC |
| 2 | 5 USDC | 400 bps | 4% | 0.40 USDC | 9.60 USDC |
| 3 | 10 USDC | 350 bps | 3.5% | 0.70 USDC | 19.30 USDC |
| 4 | 25 USDC | 300 bps | 3% | 1.50 USDC | 48.50 USDC |
| 5 | 50 USDC | 250 bps | 2.5% | 2.50 USDC | 97.50 USDC |
| 6 | 100 USDC | 200 bps | 2% | 4.00 USDC | 196.00 USDC |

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

## Coste Operacional por Duelo

| Concepto | Coste | Pagado por |
|----------|-------|------------|
| VRF request | ~0.02 RON (~$0.08 USD) | Operator wallet |
| Gas de `createDuel` | ~0.001 RON (~$0.004 USD) | Operator wallet |
| VRF fee (service + callback gas) | ~0.02 RON (~$0.08 USD) | Contrato (RON balance) |
| **Total por duelo** | **~$0.10 USD** | **Cubierto por el fee** |

Incluso el tier más bajo (1 USDC, fee = 0.10 USDC) cubre los costes operacionales.

**Nota sobre VRF**: Ronin VRF NO usa suscripciones. El contrato CryptoDuelsVault paga directamente con `msg.value` al llamar `_requestRandomness()`. El coste incluye: service charge ($0.01 USD en RON) + gas del callback. El oracle refunde gas no usado. El contrato debe mantener un balance de RON para VRF requests — el operator wallet debe recargarlo periódicamente.

### Costes de Deployment (uno solo)

| Concepto | Coste | Nota |
|----------|-------|------|
| Deploy contratos (Proxy + Implementation) | **$0** | Ronin Developer Console sponsorea el gas de deployment |
| Fondeo inicial RON del contrato (para VRF) | ~5-10 RON | Para cubrir VRF requests de los primeros duelos |

### Oportunidades de Reducción de Costes

- **Gas Sponsoring**: Ronin ofrece un programa para sponsorear gas de usuarios con Keyless Wallet (Waypoint). Grant de hasta $20k disponible. Podríamos cubrir `deposit()` y `withdraw()` para nuevos usuarios.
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
