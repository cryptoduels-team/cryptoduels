# CryptoDuels — Modelo Económico

> **Status: normative** · **Clase N** · Versión **1.2** · Aprobado 2026-11-18 · Owner: director de producto
>
> Este documento es la **única fuente de verdad** de tiers, comisión, reparto y reembolso. Ningún
> otro documento repite estos números: se enlaza aquí.
>
> Currency: verified against codebase and chain 2026-10-20 (tiers, escalera de fees,
> reparto, quién paga qué y coste marginal medido en Saigon). Actualizado 2026-10-25 con
> las dos monedas del jugador, las alternativas de pago de gas evaluadas, la asimetría
> del VRF y el punto de equilibrio sobre los planes reales de infraestructura.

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

ADR-0022 fija el modelo y ADR-0036 lo hace realidad en cadena: **el jugador paga TODO el
flujo on-chain — VRF, gas, RON — y la plataforma no aporta cripto en ningún flujo.** El worker
solo decide quién empareja con quién; **no firma nada**
(`apps/worker/src/ws/saga/create-duel-saga-steps.ts:21-24`).

| Concepto | Pagado por | Estado |
|----------|-----------|--------|
| Gas de `deposit` / `withdraw` | Jugador | **Implementado** (siempre fue así) |
| Gas de `enterQueue` / `leaveQueue` | Jugador | **Implementado** (ADR-0036) |
| Gas de creación del duelo (`createDuelFromQueue`) | Uno de los dos jugadores: quien envía la transacción | **Implementado** (ADR-0036 D2: permisionless, el worker no firma) |
| Fee de VRF (**0,2043 RON medido**, desglose en «Coste marginal por duelo») | El mismo jugador que envía la creación, vía `msg.value` | **Implementado** (ADR-0036 D3). El vault no adelanta ni retiene RON |
| Gas de liquidación de duelo de habilidad | Quien presenta la atestación | **Implementado, con matiz**: `settleSkillDuel` es permisionless, pero hoy lo presenta el worker, así que ese gas lo adelanta la plataforma (mecanismo en ADR-0024) |
| Gas del reembolso automático a los 15 minutos | Quien ejecuta `expireDuel` (keeper del worker) | **Implementado**, y se autofinancia con el bounty: la plataforma no gasta RON. Permissionless: si el keeper falla, cualquier tercero cobra lo mismo |
| Infraestructura (worker, RPC, hosting, subgraph) | Plataforma | Fuera de la cadena, sin exposición a precio de token |

La regla que lo resume: **en el flujo de azar, el jugador paga todo y nosotros nada**; en el flujo
de habilidad queda un único gas que hoy adelanta el worker (la liquidación), permisionless por
diseño — presentable por cualquiera — y único resto del modelo objetivo pendiente de cerrar.

En el modelo implementado el jugador paga en total: USDC de la entrada (con la
comisión ya incluida en el reparto del bote) + RON de gas y aleatoriedad, y la
plataforma ingresa el fee sin adelantar nada. **El estado «la plataforma adelanta el RON de
createDuel» quedó cerrado con ADR-0036**: el operator dejó de crear duelos y de enviar
`msg.value` en el camino de azar.

### Las dos monedas que el jugador necesita, y por qué son dos

En el modelo objetivo el jugador necesita **USDC y RON**. No es una comodidad ni
un descuido: es una decisión de custodia con una razón de seguridad.

| Moneda | Para qué | Dónde vive |
|---|---|---|
| **USDC** | La entrada del duelo | Dentro del vault, como saldo interno del jugador |
| **RON** | Gas de sus transacciones y la fee de aleatoriedad | En la wallet del jugador, **nunca** en el vault |

**Por qué el RON no entra al vault.** ADR-0022 lo descarta explícitamente. Guardar
RON obligaría a un segundo libro mayor dentro del contrato, a transferencias de
token nativo en el vault y a un bote de RON atractivo para un atacante. Cada
wallet con cripto de la plataforma es un honeypot y una superficie de ataque; si
no existe, no hay nada que robar. Consecuencia práctica: el vault custodia un solo
activo y su invariante contable se puede comprobar con una sola resta.

**Alternativas evaluadas y descartadas (2026-10-25):**

| Alternativa | Por qué se descarta |
|---|---|
| Que la plataforma subsidie el gas (modelo Pixels, Immutable) | Convierte el gas en coste de la plataforma, con exposición al precio de RON y un modo de fallo silencioso: si la wallet del operador se queda sin RON, los duelos dejan de resolverse y el jugador ve «esperando aleatoriedad» sin fin. Contradice el no-objetivo de `VISION.md` §6 |
| Que el jugador pague el gas en USDC, sin RON (paymaster) | Requiere un paymaster ERC-4337 operativo. Los EntryPoints v0.6 y v0.7 **están desplegados** en Ronin (verificado contra el RPC el 2026-10-25), pero su `eth_getTransactionCount` es **1**: nadie los ha usado. No hay bundler ni paymaster en producción. Queda como opción futura, no como plan |
| Gas sponsorship de Ronin vía Waypoint/Stash | Financia Ronin (global) o el estudio (local), no el jugador: es un subsidio con otro nombre. Además exige allowlist por contacto con Sky Mavis, cuotas definidas por contrato y función, y fecha de fin. Y la wallet que lo habilita es Waypoint/Stash, que ADR-0027 retiró del MVP |
| Que el vault guarde RON y pague el gas por el jugador | Segundo libro mayor, bote de RON atacable, y la plataforma vuelve a adelantar cripto |

### Quién paga la fee de aleatoriedad: la asimetría abierta

Con ADR-0036 el worker ya no firma nada: cuando el emparejador une a dos jugadores, **cualquiera
de los dos** puede enviar `createDuelFromQueue`, y quien lo hace paga **todo** el `msg.value`
del VRF y el gas de la creación. El otro jugador de la pareja no paga nada de oráculo. Las dos
transacciones que llegan tarde revierten: el contrato consume las marcas atómicamente y la
segunda encuentra la pareja ya consumida.

Eso es correcto en cuanto a *quién* lo paga (el jugador, no la plataforma) e
**incorrecto en cuanto a reparto**: dos jugadores que arriesgan lo mismo no pagan
lo mismo. Con los números medidos:

| Tier | Comisión | VRF | Lo paga | Peso sobre la comisión |
|---|---|---|---|---|
| Nano | 0,20 USDC | 0,0118 USD | Solo quien envía la creación | **5,9 %** |
| Micro | 0,60 USDC | 0,0118 USD | Solo quien envía la creación | 2,0 % |
| Standard | 1,00 USDC | 0,0118 USD | Solo quien envía la creación | 1,2 % |
| Champion | 5,00 USDC | 0,0118 USD | Solo quien envía la creación | 0,2 % |

En Nano, el jugador que envía la creación paga un **6 % más** que su rival, por la
misma partida y el mismo premio. En un producto de partidas de 60–90 segundos, el
jugador que sistemáticamente deja que el otro firme juega más barato. Esto se nota.

**Estado: deuda declarada, no defecto aceptado.** La corrección propuesta, que
requiere ADR porque cambia el reparto, es **cobrar el coste del oráculo al bote**
en lugar de a un jugador: el contrato descuenta la fee de aleatoriedad antes de
repartir el premio, y ambos la pagan proporcionalmente a su entrada. Ventajas: la
partida cuesta lo mismo a los dos, el bote sigue cuadrando, y no hace falta tocar
el modelo de custodia ni introducir RON en el vault. Coste: el premio del ganador
baja en la mitad de la fee de oráculo, lo que obliga a revisar si la comisión se
calcula antes o después de ese descuento.

Mientras esa decisión no se tome, la interfaz **debe** mostrar cuánto RON consume la
creación del duelo antes de confirmar, para que la asimetría al menos sea visible
y no una sorpresa en el recibo.

### Reembolso cuando un duelo se queda colgado

Si la aleatoriedad no llega en **15 minutos** (450 bloques a los 2,000 s medidos), el duelo se
cancela y se devuelve el dinero **automáticamente**, sin que el jugador haga nada. Ningún duelo
jugado admite reembolso: `expireDuel` y `cancelDuel` exigen estado ACTIVE, así que un duelo
RESUELTO no tiene camino de vuelta a dinero (ADR-0037).

El reembolso no es del 100 % y es a propósito:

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

### Reembolso de una entrada de cola que caduca

Una entrada de cola que nadie empareja caduca a los 10 minutos y **se devuelve entera**: no hubo
duelo, no se pidió aleatoriedad y no hay servicio que cobrar, así que no se retiene comisión ni se
paga bounty. El jugador puede sacarla cuando quiera con `leaveQueue`, incluso en pausa; y si no
vuelve, `releaseExpiredEntry(player)` la liquida de todos modos. Cualquiera puede llamarlo: el
escrow deja de depender de que el jugador regrese (ADR-0037).

Reentrar con una entrada caducada devuelve primero la apuesta anterior. Antes se sobrescribía la
marca sin devolverla y ese dinero quedaba varado sin dueño.

**Aplicado en cadena (2026-11-17, Saigon)**: `duelExpirationBlocks` pasó de 900 a **450** (15 min a
los 2,000 s medidos) con la tx `0x58aedf7a33804f35dd94fb203d59046786ce66f7c6400f09974732ca8cf7750c`.
Se forzó con `--force` porque 450 queda por debajo de la escalera de fallback (550): esa escalera
deja de poder liquidar antes del reembolso, aceptado en ADR-0037. [Errata 2026-11-21,
security-audit run-2: the 550-block ladder figure was wrong arithmetic — `FALLBACK_REVEAL_WINDOW = 200`
is a re-announce guard, not an execution delay; the ladder settles at ≈ 351 blocks (announce at
`createdBlock + 300`, reveal at `+ 50`, execution at `+ 1`), i.e. BEFORE the 450-block refund. Pinned
by `contracts/test/fallback-ladder-timing.test.ts`. The ADR-0037 decision stands unchanged.]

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
| Fondeo de RON para VRF | **$0** | ADR-0022 + ADR-0036 (vigente): lo paga el jugador que firma la creación vía `msg.value`. El operator dejó de crear duelos de azar; solo la liquidación de habilidad sigue saliendo de su wallet |
| Cuenta de bundler (ERC-4337) | Coste operativo | Se paga por userOp enviado, no por gas del jugador |

### Palancas comerciales (opcionales, no arquitectura)

Verificadas contra la documentación de Ronin el 2026-11-18. Estado tras la decisión de
VISION §5 (solo wallet de firma propia, sin Stash en el MVP):

| Palanca | Estado | Condición |
|---|---|---|
| **Gas Sponsoring** | **Bloqueada por decisión de producto** | Solo aplica a wallets Stash (keyless); la wallet de extensión del MVP no es elegible. Revive únicamente si se reabre la puerta a Stash con una razón estructural nueva |
| **Fiat On-Ramp (enlace externo)** | Papel, fase 2 | Un enlace a Transak/MoonPay donde el jugador compra USDC (y RON para gas) con tarjeta en SU wallet; el KYC lo hace el proveedor, no la plataforma, así que no toca la exclusión de «no KYC» de `VISION.md` §6 (esa exclusión es sobre custodiar fiat nosotros). El modal integrado in-app es de Stash/Privy y sigue la misma condición que Gas Sponsoring |
| **Proof of Distribution** (antes «Revenue Share») | **Palanca activa para mainnet** | Programa vigente de Ronin: registras los contratos en el Developer Console y Ronin paga RON cada época según la actividad on-chain que generan. Compatible con todo el MVP (sin wallet social, sin custodia); el RON que ingresa es justo lo que paga el gas del operator y la infraestructura. Acción concreta: registrar el vault al llegar a mainnet. La fórmula por época se verifica al registrarnos |

### Coste de infraestructura y punto de equilibrio

La infraestructura es el **único** coste que paga la plataforma, y es el que fija el
punto de equilibrio. Los números de abajo son los planes vigentes medidos el
2026-10-25, no estimaciones.

| Servicio | Plan | Coste/mes | Qué incluye y por qué ese plan |
|---|---|---|---|
| **Railway** (worker) | Hobby | **5 USD** | 5 USD de crédito de uso incluido. Los servicios de Railway **nunca se duermen**, que es requisito de un WebSocket persistente. El plan gratuito posterior a la prueba deja **1 servicio con 1 vCPU y 0,5 GB de RAM**: no alcanza para worker + Redis |
| **Vercel** (frontend) | Pro | **20 USD** | **Obligatorio, no opcional**: el plan Hobby de Vercel es *«for personal, non-commercial use»* y este es un producto comercial. Además, Hobby **pausa** el proyecto al exceder el uso incluido, sin opción de pago por exceso |
| RPC de Ronin | — | 0 USD | Endpoint público suficiente en el arranque; los proveedores de pago se evalúan cuando la carga lo exija |
| **Total mínimo** | | **25 USD/mes** | |

**Punto de equilibrio:**

| Tier | Comisión por duelo | Duelos/mes para cubrir 25 USD |
|---|---|---|
| Nano | 0,20 USDC | **125** |
| Micro | 0,60 USDC | **42** |
| Standard | 1,00 USDC | **25** |
| Champion | 5,00 USDC | **5** |

En Nano son **cuatro duelos al día**. El punto de equilibrio no es el problema del
negocio; el problema es el margen por duelo en el tier más bajo, donde el VRF se
come un 6 % de la comisión (ver «Quién paga la fee de aleatoriedad»).

**Dos observaciones que conviene tener escritas:**

1. **Vercel no puede alojar el worker en ningún plan.** Es serverless, con un
   máximo de 300 s por ejecución. Un WebSocket necesita un proceso vivo. Por eso
   la separación worker (Railway) / frontend (Vercel) no es una preferencia: es la
   única forma que funciona.
2. **El coste de infraestructura no escala con los duelos**, escala con las
   conexiones y el tráfico. Es decir, el margen mejora con el uso: la misma
   instancia de 5 USD sirve más duelos cuanto más pequeños sean, hasta que el
   techo por proceso (ver `CODE-STATE.md` §7) obligue a añadir instancias **con
   reparto de partidas**, no solo más hardware.

## Patrón de Balance/Escrow

```
1. Depositar (1 tx por jugador)  → USDC sale de wallet → balance[jugador] += amount
2. enterQueue (1 tx por jugador) → balance[jugador] -= entry, escrow += entry
3. createDuelFromQueue (1 tx, la firma UNO de los dos jugadores)
                                → escrow mantiene ambos stakes; el duelo nace ACTIVE
                                  y el firmante paga el VRF con msg.value
4. Resolución VRF               → balance[ganador] += (escrow - fee)
                                  fee se transfiere a las 3 wallets de fee
                                  escrow[duelId] = 0
5. Retirar (1 tx)               → balance[jugador] -= amount → USDC vuelve a wallet

* Estado ADR-0036 (el que corre): el jugador firma su entrada en la cola y uno de
  los dos jugadores firma la creación con la fee de aleatoriedad. El worker solo
  decide el emparejamiento y notifica; no firma transacciones de duelo.
```

**Nota**: Los fondos se bloquean en escrow al momento de `enterQueue()`, NO en la resolución. El perdedor no necesita una deducción adicional — sus fondos ya fueron movidos a escrow. La resolución solo acredita al ganador y distribuye el fee.

**Ventajas:**
- El usuario paga gas en cada transacción propia: depositar, entrar en la cola, y quien firma la
  creación paga además el VRF; retirar es la cuarta
- Puede jugar múltiples partidas sin firmar transacciones
- Retiro disponible en cualquier momento, sin depender del backend

## Proyecciones (Ejemplo)

| Escenario | Duelos/día | Fee medio | Ingreso diario | Ingreso mensual |
|-----------|------------|-----------|----------------|-----------------|
| Arranque | 50 | 0.40 USDC | 20 USDC | 600 USDC |
| Crecimiento | 500 | 0.70 USDC | 350 USDC | 10,500 USDC |
| Madurez | 2,000 | 1.00 USDC | 2,000 USDC | 60,000 USDC |

*Solo orientativo. Depende de adopción, marketing, y mercado.*

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Primera versión normativa. Fija tiers, escalera de comisiones, reparto 20/20/60, reembolso por expiración y coste marginal medido en cadena. |
| 1.1 | 2026-10-25 | Añade: las dos monedas que el jugador necesita y por qué el RON nunca entra al vault; las cuatro alternativas de pago de gas evaluadas y descartadas, con su razón; la asimetría abierta de la fee de aleatoriedad en `joinDuel`, con la corrección propuesta y su coste; y el punto de equilibrio sobre los planes reales de Railway Hobby y Vercel Pro, con la advertencia de que Hobby prohíbe el uso comercial. |
| 1.2 | 2026-11-18 | Revalidación con el director: tabla de tiers y bounty de 0,10 USDC confirmados sin cambios (verificados en cadena). **El jugador paga todo: VRF, gas, RON — la plataforma no aporta cripto en ningún flujo**: «Quién paga qué» reescrito al estado real de ADR-0036 (el worker no firma; la única excepción on-chain es la liquidación de habilidad, permisionless pero presentada hoy por el worker); asimetría del VRF reformulada al flujo de cola (la paga quien envía la creación); patrón balance/escrow actualizado; la nota «el operator adelanta RON» queda cerrada como historia. Palancas comerciales reescritas con su estado real verificado contra docs de Ronin: Gas Sponsoring bloqueada por la decisión de wallet del MVP (solo Stash); Fiat On-Ramp al papel en su única variante compatible (enlace externo, KYC del proveedor); Revenue Share renombrada a Proof of Distribution y promovida a palanca activa para mainnet (registrar el vault en el Developer Console). |
