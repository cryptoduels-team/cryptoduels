# CryptoDuels — Visión y alcance

> **Status: normative** · **Clase N** · Versión **3.0** · Aprobado 2026-11-18 · Owner: director de producto
>
> Este documento responde **qué es el producto y qué no es**. No describe arquitectura ni
> implementación. Si algo de aquí choca con otro documento, este gana y el otro se corrige.
>
> Cambiar este documento exige un ADR nuevo y un bump de versión. No se edita el pasado.
>
> **v3.0** revalida la v2.0 con el director tras un mes de operación real en Saigon y
> añade la autonomía como principio de visión. El historial completo vive en §12.

---

## 1. El producto en una frase

> **Una web sencilla donde depositas USDC y juegas partidas cortas de juegos que ya conoces
> contra otra persona. La plataforma pone la mesa y cobra una comisión. No juega.**

## 2. Problema

Jugar por dinero con un desconocido en web3 hoy exige confiar en alguien: el operador de la
plataforma, un contrato sin auditar, o un backend que decide el resultado.

Pero el problema real que este producto ataca es otro, y es de producto, no de tecnología: **los
proyectos web3 de juego se enredan en ideas ambiciosas que no saben o no pueden construir, y
terminan con juegos malos.** El fallo típico es no conseguir separar la parte de ganar dinero de
la parte de jugar: el juego se convierte en un envoltorio del mecanismo financiero, y entonces no
es ni buen juego ni buen producto financiero.

CryptoDuels nace de esa observación, sostenida durante años: **¿por qué no existe una plataforma
más simple donde la gente pueda jugar y mover el dinero de forma más simple?**

## 3. La idea central: el juego es el juego, el dinero es el dinero

Esta es la decisión de producto que define el proyecto. Todo lo demás se deriva de ella.

- El **juego** es corto, simple y conocido. Su trabajo es ser divertido y justo.
- El **dinero** es un depósito en USDC que se mueve cuando el juego termina. Su trabajo es ser
  seguro, visible y retirable.
- La plataforma **no mezcla los dos**. No hay moneda del juego, no hay puntos canjeables, no hay
  recompensas que dependan de jugar más, no hay economía interna que manipular.

Un juego simple con dinero real encima. Nada más.

## 4. Qué es y qué no es la plataforma

**CryptoDuels no es una casa de apuestas.** No usa terminología de apuestas. No hay un "la casa
siempre gana", porque no hay casa: hay dos jugadores que arriesgan lo mismo y uno se lleva el
bote menos la comisión.

La plataforma **pone la mesa**: la web, el sistema de emparejamiento, el contrato que custodia el
dinero, los juegos ya construidos. Y **cobra una comisión sobre cada duelo**. No aporta cripto, no
cubre pérdidas, no paga premios de su bolsillo.

### 4.1 Qué significa "no interfiere en el resultado"

Esta frase es central y hay que hacerla precisa, porque es fácil de malinterpretar.

La plataforma **no apuesta contra el jugador, no gana cuando el jugador pierde, y no tiene ningún
incentivo económico para elegir un ganador.** La comisión es idéntica gane quien gane: si ganas tú
o si gana tu rival, la plataforma cobra exactamente lo mismo. Esa simetría no es una promesa de
buena fe; es un hecho comprobable en la tabla de comisiones y en el contrato.

Dentro de esa neutralidad, hay dos papeles distintos según el tipo de juego:

| Tipo de juego | Qué hace la plataforma | Por qué sigue siendo imparcial |
|---|---|---|
| **Azar** (Cara o Cruz, Mayor o Menor, Piedra-Papel-Tijera, Dados) | Nada. El resultado lo produce un oráculo de aleatoriedad y lo calcula el contrato | No hay decisión humana en el resultado; cualquiera puede recomputarlo |
| **Habilidad** (Pong, Ajedrez) | **Arbitra**: registra la partida y aplica las reglas del juego | Cobra lo mismo gane quien gane, y la partida queda registrada de forma auditable |

La analogía correcta es la de un **árbitro**, no la de un jugador: un árbitro aplica el reglamento y
no puede favorecer a nadie porque su pago no depende del resultado.

**Consecuencia normativa:** como en los juegos de habilidad la plataforma sí aplica las reglas, el
jugador debe poder comprobar que se aplicaron bien. Mientras esa comprobación no exista, el
resultado de un juego de habilidad es **arbitrado, no demostrado**, y así debe presentarse en la
interfaz y en la documentación. Ver §8.

## 5. Audiencia

**Hoy — el jugador cripto con mínima autonomía.** Quien ya juega en Ronin o se mueve con
solvencia mínima en cripto: tiene una wallet de Ronin, sabe conseguir USDC y algo de RON para el
gas. No hace falta ser experto: el producto se resume en conectar la wallet, depositar, elegir
juego y tier, entrar en la cola y jugar. La barrera de entrada es **operativa** (conseguir el USDC
y el RON), no de complejidad: jugar, ganar, perder y retirar es simple.

**Potencial — cualquiera.** La simplicidad del producto le da potencial para llegar a gente de
cualquier sector y cualquier ámbito, porque la idea es simple y no exige conocimientos de web3
para entender lo que pasa una vez dentro. Esa puerta más ancha no es una promesa con fecha:
mientras el acceso sea solo con wallet, el público real es el cripto-autónomo.

**Sin jugador secundario.** No hay una audiencia de primera y otra de segunda: los juegos de
azar y los de habilidad van **en el mismo paquete, igual de importantes y desde el principio**.
Cada jugador elige por preferencia: quien siente que puede ganar más duelos por lo que hace va
a Ajedrez y Pong; quien prefiere el azar directo va a los juegos deterministas. La plataforma no
jerarquiza los tipos de juego.

**No es audiencia:** quien busca casino (ruleta, slots, blackjack, crash). Ver §6.

**Acceso (decisión vigente).** Solo wallet de Ronin de firma propia, normalmente la extensión
de navegador: es lo más directo y lo más sencillo para empezar en el MVP (ADR-0027). Sin wallet
social ni registro con plataformas tipo Google o GitHub: el sistema funciona enteramente sobre
Web3 y **no mantiene base de datos de usuarios**. Ampliar esa puerta no es deuda pendiente:
solo se reabre con una razón estructural nueva, no por un sprint suelto.

## 6. No-objetivos

Estos no son "para después": son **exclusiones de diseño**. Añadirlos exige reescribir este
documento, no una tarea en el backlog.

| No-objetivo | Por qué |
|---|---|
| Ser la casa (aceptar apuestas contra la plataforma) | Cambia el modelo de riesgo, la regulación y la propuesta de valor |
| Juegos de casino: ruleta, blackjack, slots, crash | Convierte el producto en lo que dice no ser |
| Terminología de apuestas en la interfaz o la documentación | El glosario normativo de `SPEC.md` §3 la prohíbe |
| Custodia de claves del jugador | La plataforma nunca debe poder firmar por el usuario |
| Que la plataforma aporte cripto en cualquier flujo de mainnet | Es un honeypot de tesorería y un modo de fallo silencioso (ADR-0022) |
| Economía interna: moneda del juego, puntos, recompensas por jugar | Rompe §3: mezcla el juego con el dinero |
| Torneos, ligas y brackets | Requieren reglas propias de emparejamiento y premios; no son el MVP |
| Token propio | Sin utilidad definida; se decide en otro documento si alguna vez existe |
| Apuestas de terceros / espectadores | Multiplica la superficie regulatoria |
| KYC y custodia fiat | Fuera de alcance mientras no haya obligación legal aplicable |
| Cuentas de usuario propias de la plataforma | El sistema funciona enteramente sobre Web3, sin base de datos de usuarios (§5); una capa de cuentas la reintroduciría junto a su carga de custodia y regulación |

## 7. Principios de producto

Invariantes de experiencia. Si una feature los rompe, la feature está mal.

1. **Simple por fuera.** La partida se entiende sin explicación: juegos conocidos, reglas conocidas,
   una pantalla, un resultado. La complejidad vive en la ingeniería, nunca en la cara del jugador.
2. **Partidas cortas.** Una partida dura del orden de **60–90 segundos**. Es una horquilla, no un
   cronómetro: los duelos deterministas suelen resolver en menos (entrar, esperar al VRF, ver el
   resultado), y un enfrentamiento igualado puede extenderse un poco (muerte súbita en Pong).
   Lo que no existe por diseño es la partida larga: todos los juegos, incluidos Pong y Ajedrez,
   se juegan con reloj corto.
3. **El dinero se prueba, no se afirma.** Todo estado financiero enlaza a su transacción on-chain.
4. **El resultado no se anuncia antes de estar confirmado.** La notificación por WebSocket es una
   optimización de latencia, nunca la fuente de verdad.
5. **Retirar siempre es posible.** Ni una pausa, ni un incidente, ni un backend caído pueden
   bloquear el retiro.
6. **Una cifra manda por pantalla.** Bote, saldo y temporizador no se estiman.
7. **La comisión es explícita antes de comprometer dinero.** Sin letra pequeña ni cargo sorpresa.
8. **El jugador sabe si juega contra una persona o contra un bot.** El modo práctica es visible y
   no mueve dinero.
9. **Ningún flujo depende de que la plataforma aporte cripto** (ADR-0022).
10. **Los juegos de azar se resuelven on-chain; los de habilidad, con registro auditable.** Mover
    al backend un cálculo que puede ser on-chain es un anti-patrón prohibido.
11. **CryptoDuels trabaja para nosotros, no nosotros para CryptoDuels.** La plataforma funciona
    24/7 de forma autónoma: la plataforma solo pone la mesa — la infraestructura — y mientras esa
    infraestructura viva, jugar debe ser posible entre jugadores sin intervención de nadie. Cada
    modo de fallo conocible tiene un mecanismo de recuperación que se ejecuta solo: un duelo
    atascado expira a los 15 minutos y remite los fondos, y el jugador solo asume unos céntimos
    de comisión y VRF — nunca el dinero atrapado. La acción manual (un botón de recuperación) es
    el último recurso, nunca el mecanismo. Lo único que puede impedir jugar queda fuera del
    alcance de la plataforma: la capacidad de la infraestructura y ataques como un DoS.

## 8. Métricas de éxito

Definiciones normativas. Las metas numéricas se fijan en cada fase y **no** se inventan aquí.
Una excepción: la fila de duelos expirados, cuya meta se fija aquí mismo porque no mide el
rendimiento de una fase sino la promesa de autonomía (§7.11).

| Métrica | Definición | Meta |
|---|---|---|
| Duelos completados | Duelos que llegan a `RESOLVED` sobre duelos creados | `[PENDIENTE]` |
| Duración de partida (p95) | Desde el inicio de la partida hasta su resolución, por juego | `[PENDIENTE]` — la horquilla es 60–90 s (§7.2) |
| Tiempo de emparejamiento (p95) | Desde `joinQueue` hasta `match:found`, por tier | `[PENDIENTE]` |
| Duelos expirados | Duelos que llegan a `EXPIRED` sobre creados | **< 1 %** — es la métrica de salud del oráculo y de la promesa de autonomía: cada duelo expirado es un jugador que vio fallar la promesa (§7.11) |
| Retiro exitoso | `withdraw` confirmado on-chain / solicitado | `[PENDIENTE]` |
| Retención D7 | Jugadores que vuelven a jugar dentro de 7 días | `[PENDIENTE]` |
| Coste por duelo | Gas + VRF por duelo completado, medido en RON y en USD | `[PENDIENTE]` — **condición de viabilidad**, ver abajo |

**Sobre el coste por duelo.** No es una aspiración: es la condición que decide si el negocio
existe. Debe ser **estrictamente menor que la comisión media**, o cada duelo pierde dinero. El
número se calcula con la comisión real de `ECONOMY.md` y el gas medido en `RONIN.md`; mientras no
esté calculado, esta fila es una deuda bloqueante para mainnet, no un pendiente cualquiera.

## 9. Criterios de lanzamiento

### MVP en testnet (Saigon)

- Un duelo de cada juego activo completado de punta a punta, con dos wallets reales.
- Retiro funcionando con el worker apagado.
- Expiración y reembolso ejecutados por una cuenta ajena al worker.
- Cero hallazgos high/critical abiertos en el análisis estático de los contratos de fondos.

### Mainnet

Todo lo anterior, más:

- **ADR-0022 cerrado**: el jugador paga gas y VRF con cuenta abstractada; la plataforma no aporta
  cripto en ningún flujo (decisión del director, 2026-10-25).
- Auditoría externa de los contratos de fondos completada.
- Owner en multisig, no en EOA.
- Términos, privacidad y jurisdicción publicados.
- Los ítems marcados como blocker en `PRE-MAINNET-CHECKLIST.md` cerrados.
- **Operación probada en el tiempo, no solo en el día bueno**: al menos 30 días consecutivos de
  operación en Saigon con jugadores reales, cero incidentes de fondos, y la métrica de duelos
  expirados < 1 % sostenida. Un lanzamiento demostrado solo por un día de pruebas exitosas
  demuestra que funciona cuando todo va bien, no que funciona.
- **Despliegue del MVP**: una instancia de worker, con límites medidos y publicados. El diseño de
  escalado horizontal existe y está documentado; no se despliega hasta que la carga lo exija.

## 10. Escala

Requisito de **diseño**, no de despliegue inicial:

- El sistema debe estar **diseñado** para decenas de miles de jugadores activos diarios y miles de
  concurrentes en pico. Es primordial, y va de la mano con la infraestructura: el código escalable
  sin servidores no crece, y los servidores sin código escalable colapsan por mucho balanceador
  y caché que haya delante. Las dos cosas se trabajan en simultáneo.
- **Lo que es responsabilidad del código**: idempotencia, atomicidad, estado compartible (colas en
  Redis, no en la memoria del proceso), y las prácticas que hacen posible añadir capacidad sin
  rehacer el núcleo. Un proyecto sin ellas es imposible de escalar por mucha infraestructura que
  se pague.
- **Lo que es responsabilidad de la infraestructura**: capacidad de servidores, workers, CDN,
  balanceo — Cloudflare, Railway, Vercel, lo que proceda. Es una compra, no un refactor: cuando
  la carga lo exija, se paga. No depende del código y no se resuelve con código.
- El **MVP se despliega en una sola instancia** de worker, con límites medidos (conexiones,
  partidas concurrentes, colas) y un plan escrito de escalado horizontal.
- Toda decisión que haga imposible ese escalado sin reescribir el núcleo es un defecto de diseño,
  no una optimización futura.
- Los límites reales de hoy y lo que impide escalar viven en [`CODE-STATE.md`](CODE-STATE.md) §7-8.
  Lo que el sistema **debe** cumplir para crecer está en [`CAPACITY.md`](CAPACITY.md).
- **El anti-patrón aquí es la sobreingeniería**: diseñar para la escala no es construir la escala
  antes de tiempo. Lo que se exige hoy es que el diseño no cierre puertas; lo que se despliega hoy
  es lo mínimo que la carga justifica.

## 11. Qué NO decide este documento

- Arquitectura técnica, stack y versiones → `STACK.md`, `ARCHITECTURE.md`.
- Números de economía (tiers, comisiones, reparto) → `ECONOMY.md`.
- Reglas de cada juego → `GAMES.md`.
- Invariantes de seguridad y modelo de confianza → `SECURITY.md`.
- Estado de implementación y roadmap → `PHASES.md`, `PRE-MAINNET-CHECKLIST.md`.
- Qué está implementado hoy → el código, no la documentación.

## 12. Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Primera versión normativa. Describía el producto desde el argumento técnico de confianza verificable. |
| 2.0 | 2026-10-25 | Reescrita desde la visión del director: simplicidad, y separar el juego del dinero. Añade la idea central (§3), precisa qué significa "no interfiere" (§4.1), fija la duración máxima de partida en 60–90 s para todos los juegos (§7.2), amplía la audiencia a quien no tiene wallet (§5) y convierte el coste por duelo en condición de viabilidad (§8). |
| 3.0 | 2026-11-18 | Entrevista de revalidación con el director. §1 confirmada viva. §5 reescrita: audiencia real de hoy es el jugador cripto con mínima autonomía (barrera operativa, no de complejidad); sin jugador secundario (azar y habilidad en el mismo paquete); sin wallet social ni registro — el sistema no mantiene base de datos, y ampliar la puerta no es deuda pendiente. §6: nuevo no-objetivo de cuentas de usuario propias. §7.2: 60–90 s es horquilla, no cronómetro. §7.11 (nuevo): CryptoDuels trabaja para nosotros, no nosotros para CryptoDuels — autonomía 24/7 como principio de visión. §8: meta cero-excusas fijada — duelos expirados < 1 %. §9: nuevo criterio de operación probada en el tiempo (30 días consecutivos en Saigon con jugadores reales). §10: escala reescrita — responsabilidad del código (idempotencia, atomicidad, estado compartible) vs responsabilidad de la infraestructura (capacidad se compra, no se programa), y el anti-patrón de sobreingeniería. |

### Las cuatro decisiones que originan la v2

Registradas aquí porque cada una cierra una contradicción que la v1.0 dejaba abierta.

1. **Duración uniforme.** El ajedrez no cabe en 60–90 segundos con reloj normal. Se decide que
   **todos** los juegos, incluidos Pong y Ajedrez, se juegan con reloj corto. La promesa de partida
   corta es uniforme y no admite excepciones.
2. **Resultados en juegos de habilidad.** La plataforma arbitra, no juega. La imparcialidad se
   sostiene en la simetría de la comisión (cobra lo mismo gane quien gane) y en el registro
   auditable de la partida. La verificación pública del replay y el proceso de disputa son deuda
   declarada, no un olvido; hasta que existan, el resultado es arbitrado, no demostrado.
3. **Comisión.** La tabla de `ECONOMY.md` manda y no cambia. La visión no promete un porcentaje
   concreto; describe la comisión como "pequeña" sin fijar una cifra aquí, para que el número viva
   en un solo documento.
4. **Audiencia.** La puerta de entrada no asume conocimientos de web3. El MVP no la cumple todavía
   (ADR-0027 limita a wallets de firma propia); la brecha se declara en §5.
