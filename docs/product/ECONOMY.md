# CryptoDuels — Modelo Económico

> **Status: normative** · Versión **1.0** · Aprobado 2026-10-25 · Owner: director de producto
>
> Este documento es la **única fuente de verdad** de tiers, comisión, reparto y reembolso. Ningún
> otro documento repite estos números: se enlaza aquí.
>
> Currency: verified against codebase and chain 2026-10-20 (tiers, escalera de fees,
> reparto, quién paga qué y coste marginal medido en Saigon).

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

Ejemplo Tier 2 (5 USDC, 600 bps):
  pot   = 2 × 5_000000 = 10_000000             // 10 USDC (6 decimals)
  fee   = 10_000000 × 600 / 10000 = 600000     // 0.60 USDC
  prize = 10_000000 - 600000 = 9_400000         // 9.40 USDC
```

> **Errata corregida (2026-10-25).** Este ejemplo decía «Tier 2 (5 USDC, **400 bps**)» y calculaba
> 0,40 USDC de comisión y 9,60 de premio, contradiciendo la tabla de tiers de este mismo documento
> (Micro = 600 bps). La tabla es la correcta; el ejemplo describía la economía de otro tier.

**IMPORTANTE**: El fee se calcula sobre el **pot total** (2 × entry), NO sobre el entry individual. En Solidity se usa **basis points** (bps) para evitar decimales: `350 bps = 3.5%`.

*Los bps son orientativos. Se configuran en el contrato como `uint16 feeBps` en `TierConfig` y pueden ajustarse sin migrar fondos (UUPS upgradeable).*

## Distribución del Fee

```
Fee total (ej: 0.60 USDC en tier de 5 USDC)   // Tier 2 = 600 bps, ver tabla canónica
├── 20% → Compra de RON (gobernanza Ronin)     = 0.12 USDC
├── 20% → Treasury del proyecto                 = 0.12 USDC
└── 60% → Operaciones y developers              = 0.36 USDC
```

| Destino | % del Fee | Propósito | Wallet |
|---------|-----------|-----------|--------|
| Compra RON | 20% | Gobernanza en la red Ronin | `feeReceiverRON` |
| Treasury | 20% | Reserva del proyecto | `feeReceiverTreasury` |
| Operaciones | 60% | Mantenimiento y developers | `feeReceiverOps` |

- El fee se cobra en USDC directamente en el contrato
- **`feeReceiverRON`** y **`feeReceiverTreasury`** son **INMUTABLES** — se fijan en `initialize()` y no pueden ser modificadas por nadie, ni siquiera el owner. Esto garantiza al usuario que los fondos destinados a RON y Treasury no pueden ser redirigidos.
- **`feeReceiverOps`** es la única wallet modificable (onlyOwner), por necesidad operacional (cambio de equipo, rotación de cuentas).

> **Consecuencia normativa (2026-10-25).** Si los receptores inmutables se inicializan con una
> wallet temporal, **no existe forma de corregirlo sin desplegar un vault nuevo**: no hay función de
> cambio, y un upgrade no puede saltarse `immutable`/`initialize()` sin reescribir el almacenamiento.
> Por tanto: un vault cuyo `feeReceiverRON` o `feeReceiverTreasury` apunte a una wallet provisional
> **se considera mal desplegado y no se usa en producción**. El despliegue de mainnet exige que esas
> dos wallets sean las definitivas (multisig de tesorería) **antes** de llamar a `initialize()`.
> En Saigon, mientras ambas apunten al EOA del deployer, ese vault es de staging y no es candidato a
> mainnet. Ver `ENVIRONMENTS.md` y `PRE-MAINNET-CHECKLIST.md` B1.
- La compra de RON se haría periódicamente (manual o via DEX en futuras iteraciones)

## Quién paga qué

ADR-0022 fija el modelo: la plataforma no aporta cripto en ningún flujo. La tabla
describe el **modelo objetivo** y marca por fila si ya está implementado.
`createDuelIntent` y `joinDuel` existen en
`contracts/contracts/CryptoDuelsVaultIntents.sol`, pero **nada en `apps/` ni en
`packages/` las llama**: el worker sigue creando duelos con `createDuel`, que es
`onlyRole(OPERATOR_ROLE)` y paga el operator (`apps/worker/src/duels/creator.ts`,
`value: vrfFee`). Ver `PRE-MAINNET-CHECKLIST.md` A20.

| Concepto | Pagado por | Estado |
|----------|-----------|--------|
| Gas de `deposit` / `withdraw` | Jugador | **Implementado** (siempre fue así) |
| Gas de creación del duelo | Jugador que se une al intent | **Objetivo**: hoy lo paga el operator en `createDuel` |
| Fee de VRF (**0,2043 RON medido**, desglose en «Coste marginal por duelo») | Jugador que se une, vía `msg.value` | **Objetivo**: hoy lo paga el operator. El vault no adelanta ni retiene RON |
| Gas de resolución de skill duel | Quien reclama el resultado | **Objetivo**: hoy lo paga el operator. Mecanismo en ADR-0024 |
| Gas del reembolso automático a los 10 minutos | Quien ejecuta `expireDuel` (keeper del worker) | **Implementado**, y se autofinancia con el bounty: la plataforma no gasta RON. Permissionless: si el keeper falla, cualquier tercero cobra lo mismo |
| Infraestructura (worker, RPC, hosting, subgraph) | Plataforma | Fuera de la cadena, sin exposición a precio de token |

En el modelo objetivo el jugador paga en total: USDC de la entrada (con la
comisión ya incluida en el reparto del bote) + RON de gas y aleatoriedad, y la
plataforma ingresa el fee sin adelantar nada. **Hoy, en el camino que corre, la
plataforma sí adelanta**: el operator envía `msg.value` en `createDuel` y
recupera ese RON con el fee en USDC, así que asume el precio de RON entre la
transacción y el cobro.

### Reembolso cuando un duelo se queda colgado

Si la aleatoriedad no llega en **10 minutos**, el duelo se cancela y se devuelve
el dinero **automáticamente**, sin que el jugador haga nada. El reembolso no es
del 100 % y es a propósito:

| Concepto | Destino | Por qué |
|---|---|---|
| Comisión de entrada (la del duelo jugado según la escalera: 10 % del bote en Nano, 6 % Micro, 5 % Standard, 4 % Pro, 3 % Elite, 2,5 % Champion) | Reparto 20/20/60 | La comisión se gana al emparejar, no al resolver: un reembolso completo sería una opción gratis sobre el matchmaking |
| Bounty de reembolso (0,10 USDC por defecto, máximo 0,5) | Quien ejecuta `expireDuel` | Paga el gas del reembolso con margen: **la plataforma no gasta nada**. Si el worker no lo hace, cualquier tercero gana lo mismo haciéndolo |
| Resto, a partes iguales | Los dos jugadores | Con la tabla canonica y el bounty fijo de 0,10: Nano devuelve **0,85 = 85 %**; Micro **4,65 = 93 %**; Standard **9,45 = 94,5 %**; Pro 95,8 %; Elite 96,9 %; Champion 97,45 %. Lo que le queda a la plataforma es la comision menos el bounty: 0,10 / 0,50 / 0,90 / 1,90 / 2,90 / 4,90. |

El bounty nunca puede superar la mitad de lo que queda tras la comisión, así que
una configuración absurda no puede dejar a los jugadores sin nada. El ejecutor
recibe también los wei impares, para que no quede polvo atrapado.

**Verificado en cadena (2026-10-20, Saigon)**: duelo tier 1 de 1 USDC creado en
el bloque 56 627 817 y expirado a los 310 bloques por una cuenta ajena, sin
participación del worker. La cadena pagó **0,85 USDC a cada jugador (85 %) y
0,10 USDC al ejecutor**, con `totalEscrow` bajando exactamente el bote de
2 USDC. Transacción:
[`0x0075829a…cb7e0`](https://explorer.saigon.roninchain.com/tx/0x0075829a9cc743d24ed09a783f4ffd31bf68675f2b2d5e60960f35de212cb7e0).
El crédito queda en el saldo interno del jugador (patrón *pull*): retirarlo es
un `withdraw()` aparte, cubierto por su propio test.

**Invariante**: `CryptoDuelsVault` custodia solo USDC, nunca RON, y jamás gasta
de su propio saldo. Cualquier función que necesite `msg.value` lo recibe del
llamante en la misma transacción.

### Coste marginal por duelo (medido 2026-10-20)

Ninguna cifra de esta tabla es una estimación: el fee se leyó del coordinador con
`estimateRequestRandomFee(500_000, 31 gwei)` en Saigon y en mainnet, y el gas de
un recibo real.

| Concepto | RON | USD a RON $0,0579 | Origen |
|---|---|---|---|
| Service charge del VRF (fijo en USD: $0,01, convertido a RON por el oráculo) | 0,1702 | $0,0099 | término constante de `estimateRequestRandomFee` |
| Gas de callback del VRF (1,1 M gas × 31 gwei) | 0,0341 | $0,0020 | término lineal del mismo fee |
| **Fee de VRF total** | **0,2043** | **$0,0118** | medido en Saigon y en mainnet |
| Gas de `createDuel` (473.906 gas × 31 gwei) | 0,0147 | $0,0009 | `gasUsed` de un recibo on-chain (bloque 56.567.466) |
| **Total por duelo de azar** | **0,2190** | **$0,0127** | |

El `gasPriceToFulfill` es `block.basefee + vrfGasPriceOffset()` (offset 30 gwei
por defecto), así que solo la fila de gas del VRF se mueve con el offset; el
service charge no. La fila de `createDuel` es una cota: el cuerpo actual añade
una escritura de `feeBpsAtMatch`, del orden de 20 k gas (~0,0006 RON). Los skill
duels no pagan VRF en el camino normal, solo si hay empate.

Equivalencias: a 2.000 duelos/día son **438 RON/día ≈ $25/día ≈ $760/mes**. Al
máximo de RON de los últimos 12 meses ($0,3839, 21-oct-2025) el mismo consumo
sería ~$168/día; al mínimo ($0,0455, 29-jul-2026) ~$20/día.

### Estado anterior (superseded por ADR-0022)

Hasta 2026-10-18 el operator creaba los duelos y pagaba el VRF. Los documentos
de entonces hablaban de un balance de RON en el contrato; el código nunca lo
tuvo — el operator enviaba `msg.value` directamente.

> **Errata (2026-10-20).** Esta sección decía antes «~0,02 RON por request
> (~$0,08 USD)» y «~0,10 USD por duelo, ~200 USD/día a 2.000 duelos/día». Los
> tres números eran falsos a la vez, por dos errores independientes:
>
> 1. **0,02 RON era solo el gas del modelo pre-hardfork** (22 gwei × 1 M gas) y
>    omitía el service charge, que hoy domina el fee: 0,1702 de 0,2043 RON.
> 2. **$0,08 implicaba un RON a $4,00** (0,08 ÷ 0,02). RON tocó su máximo
>    histórico en $4,45 (25-mar-2024) y en los últimos 12 meses no pasó de
>    $0,3839. Lo desfasado era la conversión, no el coste.
>
> Efecto neto: el coste real es **~8× más barato en dólares** que lo documentado
> ($0,0127 frente a $0,10) y **~10× más caro en RON** (0,219 frente a 0,02).
> La decisión de ADR-0022 no dependía de la magnitud —depende de que el modo de
> fallo silencioso y el honeypot de RON del operator desaparecen— pero la cifra
> usada para justificarla estaba inflada 8×.

### Costes de Deployment (uno solo)

| Concepto | Coste | Nota |
|----------|-------|------|
| Deploy contratos (Proxy + Implementation) | **$0** | Ronin Developer Console sponsorea el gas de deployment |
| Fondeo de RON para VRF | **$0** (objetivo) | ADR-0022: lo paga cada jugador en su `joinDuel`. **Hoy el operator envía `msg.value` en `createDuel`** (~0,22 RON por duelo), así que su wallet necesita saldo hasta que A20 cierre |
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

* Estado v1 (el que corre): el jugador no firma tx para jugar porque el operator
  wallet envía `createDuel()`. Bajo ADR-0022 el paso 2 se parte en dos
  transacciones del propio jugador (`createDuelIntent` + `joinDuel`), firmadas
  con session key.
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
