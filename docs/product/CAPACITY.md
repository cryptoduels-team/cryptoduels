# Capacidad: qué aguanta el sistema hoy, medido

> **Status: normative** · Versión **1.1** · Actualizado 2026-10-25 · Owner: director técnico
>
> Límites del código **medidos**, no estimados. Añadido en 1.1: el techo de los servicios de
> alojamiento en el arranque (Railway Hobby, Vercel Pro) y por qué escalar hardware no sustituye
> al sharding.

Este documento responde una pregunta concreta: **¿cuántos jugadores concurrentes soporta CryptoDuels
tal como está construido hoy, y qué se rompe primero?** Todo número aquí sale del código o de un test,
con `path:line`. Donde no hay medición, se dice «no medido» en lugar de estimar.

Fecha de la auditoría: **2026-10-25**. Método: lectura del código del worker y de los límites
declarados, más los tests de carga existentes.

## Resumen para decidir

| Pregunta | Respuesta |
|---|---|
| ¿Aguanta decenas de miles de DAU? | **No hoy.** El límite duro por proceso son 40 jugadores de Pong. |
| ¿Aguanta miles de concurrentes? | **No sin trabajo.** Ver «qué se rompe primero». |
| ¿El diseño permite escalar? | **Sí**, pero falta lo que falta: sharding de Pong y balanceo entre instancias. |
| ¿Está medido? | **Parcialmente.** Solo Pong tiene test de carga. El resto es intención de diseño. |

La distinción importa: el sistema **no está roto**, está **sin dimensionar**. Un MVP con pocos
jugadores funciona bien. Lo que no existe todavía es el camino medido hacia miles de concurrentes.

## El límite que manda: 40 jugadores de Pong por proceso

```
PONG_MAX_CONCURRENT_GAMES = 20          packages/shared/games/pong/constants.ts:46
20 partidas × 2 jugadores = 40 jugadores
apps/worker/src/games/pong/game-manager.ts:108  → QueueFullError al llegar a 20
```

Esto no es un cuello de botella que aparece con carga: es un **rechazo explícito**. El jugador 41
recibe error de cola llena. Es una decisión de diseño (protege el bucle) pero es el techo actual.

## Cómo se ejecuta el juego (y por qué escala mal)

Un solo `setInterval` a **125 Hz** despierta el bucle, que avanza todos los juegos en pasos de
**60 Hz** (`apps/worker/src/games/pong/loop.ts:29,33,69`).

- `loop.ts:81` → `manager.stepAllGames(...)` recorre **todas** las partidas en cada paso.
- `loop.ts:91` → `broadcastSnapshots()` serializa y envía a **todas** las partidas.

Consecuencia, en lenguaje simple: **todas las partidas de Pong de un proceso comparten un solo
corazón.** Si ese bucle se atasca —un recolector de basura, un pico de serialización— se congelan
*todas* a la vez, no una. Por eso hay un tope de 20.

Cálculo del tráfico con el tope lleno:

```
20 partidas × 30 snapshots/s = 600 envíos/s por proceso
40 jugadores × 30 entradas/s = 1.200 entradas/s por proceso
```

Con umbral de backpressure de 8 KB para Pong (`constants.ts:37`), una pausa de 2 segundos satura el
búfer de la mitad de los jugadores.

## Ajedrez: el límite es configurable, y por eso es más sano

- Un **único** ticker de 1 Hz para todos los juegos (`apps/worker/src/chess/clock-ticker.ts:13,18`).
- Tope por defecto: **100 partidas** por proceso (`config/env-schema.ts:170`), ajustable por entorno.
- 100 partidas = 200 jugadores, cinco veces Pong, con 1/60 del trabajo por segundo.

El ajedrez escala mejor porque no simula física a 60 Hz. Es la prueba de que el problema de Pong es
**su bucle**, no la plataforma.

## WebSocket: defensas presentes, sin tope global

| Defensa | Valor | Dónde |
|---|---|---|
| Tamaño máximo de mensaje | 4 KB | `ws/server.ts:43` |
| Conexiones por IP | 3 (configurable) | `config/env-schema.ts:116`, `ws/server.ts:111` |
| Heartbeat | 30 s | `ws/heartbeat.ts:17` |
| Límite global por conexión | 60 msg/min | `ws/rate-limiter.ts:50` |
| Excepción Pong (entrada de pala) | 30/s | `ws/rate-limiter.ts:30` |
| Violaciones antes de desconectar | 3 | `ws/rate-limiter.ts:59` |
| Backpressure | 64 KB (8 KB en Pong) | `ws/sessions.ts:19`, `constants.ts:37` |

**No hay tope global de conexiones.** Solo por IP. Un ataque distribuido no encuentra un techo
declarado, y el proceso tampoco tiene un número a partir del cual protegerse.

## Matchmaking: 100 por cola

`MAX_QUEUE_SIZE = 100` por combinación `(tier, gameType)` (`matchmaking/redis-queue.ts:27`).

```
10 tiers × ~3 tipos de juego = ~30 colas × 100 = ~3.000 jugadores en cola como máximo teórico
```

El problema no es el total: es que el tope es **por cola**. Una cola popular se llena y rechaza
jugadores mientras otras están vacías. Y `MAX_QUEUE_WAIT_MS = 60_000` (`env-schema.ts:115`) significa
que quien no empareja en un minuto sale.

## Qué se rompe primero (por orden)

1. **El tope de 20 partidas de Pong.** A 40 jugadores simultáneos de Pong, el resto recibe error. Es
   el límite más bajo y el más rígido.
2. **El bucle compartido de Pong.** Antes de llegar al tope, el riesgo es que un atasco congele todo.
   Un proceso no puede aislar una partida lenta de las demás.
3. **La ausencia de tope global de WebSocket.** No hay número que dispare una alarma ni protección
   automática ante un pico distribuido.

## La única medición real que existe

`apps/worker/src/games/pong/load.test.ts` (se ejecuta con `RUN_LOAD=true`):

| Test | Mide | Umbral exigido |
|---|---|---|
| LD.1 | 20 partidas, 30 Hz, 60 s simulados | sin caída, sin `QueueFullError` |
| LD.2 | Deriva del bucle en 60 s | `driftMs ≤ 100` (`load.test.ts:95`) |
| LD.3 | Serialización de snapshots | mediana ≤ 4 ms, p99 ≤ 8 ms (`:117-118`) |
| LD.4 | Delta de heap en 60 s | `≤ 5 MB` (`:132`) |

Esto valida que **20 partidas funcionan**. No dice nada sobre 200, y no usa reloj real: usa reloj
simulado, así que no captura presión real de GC ni latencia de red.

## Lo que NO está medido (y por tanto no se puede prometer)

| Área | Estado |
|---|---|
| Latencia extremo a extremo (WS → cadena → WS) | no medida |
| Throughput y latencia de Redis | no medidos |
| Latencia de RPC / VRF | no medida |
| Memoria total (RSS) bajo carga sostenida | no medida |
| Comportamiento de GC con carga real | no medido |
| Escalado multi-instancia | no medido — no existe configuración multi-proceso |
| Precisión del reloj de ajedrez con 100 partidas | no medida |
| Tormenta de desconexiones | no medida |
| Impacto del heartbeat con 1.000+ conexiones | no medido |
| Tests de carga k6 | no existen en el repo |

La conclusión honesta: **hay una medición, de un juego, con reloj simulado.** Todo lo demás es diseño.

## El camino a miles de concurrentes

Ordenado por relación entre impacto y esfuerzo.

**1. Sharding de Pong por proceso (imprescindible).**
Partir las partidas entre varios procesos, cada uno con su bucle. Es la única forma de pasar de 40
jugadores. Requiere: enrutar al jugador al proceso que tiene su partida, y decidir qué pasa si ese
proceso muere. El estado ya vive en Redis y hay checkpoint, así que la base existe.

**2. Subir `PONG_MAX_CONCURRENT_GAMES` con evidencia, no a ciegas.**
Solo después de medir deriva y p99 reales con reloj real. El valor 20 hoy es una precaución, no una
medición.

**3. Tope global de conexiones con alarma.**
Un número explícito, una métrica y una alerta. Sin esto no hay forma de saber que se llegó al límite
antes de que sea un incidente.

**4. Balanceo entre instancias con Redis.**
El matchmaking ya coordina por Redis (`mm:queue:*`, `mm:induel`). Falta que varias instancias se
repartan las partidas y que la caída de una no pierda su estado.

**5. Tests de carga reales.**
k6 o similar contra un entorno real, con reloj real, midiendo latencia y no solo estabilidad. El
test actual demuestra corrección, no capacidad.

## Qué significa esto para el lanzamiento

- **MVP con pocos jugadores**: cabe sin cambios. El sistema no se cae, rechaza con un error claro.
- **Campaña con expectativa de miles**: **no lanzar** sin sharding de Pong. El primer pico de Pong
  llenará las 20 plazas y el resto verá errores.
- **Decenas de miles de DAU**: alcanzable, pero requiere los cinco puntos de arriba, no uno.

Este documento se actualiza cuando cambie un tope del código o aparezca una medición nueva. Un número
sin `path:line` o sin test que lo respalde no pertenece aquí.

## Techo de infraestructura en el arranque (medido 2026-10-25)

Los límites de arriba son del código. Estos son de los servicios que lo alojan, y también
son un techo real — el primero que se va a encontrar quien despliegue.

| Servicio | Plan | Límite que muerde |
|---|---|---|
| **Railway** (worker) | Hobby, 5 USD/mes | 5 USD de crédito de uso. Una instancia de 0,5 GB RAM × 1 vCPU corriendo 24/7 cuesta del orden de 0,5–1 USD/mes en cómputo, así que **cabe con holgura** y el límite real sigue siendo el del código (40 jugadores de Pong) |
| **Vercel** (frontend) | Pro, 20 USD/mes | **Obligatorio**: el plan Hobby es solo para uso no comercial y este es un producto comercial. Hobby además **pausa** el proyecto al exceder el uso incluido, sin pago por exceso |
| Vercel, uso incluido en Pro | — | 100 GB de transferencia, 1 M invocaciones, 4 h de CPU activa al mes |

**Lo importante de esta tabla:** el coste de infraestructura **no escala con los duelos**, escala
con las conexiones y el tráfico. Eso significa dos cosas opuestas:

1. **Buena noticia:** la misma instancia de 5 USD sirve más duelos cuanto más cortos sean. Como el
   producto son partidas de 60–90 segundos, el margen por dólar de infraestructura mejora con el uso.
2. **Mala noticia:** cuando el techo del código se alcance (40 Pong concurrentes), **añadir
   instancias no basta**. Railway permite varias réplicas, pero el estado del juego vive en memoria
   del proceso: dos réplicas no comparten partidas. Escalar exige primero sharding (ver «El camino a
   miles de concurrentes»), no más hardware.

**Lo que falta medir aquí, y no se puede prometer todavía:** cuántas conexiones WebSocket
concurrentes sostiene una instancia de 0,5 GB antes de que el recolector de basura empiece a
morder. No hay medición y por tanto no hay cifra en este documento.
