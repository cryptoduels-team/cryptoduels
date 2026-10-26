# Capacidad y Escalabilidad

> **Status: normative** · **Clase N** · Versión **2.0** · 2026-10-26 · Owner: director técnico
>
> Este documento responde una pregunta sola: **¿qué debe cumplir el sistema para poder crecer sin
> rehacerse?**
>
> **Qué NO contiene este documento.** Ni cifras de jugadores, ni cuántas partidas aguanta una
> instancia, ni qué se rompe primero, ni los techos de cada servicio de alojamiento. Todo eso cambia
> con cada commit y con cada plan de suscripción. El estado medido, con su fecha, vive en
> [`CODE-STATE.md`](CODE-STATE.md) (clase F).
>
> **Por qué no hay números objetivo aquí.** Podría escribir «debe aguantar 50.000 jugadores al día»,
> pero sería inventarlo: no hay usuarios todavía, y un número inventado en un documento normativo
> es peor que ningún número. Lo que sí se puede exigir —y es lo que se exige aquí— es que el
> sistema **no tenga nada que impida crecer**.

---

## El principio: escalar es multiplicar, no aguantar

**La norma:** añadir una instancia del worker debe multiplicar la capacidad disponible. Si añadir
una instancia no multiplica nada, el sistema no escala, aunque funcione bien con pocos usuarios.

Esto es lo que hay que cumplir, y es verificable sin saber cuántos jugadores habrá mañana:

> **Pregunta de control:** si mañana se levanta una segunda instancia del worker, ¿se puede repartir
> el trabajo entre las dos?

Si la respuesta es «no», hay un bloqueo de escalado, y este documento exige que esté identificado
con nombre y con plan, no que se ignore.

### Los cuatro corolarios

Estos no son ideales. Son las condiciones sin las cuales la pregunta de control nunca se puede
responder que sí.

#### 1. Los límites son configuración, no constantes

Un límite escrito dentro del código compartido **no se puede ajustar por entorno**. Para cambiarlo
hay que modificar código, recompilar y desplegar. Eso convierte un ajuste operativo en un cambio de
producto.

**Exigencia:** todo límite que un operador necesite ajustar vive en el esquema de entorno
(`env-schema.ts`), con valor por defecto y validación. No en una constante de `packages/shared`.

**Excepción legítima:** un límite que es una garantía del juego —no de la operación— puede ser
constante, y entonces se documenta como tal y se dice por qué.

#### 2. Un límite global no vive en la memoria de un proceso

Si el límite debe aplicarse a **todo** el sistema, pero se cuenta en la memoria de **una** instancia,
el límite real es el declarado multiplicado por el número de instancias. Y nadie lo sabe, porque
nadie lee el código de esa forma.

**Exigencia:** todo contador que deba ser global vive en Redis, o se declara explícitamente como
**«por instancia»** en el propio mensaje de error y en la métrica.

No es un detalle de implementación: es la diferencia entre un límite de seguridad y una ilusión.

#### 3. Degradar es rechazar, no caerse

Cuando se alcanza un límite, el sistema **rechaza con un error claro y sigue sirviendo al resto**.
Lo que no puede pasar es que un pico tumbe el proceso entero y se lleve por delante a los jugadores
que sí cabían.

Google lo formula así en el capítulo *Handling Overload* de su libro de SRE: cuando el sistema no
puede computar ni una respuesta degradada, puede no tener más opción que servir errores — y la
mitigación es **no enviar más tráfico del que puede procesar**, no aceptarlo todo y morir.

**Exigencia:** cada límite tiene un error explícito, una métrica y una alerta. Un límite que se
alcanza en silencio no es un límite: es una caída que aún no ha ocurrido.

#### 4. La muerte de un proceso no pierde dinero ni un duelo

Escalar implica que las instancias se reinician, se sustituyen y se caen. Si el estado de una partida
solo vive en la memoria del proceso, esa instancia es un punto único de fallo y **no se puede
reemplazar en caliente**.

**Exigencia:** el estado que afecta a dinero o a la resolución de un duelo es recuperable desde
fuentes duraderas (la cadena, Redis). Lo que se pierde al morir una instancia es, como mucho, una
partida en curso que el flujo de recuperación sabe cerrar con reembolso.

---

## Qué significa «aguantar» (definición de éxito bajo carga)

Sin esto, «aguanta X» no significa nada, porque cada uno mide una cosa.

| Dimensión | Definición de éxito | Definición de fracaso |
|---|---|---|
| **Corrección** | Cada duelo se resuelve exactamente una vez, y el dinero cuadra | Un duelo se resuelve dos veces, o queda colgado |
| **Latencia** | El jugador percibe la partida fluida; la entrada responde dentro del ciclo de simulación | Entradas que llegan tarde de forma visible, o snapshots con saltos |
| **Equidad** | Dos jugadores en la misma partida reciben la misma información al mismo tiempo | Un jugador ve el estado con retraso y juega con ventaja o desventaja |
| **Disponibilidad** | Al llegar a un límite, se rechaza a los nuevos y los que juegan siguen jugando | Un pico de demanda degrada a quienes ya están dentro |
| **Recuperación** | Tras la caída de una instancia, los duelos afectados se cierran con reembolso y sin intervención | Dinero atrapado o duelos estancados sin resolver |

**La que manda es la corrección.** Las otras cuatro son importantes; una sola resolución doble de un
duelo es un fallo grave, aunque el sistema vaya rapidísimo.

---

## Los tres procesos y qué los hace crecer

El sistema tiene tres piezas con características de escalado distintas, y conviene no confundirlas:

| Pieza | Qué guarda en memoria | Cómo crece |
|---|---|---|
| **Emparejamiento** (matchmaking) | Casi nada: las colas ya viven en Redis | Añadir instancias **multiplica**. Ya está preparado |
| **Ajedrez** | Relojes de partidas activas | Añadir instancias multiplica **si cada partida queda asignada a una instancia concreta** |
| **Pong** | El estado completo de la simulación, tick a tick | Añadir instancias multiplica **solo con reparto de partidas por proceso** |

**La regla que sale de esta tabla:** el emparejamiento puede crecer hoy. Los juegos no, porque la
partida vive pegada al proceso que la simula.

Y eso no es un defecto: es una consecuencia de simular en tiempo real. El patrón correcto para
crecer es **repartir partidas entre procesos** (sharding), no hacer que varias instancias compartan
la misma partida. Compartir una partida entre procesos añadiría coordinación en el camino crítico y
destruiría la latencia.

---

## El registro de límites

**Norma:** todo límite del sistema aparece en [`CODE-STATE.md`](CODE-STATE.md) §Límites, con su valor
actual, dónde se declara y si es por proceso o global.

Un límite que no esté en ese registro **no existe**, y quien lo encuentre en el código sin figurar
allí ha encontrado un defecto de documentación que debe corregir.

Esta norma existe por una razón concreta: los límites repartidos por el código sin un sitio único
donde verlos son la forma más fácil de que un operador descubra un techo durante un incidente.

---

## Lo que el sistema NO promete

Decirlo también es parte de la norma:

- **No prometemos cifras de capacidad.** No hay medición representativa con reloj real y carga real,
  así que no hay número que prometer. Prometer uno sin medirlo sería el mismo error que este
  documento evita.
- **No prometemos escalado automático.** Escalar hoy es una decisión del operador, no una reacción
  automática del sistema.
- **No prometemos que añadir hardware resuelva un pico.** Los servicios de alojamiento permiten
  réplicas, pero si el estado vive en memoria, dos réplicas no comparten trabajo. Primero el reparto,
  después el hardware.

---

## Cuándo este documento cambia

| Situación | Qué pasa |
|---|---|
| Aparece una medición real | Se anota en `CODE-STATE.md`. Este documento **no cambia**: la norma no depende de la medición |
| Se decide dejar de escalar de una forma | **ADR nuevo.** Una norma no se «actualiza», se sustituye con una decisión registrada |
| Un límite deja de ser configurable | Es un incumplimiento de §1, y se registra como deuda con nombre |

---

## Docs Relacionadas

- [**CODE-STATE.md**](CODE-STATE.md) — Clase F. Los límites reales, lo medido, lo que se rompe primero
- [ARCHITECTURE.md](ARCHITECTURE.md) — Clase N. Cómo se organiza el sistema
- [PHASES.md](PHASES.md) — Clase N. En qué momento se exige cada cosa
- [ECONOMY.md](ECONOMY.md) — Clase N. Coste por duelo
- [observability-sli-slo](https://github.com/cryptoduels-team/cryptoduels) — Skill de SLI/SLO para definir
  las métricas que faltan

La clasificación (N / F / R / D) está definida en [`docs/README.md`](../README.md).

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Límites medidos del código, qué se rompe primero, camino a miles de concurrentes. |
| 1.1 | 2026-10-25 | Añadido el techo de los servicios de alojamiento (Railway Hobby, Vercel Pro). |
| 2.0 | 2026-10-26 | **Reescrito como norma de escalabilidad, no como informe de capacidad.** El documento anterior mezclaba dos cosas: exigir que el sistema pueda crecer y describir cuánto aguanta hoy. La segunda es una foto y se muda a `CODE-STATE.md`. Además se retiran las cifras objetivo: no hay usuarios todavía y un número inventado en un documento normativo es peor que ninguno. En su lugar queda una **pregunta de control verificable** («¿se puede repartir el trabajo entre dos instancias?») y cuatro corolarios concretos: límites configurables, contadores globales fuera de la memoria del proceso, degradación explícita y estado recuperable. Se añade la definición de éxito bajo carga —sin la cual «aguanta» no significa nada— y se separa el escalado de las tres piezas del sistema, porque no crecen igual. |
