# CryptoDuels — Especificación normativa

> **Status: normative** · **Clase N** · Versión **2.1** · Aprobado 2026-11-18 · Owner: director de producto
>
> Este documento es el **contrato del producto**. Define alcance, dinero, juegos, estados y modelo
> de confianza. Todo lo demás lo desarrolla o lo implementa; nada lo contradice.
>
> Cambiar una regla de aquí exige ADR nuevo + bump de versión. No se edita el pasado.

---

## 1. Qué es CryptoDuels

Una plataforma P2P de duelos con USDC sobre Ronin. Dos jugadores con la misma entrada compiten en
un juego; el ganador recibe el bote menos la comisión. Los fondos viven en un contrato; el
resultado de los juegos de azar lo produce un oráculo y lo calcula el contrato.

El emparejamiento no pasa por un servidor: el jugador entra en una **cola de emparejamiento por
juego y tier pagando su stake** (`enterQueue`), y cuando el emparejador une a dos jugadores de la
misma cola, el contrato crea el duelo. Una entrada de cola sin pareja caduca sola y el stake
vuelve al balance del jugador — sin comisión y sin bounty (ADR-0036).

La plataforma es **intermediaria, no casa**: no apuesta, no cubre pérdidas, no paga premios de su
bolsillo, y no aporta cripto en ningún flujo de mainnet.

Visión, no-objetivos y criterios de lanzamiento: [`VISION.md`](VISION.md).

## 2. Alcance del MVP

El MVP en pocas palabras: **entrar a CryptoDuels y que se cumpla la visión** — entrar, conectar tu
billetera, seleccionar el juego y el tier, emparejarte con otro jugador, disputar el duelo y listo:
ganas el premio o lo pierdes, lo que proceda.

**Incluido:**

- Depósito y retiro de USDC sin depender del backend.
- Emparejamiento por juego y tier, en cola: una entrada por jugador con su stake pagado.
- Cinco juegos: tres de azar (CoinFlip, Dice, Higher/Lower) y dos de
  habilidad (Ajedrez, Pong). No puede haber menos, no tiene que haber más: ese es el MVP
  y no se mueve de ahí.
- Comisión sobre el bote, repartida a tres receptores.
- Expiración con reembolso permissionless si la resolución no llega.
- Historial de duelos y verificación del resultado contra la cadena. El jugador tiene que
  poder ver su historial de duelos **en todo momento**: no es una función complicada y no se
  difiere.

**Excluido del MVP** (ver `VISION.md` §6): torneos, token propio, apuestas de terceros, KYC,
custodia fiat, juegos de casino. Los excluidos se mantienen en el papel como posibilidad futura,
no como trabajo pendiente: si algún día surge la razón, se reabren con ADR; hasta entonces están
prácticamente excluidos.

## 3. Glosario normativo

Términos canónicos. Usar estos; los de la columna derecha están prohibidos en documentación y UI.

| Término | Definición | No usar |
|---|---|---|
| **Duelo** | Competición P2P entre dos jugadores con la misma entrada y un ganador | match, partida, ronda |
| **Tier** | Nivel de entrada en USDC que fija el tamaño del bote | nivel, stake, apuesta |
| **Bote** (`pot`) | `2 × entrada`, el total en escrow durante el duelo | pozo, jackpot |
| **Entrada de cola** (`queue entry`) | Un jugador en la cola de un juego y tier, con su stake en escrow | intent, intención de duelo |
| **Bote** (`pot`) | `2 × entrada`, el total en escrow durante el duelo | pozo, jackpot |
| **Comisión** (`fee`) | Porcentaje del bote que retiene la plataforma, en bps sobre el bote | rake, corte, comisión de casa |
| **Premio** (`prize`) | `bote − comisión`; lo que recibe el ganador | ganancia, payout |
| **Emparejamiento** | Proceso de unir dos jugadores del mismo juego y tier | pairing, matching |
| **Escrow** | USDC bloqueado on-chain durante un duelo activo | depósito retenido |
| **Expiración** | Cierre de un duelo sin resultado tras el plazo, con reembolso parcial | cancelación automática |
| **Bounty** | Importe fijo en USDC que cobra quien ejecuta la expiración | recompensa, propina |
| **Atestación** | Firma pre-autorizada que permite liquidar un duelo de habilidad | oráculo de resultado |
| **VRF** | Función aleatoria verificable que produce la semilla del juego | RNG, oráculo (vago) |
| **Semilla** (`seed`) | `uint256` producido por el VRF; única fuente de azar | random, número aleatorio |
| **Juego de azar** | Resultado determinado por la semilla, calculado on-chain | juego VRF, chance game |
| **Juego de habilidad** | Resultado determinado por las acciones de los jugadores | skill game (en UI) |
| **Modo práctica** | Partida contra un bot que no mueve dinero | partida gratis |

## 4. Modelo de dinero

### 4.1 Tiers y comisión

Tabla **canónica**. Ningún otro documento puede repetir estos números; se enlaza aquí.

| Tier | Nombre | Entrada (USDC) | Comisión (bps) | Comisión | Bote | Premio |
|---|---|---|---|---|---|---|
| 1 | Nano | 1 | 1000 | 0,20 | 2 | 1,80 |
| 2 | Micro | 5 | 600 | 0,60 | 10 | 9,40 |
| 3 | Standard | 10 | 500 | 1,00 | 20 | 19,00 |
| 4 | Pro | 25 | 400 | 2,00 | 50 | 48,00 |
| 5 | Elite | 50 | 300 | 3,00 | 100 | 97,00 |
| 6 | Champion | 100 | 250 | 5,00 | 200 | 195,00 |

Fórmula canónica:

```
bote     = 2 × entrada
comisión = floor(bote × bps / 10000)     // división entera, USDC 6 decimales
premio   = bote − comisión                // absorbe el redondeo, sin fugas
```

La comisión se calcula **sobre el bote**, nunca sobre la entrada individual.

### 4.2 Reparto de la comisión

| Receptor | % | Mutabilidad |
|---|---|---|
| Compra de RON (gobernanza de red) | 20 % | **Inmutable** tras `initialize()` |
| Tesorería del proyecto | 20 % | **Inmutable** tras `initialize()` |
| Operaciones y desarrollo | 60 % | Modificable por el admin |

Los dos receptores inmutables son una garantía verificable para el jugador. Consecuencia
normativa: **deben configurarse con las wallets definitivas antes de inicializar**. Un vault cuyo
receptor inmutable apunta a una wallet temporal se considera mal desplegado y no se usa en
producción.

### 4.3 Ciclo del dinero

```
1. Depósito       wallet → balance interno del jugador
2. Entrada en cola balance[jugador] −= entrada, escrow += entrada (ADR-0036)
3. Emparejamiento  escrow mantiene ambos stakes; el duelo nace ACTIVE
4. Resolución     escrow −= bote, premio → balance[ganador], comisión → reparto
5. Retiro         balance −= importe, wallet recibe USDC
```

Reglas:

- El stake se toma **al entrar en la cola**, no al crear el duelo (ADR-0036): quien está en la
  cola ya pagó.
- Una entrada de cola que caduca sin pareja devuelve el stake **íntegro** al balance del jugador:
  sin comisión y sin bounty (ADR-0037).
- El contrato usa **patrón pull** para la comisión: se acumula por receptor y se reclama.
- El contrato **custodia solo USDC**. Nunca retiene RON ni gasta de su propio saldo.
- El retiro **nunca** se pausa.

### 4.4 Expiración y reembolso

Si no hay resolución tras `duelExpirationBlocks`, cualquier cuenta puede ejecutar `expireDuel`.

| Concepto | Destino |
|---|---|
| Comisión del tier | Reparto 20/20/60 (se gana al emparejar, no al resolver) |
| Bounty (0,10 USDC por defecto, máx. 0,5) | Quien ejecuta la expiración |
| Resto, a partes iguales | Los dos jugadores |

| Tier | Devolución por jugador | % de su entrada |
|---|---|---|
| Nano | 0,85 | 85,0 % |
| Micro | 4,65 | 93,0 % |
| Standard | 9,45 | 94,5 % |
| Pro | 23,95 | 95,8 % |
| Elite | 48,45 | 96,9 % |
| Champion | 97,45 | 97,45 % |

Restricciones normativas:

- El bounty **nunca** puede superar la mitad de lo que queda tras la comisión.
- El ejecutor recibe también los wei impares, para que no quede polvo atrapado.
- La expiración es **permissionless**: si el keeper del worker falla, cualquier tercero cobra lo
  mismo.
- Un duelo **no** se reembolsa íntegro. Retener la comisión es deliberado: un reembolso completo
  sería una opción gratuita sobre el emparejamiento.

### 4.5 Quién paga qué

| Concepto | Pagador | Estado en mainnet |
|---|---|---|
| Gas de depósito y retiro | Jugador | Requisito |
| Gas de creación del duelo | Uno de los dos jugadores: quien envía `createDuelFromQueue` | Requisito (ADR-0022, ADR-0036) |
| Fee del VRF | El mismo jugador que envía la creación, vía `msg.value` | Requisito (ADR-0022, ADR-0036) |
| Gas de liquidación de duelo de habilidad | Quien reclama | Requisito (ADR-0024) |
| Gas de la expiración | Quien ejecuta, cubierto por el bounty | Requisito |
| Infraestructura (worker, RPC, hosting, indexador) | Plataforma | Fuera de cadena |

**Invariante de negocio:** en mainnet la plataforma no aporta cripto en ningún flujo. El operator
existe solo para break-glass y administración.

## 5. Catálogo de juegos

Columna `Estado` es normativa: `activo` = jugable con dinero, `especificado` = reglas aprobadas sin
implementar, `histórico` = retirado.

| ID | Juego | Familia | Cola | Resolución | Estado |
|---|---|---|---|---|---|
| 0 | Cara o Cruz | azar | única | `(seed >> 8) % 2` elige portador; `seed % 2` la cara | activo |
| 1 | Dados | azar | única | `distinctPair(seed, 6)`; mayor gana | activo |
| 2 | Higher/Lower | azar | única | `distinctPair(seed, 100)`; mayor gana | activo |
| 3 | Ajedrez | habilidad | por juego | Worker + atestación, `replayHash` on-chain | activo |
| 4 | Pong | habilidad | por juego | Worker autoritativo, `replayHash` on-chain | activo |
| 5 | Piedra-Papel-Tijera | azar | única | `distinctPair(seed, 3)`; cíclico mod-3 | **histórico** (retirado 2026-10-25; ver `GAMES.md`) |

Reglas de familia:

- **Juegos de azar**: el jugador **no** elige el juego. Una cola única por tier maximiza velocidad
  y añade sorpresa. El juego se decide **una vez por pareja**, no por jugador.
- **Juegos de habilidad**: el juego sí importa. Cola separada por juego y tier.
- **Sin empates, en ningún juego** (regla normativa, detalle en [`GAMES.md`](GAMES.md)):
  - Juegos de azar: `distinctPair` garantiza valores distintos. El empate es imposible por
    construcción matemática.
  - Pong: reloj a cero con marcador desigual → gana el que va por delante; empatados → punto de oro;
    punto de oro agotado (45 s) → ganador aleatorio on-chain via `resolveSkillDraw`.
  - Ajedrez: si se alcanza cualquier posición de tablas (`stalemate`, `insufficient_material`,
    `threefold_repetition`, 50 movimientos), **gana quien tenga más tiempo restante en su reloj**.
  - **No existe** un estado de duelo para el empate ni una ruta de reembolso por empate. Un duelo
    estancado sin final se cierra con `expireDuel` (permissionless, reembolso proporcional), no con
    azar.

**Regla de diseño obligatoria:** si un juego puede resolverse con la semilla, **debe** resolverse
on-chain. Mover ese cálculo al backend es un anti-patrón de seguridad prohibido.

**Regla de duración (normativa, `VISION.md` §7.2):** toda partida dura del orden de **60–90
segundos**. Es una horquilla, no un cronómetro: los duelos deterministas suelen resolver en menos,
un enfrentamiento igualado puede extenderse un poco. Lo que no existe por diseño es la partida
larga: un duelo que no puede resolverse en ese orden no entra en el catálogo. Para los juegos de
habilidad esto implica reloj corto, y la ventana de resolución del contrato se dimensiona contra
ese techo, no contra la duración de una partida de ajedrez convencional.

**Estado de cumplimiento de esta regla (medido 2026-11-18):**

| Juego | Tope actual | ¿Cumple 90 s? |
|---|---|---|
| Pong | `GAME_DURATION_MS = 60_000` (`packages/shared/src/games/pong/physics.ts:53`) | Sí |
| Ajedrez | `CHESS_TIME_LIMIT_MS = 60_000` (`apps/worker/src/config/env-schema.ts:169`) | Sí |
| Ajedrez + desconexión | el reloj sigue corriendo durante la desconexión (ADR-0038) | Sí |

La desconexión no pausa el reloj ni suma gracia (ADR-0038): quien se cae, vuelve con esos
segundos ya descontados; si su reloj llega a cero desconectado, el rival gana por timeout.
Con eso la regla de duración pasa de «parcialmente implementada» a **implementada**, sin
excepciones ni asteriscos.

**Regla de imparcialidad (`VISION.md` §4.1):** la comisión es idéntica gane quien gane, de modo que
la plataforma no tiene incentivo económico sobre el resultado. En los juegos de habilidad la
plataforma **arbitra** (registra la partida y aplica las reglas); no juega. Mientras el replay no
sea verificable por el jugador, el resultado de un juego de habilidad es **arbitrado, no
demostrado**, y así debe presentarse en la interfaz y en la documentación. Ver §7.

Reglas detalladas, animaciones y sistema de plugins: [`GAMES.md`](GAMES.md).

## 6. Máquina de estados del duelo

Enum on-chain canónico: `NONE, ACTIVE, RESOLVED, CANCELLED, EXPIRED`.

| Estado | Cómo se llega | Efecto sobre el dinero | Quién puede provocarlo |
|---|---|---|---|
| `NONE` | Estado inicial; el duelo no existe | Nada | — |
| `ACTIVE` | Emparejamiento une dos entradas de cola del mismo juego y tier | Escrow ya contiene ambos stakes; ambos jugadores marcados `inDuel` | El emparejador, al unir dos entradas pagadas (ADR-0036) |
| `RESOLVED` | Callback VRF válido, o liquidación de habilidad con atestación | Premio al ganador, comisión al reparto, escrow a 0 | Contrato, en respuesta al oráculo o a la liquidación |
| `CANCELLED` | Cancelación por timeout o emergencia administrativa | Devolución **íntegra** a ambos balances | Jugador del duelo, o admin en emergencia |
| `EXPIRED` | `expireDuel` tras `duelExpirationBlocks` | Comisión retenida + bounty + resto a partes iguales | **Cualquiera** (permissionless) |

Reglas de transición:

- `ACTIVE` es el único estado desde el que se puede resolver, cancelar o expirar.
- Un callback VRF sobre un duelo que ya no está `ACTIVE` es **no-op silencioso**: ni revierte el
  estado, ni paga dos veces.
- Un duelo en `RESOLVED`, `CANCELLED` o `EXPIRED` es terminal.
- `inDuel` se libera en toda transición de salida de `ACTIVE`.
- La cancelación administrativa de emergencia devuelve el 100 %; la expiración, no. Son mecanismos
  distintos con economías distintas.

## 7. Modelo de confianza

| Dimensión | Confianza | Quién decide | Verificable por el jugador |
|---|---|---|---|
| Custodia de fondos | Trustless | El contrato | Sí, leyendo el contrato |
| Resultado de juegos de azar | Trustless | El contrato, a partir de la semilla del oráculo | Sí, en el evento `DuelResolved` |
| Resultado de juegos de habilidad | **Trusted, auditable** | El worker, con `replayHash` on-chain | Parcial: hash registrado, replay no público en MVP |
| Emparejamiento | Trusted | El worker | No |
| Notificaciones en tiempo real | Trusted, no autoritativo | El worker | Se corrige contra la cadena |
| Comisión y reparto | Trustless | El contrato | Sí |

Consecuencias normativas:

- **El backend es un facilitador optimista.** Si miente o falla, lo peor que ocurre es que no se
  crean duelos o no llegan notificaciones. Nunca puede robar fondos ni alterar un resultado de azar.
- **El frontend verifica contra la cadena.** El WebSocket acelera; el evento on-chain es la verdad.
- En juegos de habilidad el worker **sí** determina el resultado. Por eso se liquidan con atestación
  pre-autorizada y `replayHash`, y por eso el flujo de disputa es deuda declarada, no un olvido.

Modelo de amenazas y edge cases: [`SECURITY.md`](SECURITY.md), [`security/threat-model.md`](../security/threat-model.md).

## 8. Emparejamiento

- Colas **estrictamente por juego y tier**. No hay emparejamiento entre tiers distintos.
- Razón: equidad competitiva. Dos jugadores que compiten por el mismo bote deben arriesgar lo mismo
  y pagar la misma comisión.
- Emparejar entre tiers distintos reduciría el tiempo de espera y **se rechaza** por esa razón.
  Decisión registrada en [ADR-0014](../adr/0014-same-tier-matching.md).
- Si no hay pareja, el jugador espera o sale de la cola. No se degrada a un tier vecino.
- La desconexión no expulsa inmediatamente: hay un periodo de gracia que preserva la posición FIFO.

Detalle: [`constitutions/MATCHMAKING-CONSTITUTION.md`](../constitutions/MATCHMAKING-CONSTITUTION.md).

## 9. Requisitos no funcionales

| Requisito | Enunciado |
|---|---|
| Retiro | Debe funcionar con el worker apagado, la plataforma pausada o en incidente |
| Fuente de verdad | El evento on-chain. La notificación es solo latencia |
| Idempotencia | Un callback o evento duplicado no puede mover dinero dos veces |
| Contabilidad | `sum(balances) + sum(escrows) + sum(comisiones acumuladas) == balance USDC del contrato`, tras toda operación |
| Unicidad | Un jugador no puede estar en dos duelos a la vez |
| Escala de diseño | Decenas de miles de DAU y miles de concurrentes en pico (ver `VISION.md` §10) |
| Escala de despliegue MVP | Una instancia de worker con límites medidos y publicados |

Invariantes formales: [`SECURITY.md`](SECURITY.md) §Invariantes.

## 10. Mapa de fuentes de verdad

Un hecho vive en **un** documento. Si dos documentos discrepan, gana el de esta tabla.

| Hecho | Documento dueño |
|---|---|
| Qué es el producto, no-objetivos, criterios de lanzamiento | `VISION.md` |
| Alcance, glosario, dinero, catálogo, estados, confianza | **este documento** |
| Tiers, comisión, reparto, reembolso, coste por duelo | `ECONOMY.md` |
| Reglas de juego, animaciones, plugins | `GAMES.md` |
| Invariantes, edge cases, checklist de auditoría | `SECURITY.md` |
| Stack, versiones, dependencias | `STACK.md` |
| Componentes, flujo, decisiones técnicas | `ARCHITECTURE.md` |
| Direcciones, configuración y estado de cada red | `ENVIRONMENTS.md` |
| Fases y criterios de salida (no el estado de implementación) | `PHASES.md` |
| Gate de mainnet | `PRE-MAINNET-CHECKLIST.md` |
| Convenciones de código y UI | `CONVENTIONS.md` |
| Ecosistema Ronin (RPC, gas, VRF, SDKs) | `RONIN.md` |
| Decisiones con alternativas descartadas | `docs/adr/` |
| Invariantes por módulo | `docs/constitutions/` |

## 11. Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Primera versión normativa. Sustituye el índice monolítico anterior. Fija alcance, dinero, catálogo, máquina de estados y modelo de confianza. |
| 1.1 | 2026-10-25 | Añade dos reglas que la visión v2.0 hace normativas: duración máxima de partida 60–90 s para todos los juegos (§5), con su estado real de cumplimiento medido, y la regla de imparcialidad por simetría de comisión (§5, §7). Corrige las referencias a `VISION.md` que la renumeración desplazó. |
| 1.2 | 2026-10-25 | Catálogo reducido a **cinco** juegos: RPS pasa a `histórico` (§5). Añade la regla **«sin empates»** con el mecanismo de cada juego: Pong con punto de oro y azar on-chain como último recurso, ajedrez resuelto por reloj, y duelo estancado cerrado por `expireDuel` permissionless (§5). Sustituye la regla anterior, que permitía registrar un empate como `RESOLVED` con resultado `draw`. |
| 2.0 | 2026-11-18 | Revalidación con el director + alineación con ADR-0036/0037: §1 reescrita al flujo de cola por jugador (enterQueue con stake pagado; la entrada caduca sola y devuelve íntegro). §2: el MVP en pocas palabras («entrar y que se cumpla la visión»); cinco juegos confirmados sin más ni menos; historial de duelos confirmado como requisito de primer día. §3: «entrada de cola» al glosario, «intent» a la columna prohibida. §4.3: ciclo del dinero con el stake pagado al entrar en cola. §6: ACTIVE nace del emparejamiento de dos entradas pagadas. |
| 2.1 | 2026-11-18 | ADR-0038 cierra la brecha de duración: la desconexión ya no suma gracia — el reloj del ajedrez corre durante la desconexión. La tabla de cumplimiento pasa de «parcialmente implementada» a **implementada**, sin excepciones. |
