# CryptoDuels — Fases hacia producción

> **Status: normative** · **Clase N** · Versión **2.2** · 2026-10-26 · Owner: director de producto
>
> Este documento define **en qué orden se construye y cómo se sabe que una fase está terminada**. No
> es una lista de tareas ni un registro de progreso.
>
> **Regla de este documento:** cada fase se define por **lo que debe ser verdad al terminarla**
> (criterios de salida observables), no por las tareas que la componen. Así el documento sigue siendo
> cierto aunque cambie la forma de construir.
>
> **Qué NO vive aquí.** El estado de implementación —qué está hecho hoy— se consulta en el código, en
> sus tests y en [`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md). Un documento que marca
> casillas envejece cada semana; el código no miente. Ver §«Por qué no hay casillas».

---

## Dónde se opera en cada fase

Regla única, y se cumple **en código**, no solo en la intención:

> **Mientras la fase de estabilización no esté cerrada, CryptoDuels opera íntegramente en Saigon.
> Mainnet es una decisión posterior y separada.**

Quien la hace honesta es `contracts/rocketh/deploy-guard.ts`: rechaza desplegar en la cadena 2020
(Ronin mainnet) sin `CONFIRM_MAINNET_DEPLOY=true`. No es una nota al pie de un documento: es un
guard que corta el despliegue.

| Fase | Red | Por qué |
|---|---|---|
| 0. Fundación | Local / pruebas | No hace falta red para probar aritmética |
| 1. Testnet completo | **Saigon** | Es donde se comprueba que el flujo funciona de verdad |
| 2. Endurecimiento | **Saigon** | La auditoría y el multisig se cierran sin exponer dinero real |
| 3. Mainnet con límites | **Ronin mainnet** | Primera vez con dinero real, y con TVL cap |
| 4. Escala | Ronin mainnet | — |

**Consecuencia práctica:** nada en este repositorio apunta a mainnet hoy. El vault y el resolver de
mainnet son `undefined` en `packages/shared/src/constants/addresses.ts`, y las direcciones de Saigon
viven en [`ENVIRONMENTS.md`](ENVIRONMENTS.md) (clase F, con fecha).

---

## El eje: madurez hacia producción

Las fases no siguen un orden de construcción (contratos → backend → frontend). Siguen un orden de
**riesgo decreciente**: cada fase reduce una clase de riesgo distinto antes de exponer dinero real a
más gente.

| Fase | Qué riesgo cierra | Criterio de salida |
|---|---|---|
| **0. Fundación** | Que el dinero no cuadre | Contabilidad verificada bajo tests |
| **1. Testnet completo** | Que un flujo no funcione de punta a punta | Un duelo de cada juego, con dos wallets reales |
| **2. Endurecimiento** | Que un fallo conocido nos alcance | Auditoría cerrada, multisig, cero blockers |
| **3. Mainnet con límites** | Que el daño sea grande si algo falla | TVL cap activo y cero expiraciones técnicas |
| **4. Escala** | Que el sistema no aguante la demanda | Sharding desplegado y carga medida |

Una fase no empieza hasta que la anterior está cerrada. No hay fases solapadas.

---

## El principio de autonomía

> **El proyecto trabaja para nosotros. Cuanto más dependa CryptoDuels de nosotros, peor va.**

Cada criterio de salida de este documento quita una dependencia humana. La fase siguiente no
se sostiene con más horas del director, porque las horas del director son el único recurso que
no escala.

**Dos lentes, una trampa.** «¿Camina solo?» son dos preguntas distintas:

- **Autonomía de código**: que el bucle —conectar, depositar, jugar, resolver, retirar— no
  necesite intervención. Hoy está verificada en producción: VRF propio (~10 s por duelo,
  ADR-0034), escalera de liquidación con dueño único (ADR-0033), `withdraw()` y `cancelDuel()`
  no pausables.
- **Autonomía de sistema**: código + un humano dormido + terceros. El código puede fallar
  ruidosamente a las 3 a.m. y el sistema solo camina si algo despierta al humano.

El código autónomo sin alerta verificada es un sistema dependiente: depende de que alguien
mire los logs por la mañana.

**La métrica.** «Camina solo» tiene definición numérica y ya está en Fase 3: **cero duelos
`EXPIRED` por fallo técnico** en la ventana de operación. Su condición gemela es una **ruta de
alerta al humano verificada** (checklist B10/B18): el sistema que no puede avisar no es
autónomo, es un reloj que nadie escucha.

**Regla de priorización.** Entre dos tareas de esfuerzo comparable, gana la que quita más
dependencia humana por unidad de esfuerzo. No la más visible ni la más urgente de leer: la que
hace que el proyecto precise menos de nosotros mañana que hoy.

**Las dependencias humanas del sistema** — el estado de cada una, con fecha, vive en
[`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md), no aquí:

| Dependencia | Condición | Dirección de salida |
|---|---|---|
| Nadie despierta al director cuando algo falla | B10, B18 | Alertas desde el pipeline de logs al móvil |
| El director subsidia cada duelo rápido | C11 | Calibrar `vrfFeeFallback` al coste real |
| El operator wallet requiere manos | B5, B6, B7, D6 | Custodia documentada, alerta de saldo, rotación |
| Una sola persona firma y decide | B1–B4 | Multisig (decisión del director) |
| Terceros con calendario propio | A1, C1–C4 | Arrancarlos pronto: no cierran solos |

Y el TVL cap con tiers bajos (criterios 1–2 de Fase 3) es la respuesta estructural al riesgo de
operar con una sola persona: **daño acotado mientras la autonomía se demuestra con datos**.

---

## Fase 0 — Fundación

**Qué significa.** El motor del dinero existe, es correcto y está probado en aislamiento. Nadie juega
todavía; lo que se valida es que la aritmética y la custodia no tienen fugas.

**Criterios de salida.**

1. Los cuatro invariantes de contrato de [`SECURITY.md`](SECURITY.md) §Invariantes se verifican bajo
   tests: contabilidad, unicidad de duelo, idempotencia del VRF y exactitud de la comisión.
2. Las tablas de [`ECONOMY.md`](ECONOMY.md) cuadran en los seis tiers, con el redondeo siempre a favor
   de que no quede polvo atrapado.
3. El retiro funciona sin que el backend participe. Es la promesa de [`VISION.md`](VISION.md) §7.5 y
   se demuestra, no se afirma.
4. El código del dominio grita el dominio: la estructura de carpetas se lee como «duelos, juegos,
   emparejamiento», no como «controladores, servicios, repositorios».

**Estado.** Cumplida. La suite de contratos y la del worker cubren los cuatro invariantes, y la
estructura por feature ya está aplicada en `apps/worker/src/` y `apps/web/src/`.

**No entra en esta fase.** Nada de interfaz de usuario, nada de despliegue, nada de mainnet.

---

## Fase 1 — Testnet completo

**Qué significa.** Todos los flujos existen de punta a punta y funcionan con dos personas reales en
Saigon. Es la fase que responde a «¿esto funciona?» antes de preguntar «¿esto aguanta?».

**Criterios de salida.** Los de [`VISION.md`](VISION.md) §9 para MVP en testnet, sin excepción:

1. Un duelo de **cada juego activo** completado de punta a punta, con dos wallets reales. Hoy son
   cinco juegos ([`SPEC.md`](SPEC.md) §5).
2. El retiro funciona con el worker apagado.
3. La expiración y el reembolso los ejecuta una cuenta ajena al worker, y se comprueba en cadena que
   el reparto es el de la tabla de `ECONOMY.md`.
4. Cero hallazgos high o critical abiertos en el análisis estático de los contratos de fondos.

**Lo que esta fase debe dejar demostrado, además de lo anterior:** que el jugador puede completar el
ciclo entero —depositar, jugar, cobrar, retirar— sin que la plataforma aporte cripto en ningún paso
(ADR-0022). Si en algún punto el sistema necesita RON de la plataforma, la fase no está cerrada.

**No entra en esta fase.** Carga, optimización de rendimiento, ni pulido visual más allá de lo que
haga falta para jugar.

---

## Fase 2 — Endurecimiento

**Qué significa.** El sistema deja de depender de que nadie encuentre un fallo. Lo que se cierra aquí
no son features: son las formas en que el proyecto podría perder dinero o reputación.

**Criterios de salida.**

1. **Auditoría externa** de los contratos de fondos completada, con los hallazgos high y critical
   cerrados o aceptados por escrito con su razón.
2. **Owner en multisig**, no en EOA. Es requisito de mainnet y hoy no se cumple: en Saigon el owner es
   todavía el EOA del despliegue.
3. **Cero ítems `blocker`** en [`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md).
4. **La regla de sin empates implementada** (ADR-0029). Hoy está escrita y el código la incumple en
   cuatro rutas del ajedrez, en el tope del punto de oro del Pong y en la resolución de «ambos
   desconectados».
5. **Términos, privacidad y jurisdicción** publicados. Sin ellos no hay producto comercial, solo un
   contrato.

**Por qué el punto 4 es criterio de salida y no una tarea más.** La regla existe para cerrar una
opción gratis sobre el emparejamiento. Mientras el código permita el empate por desconexión mutua, dos
cuentas coordinadas pueden no perder. Un sistema con esa puerta abierta no está endurecido.

**No entra en esta fase.** Escala, marketing, ni crecimiento.

---

## Fase 3 — Mainnet con límites

**Qué significa.** Dinero real, con el alcance deliberadamente pequeño. La pregunta de esta fase no es
«¿cuánto puede crecer?» sino «¿qué pasa si algo falla con dinero real dentro?».

**Criterios de salida.**

1. **TVL cap activo** desde el primer bloque. El valor inicial se fija en el momento del lanzamiento,
   no aquí, y se sube solo cuando los datos lo justifiquen.
2. **Tiers bajos activos**, los de entrada pequeña. Los tiers altos se activan después, con historial.
3. **Cero duelos `EXPIRED` por fallo técnico** en una ventana definida de operación. La expiración
   existe como red de seguridad, no como funcionamiento normal; si aparece de forma sistemática, algo
   del oráculo o del worker está roto.
4. **Monitoreo del RON del jugador y del bundler**, no del contrato: el vault nunca retiene RON
   (ADR-0022).
5. **Runbooks escritos** para los incidentes que ya se conocen, empezando por el saldo varado de
   wallet.

### Qué bloquea el lanzamiento

El gate detallado, con el estado de cada condición, está en
[`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md) (clase F, con fecha). Aquí va la **regla**:

> **Ninguna condición marcada como bloqueante en el gate puede estar abierta cuando empieza la
> Fase 3.** Una condición bloqueante es una que, si falla, produce pérdida de dinero o inability de
> operar. Una condición no bloqueante puedestay abierta y resolverse con la comunidad activa.

**Tres caminos que no dependen de la ejecución del agente** y que hay que atacar pronto porque
llevan calendario externo:

| Camino | Qué es | Por qué no lo cierra el equipo |
|---|---|---|
| **Auditoría externa** | A1 | Cuesta dinero y tiempo de terceros |
| **Multisig y custodia** | B1-B5 | Son decisiones del director: el agente no elige signers ni custodios |
| **Base legal** | Términos, privacidad, jurisdicción | Costo legal externo |

**Lo que sí depende de nosotros** y puede cerrarse por orden de esfuerzo: el desplegable de mainnet
probado contra fork (A14), la recalibración de gas (A17), la rotación de secretos con procedimiento
escrito, y la activación de los análisis estáticos en CI (A12, hoy verde solo en local).

**No entra en esta fase.** Abrir todos los tiers, campañas de incentivos, ni leaderboard con premio.
Esto último está bloqueado por la colusión sin mitigar ([`SECURITY.md`](SECURITY.md) §Colusión): un
premio por volumen se puede fabricar con dos wallets propias.

---

## Fase 4 — Escala

**Qué significa.** El sistema aguanta la demanda para la que fue diseñado: decenas de miles de
jugadores diarios y miles de concurrentes en pico ([`VISION.md`](VISION.md) §10).

**Criterios de salida.**

1. **Sharding de Pong desplegado.** Hoy el bucle del juego corre completo en un proceso y el límite son
   **40 jugadores concurrentes** ([`CAPACITY.md`](CAPACITY.md)). Añadir réplicas no lo resuelve: el
   estado de la partida vive en memoria del proceso, así que dos réplicas no comparten partidas.
2. **Carga medida, no estimada.** Existe una medición real de concurrentes sostenidos por instancia, y
   el número publicado en `CAPACITY.md` sale de esa medición.
3. **Tope global de conexiones WebSocket.** Hoy hay defensas por IP y por conexión, pero no un límite
   global por instancia.
4. **Colusión mitigada** antes de cualquier programa de incentivos, leaderboard con premio o campaña.

**Por qué esta fase es la última.** Escalar antes de endurecer multiplica el daño de cualquier fallo.
Escalar sin sharding es imposible, no caro: es un límite de diseño, no de presupuesto.

---

## Tareas de arquitectura pendientes

Decisiones de estructura ya tomadas por el director, que no pertenecen a una fase de producto sino al
trabajo técnico. Se ejecutan cuando toque, no bloquean fases por sí solas.

| Tarea | Estado | Por qué |
|---|---|---|
| **Arquitectura hexagonal explícita** | Pendiente | Hoy el dominio grita el dominio (screaming architecture, ya cumplido), pero no hay capas `domain`/`application`/`ports`/`adapters`. La lógica de negocio y los adaptadores de cadena conviven en las mismas carpetas. Decisión del director: se quiere hexagonal, como tarea futura |
| **Retirar RPS del código** | Pendiente | Fuera del catálogo (ADR-0029) pero sigue en `packages/shared` y `GameResolver` |
| **Extender el centinela del `struct Duel` a 12 campos** | Pendiente | Hoy cubre 8; los índices 8-11 no tienen test ([`SECURITY.md`](SECURITY.md)) |

Estas tareas viven aquí como recordatorio de dirección. Su ejecución se planifica en la sesión de
código, con su propio alcance y sus propios tests.

---

## Por qué no hay casillas

Este documento tenía en su versión 1.0 una lista de tareas con `[x]` y `[ ]`. Se sustituyó por
criterios de salida, por tres razones.

1. **Envejecía cada semana.** Llegó a corregirse a sí mismo en el texto (*«esta línea decía 16.2,
   obsoleto»*). Un documento que se auto-corrige ya no es una fuente de verdad.
2. **Contradecía a la visión.** Listaba el token propio, los torneos y la gobernanza como planes de
   futuro, cuando [`VISION.md`](VISION.md) §6 los declara **exclusiones de diseño** y dice
   expresamente que añadirlos exige reescribir ese documento y no abrir una tarea.
3. **Duplicaba lo que el código ya dice.** Qué está hecho se responde leyendo el repositorio y sus
   tests, que se actualizan solos. Copiar ese estado a mano es trabajo que solo produce errores.

Lo que sí debe vivir en un documento es lo que **no cambia al cambiar el código**: qué significa cada
fase y qué tiene que ser verdad para darla por cerrada. Eso es lo que contiene este documento.

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-05 | Lista de tareas con casillas por fase de construcción (contratos, backend, frontend, integración, launch). |
| 2.0 | 2026-10-26 | Reescrito por completo. El eje pasa de construcción a **madurez hacia producción**, con cinco fases y criterios de salida observables en lugar de tareas. Elimina las casillas de estado y el roadmap que contradecía la visión (token, torneos, gobernanza: fuera por decisión del director). Retira RPS del roadmap y lo registra como tarea de código. Añade la sección de tareas de arquitectura pendientes, con la hexagonal explícita como decisión del director. |
| 2.1 | 2026-10-26 | Añade «Dónde se opera en cada fase»: la política de operar solo en Saigon hasta cerrar la estabilización, con el guard de mainnet como lo que la hace honesta. Sale de `ENVIRONMENTS.md`, que al reclasificarse como ficha técnica deja de ser el sitio de una regla. |
| 2.2 | 2026-10-26 | Añade «Qué bloquea el lanzamiento»: la regla de que ninguna condición bloqueante puede seguir abierta al empezar la Fase 3, y los tres caminos con calendario externo (auditoría, multisig, legal). Sale de `PRE-MAINNET-CHECKLIST.md`, que al reclasificarse como ficha técnica deja de ser el sitio de una regla. |
| 2.3 | 2026-11-16 | Añade «El principio de autonomía»: el proyecto trabaja para nosotros; las dos lentes (código vs sistema), la métrica numérica de «camina solo» (cero `EXPIRED` técnicos + alerta verificada), la regla de priorización por dependencia-humana-quitada, y el mapa de las cinco dependencias humanas con su condición del checklist. El estado con fecha sigue en el checklist; aquí solo la regla. |
