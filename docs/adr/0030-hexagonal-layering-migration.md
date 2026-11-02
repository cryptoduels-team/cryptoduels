# Contrato de capas para la migración hexagonal

La arquitectura hexagonal se aplica dentro de cada módulo de dominio, no por encima de ellos: cada
carpeta que hoy grita el dominio (`duels/`, `matchmaking/`, `chess/`, `events/`) gana sus cuatro capas
internas, y la estructura general sigue siendo la de siempre. Un módulo se declara migrado cuando su
capa `domain/` no importa infraestructura y un test lo demuestra.

## Contexto

`docs/product/ARCHITECTURE.md:211` ya decidió esto el **2026-10-26** («hexagonal en **todo** el
proyecto»), y `docs/product/CODE-STATE.md:63` ya lo mide: **cero** carpetas `domain`/`application`/
`ports`/`adapters` en el monorepo, y **20 de 26** archivos de `apps/worker/src/duels/` importando
`viem` o `ioredis`. El orden de migración también está escrito allí: `duels/`, después
`matchmaking/`, `chess/`, `events/`, y el frontend al final.

Entonces, ¿por qué otro documento? Porque `ARCHITECTURE.md` es un documento de producto: cambia con
el producto, y su propia versión 2.1 explica que la norma y el estado medido se separan para que el
texto no caduque. Un ADR no cambia. Lo que falta no es la decisión sino **el contrato con el que se
va a juzgar cada migración**, y eso tiene que estar congelado antes de la primera línea de código.

El estado actual, medido el 2026-11-01 en esta rama:

| Hecho | Número | Comando |
|---|---|---|
| Carpetas hexagonales | 0 | `find apps packages -type d \( -name domain -o -name ports -o -name adapters -o -name application \)` |
| Tests que mockean `viem` | **18** | `rg -l "vi\.mock\(['\"]viem" apps/worker/src apps/web/src` |
| Tests que mockean `ioredis` | **6** | `rg -l "vi\.mock\(['\"]ioredis" apps/` |
| Archivos de `duels/` acoplados | 20 de 26 | `CODE-STATE.md` §2 |

Los 24 mocks son la factura de no tener puertos: existen porque no hay nada que inyectar.

**El patrón ya funciona en este repositorio.** `apps/worker/src/infra/interfaces.ts` define
`IMatchmakingQueue`, y `apps/worker/src/bootstrap.ts:113` elige la implementación:

```ts
const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();
```

`MatchmakingQueue` es memoria, `RedisMatchmakingQueue` es Redis, y los tests de la cola **no mockean
nada**: ADR-0007 los llama el estándar de oro (35 escenarios BDD contra la implementación real). Esta
migración replica un patrón probado aquí dentro; no importa una arquitectura ajena.

**Fuente conceptual.** El artículo original de Alistair Cockburn, *Hexagonal Architecture (Ports &
Adapters)*, describe el objetivo operativo del patrón: poder ejecutar la aplicación sin interfaz ni
base de datos para probarla con tests automáticos (cockburn.us, texto de 2005 según el propio
documento; consultado 2026-11-01). Ese objetivo —probar sin infraestructura— es el criterio de este
ADR, no la forma de las carpetas.

## Decisión

### 1. Las capas viven dentro del módulo, nunca por encima

```
apps/worker/src/duels/
├── domain/          # reglas: transiciones, premio, expiración. Cero imports de infraestructura
├── application/     # casos de uso: crear, resolver, expirar. Orquesta dominio + puertos
├── ports/           # interfaces: VaultPort, RandomnessPort, ClockPort
└── adapters/        # viem, ioredis, reloj del sistema. El ÚNICO sitio que los importa
```

Esto es lo que permite que Screaming Architecture y hexagonal convivan sin pelearse: la primera dice
que la carpeta de arriba se llama como el negocio, y la segunda dice cómo se organiza por dentro.
Poner `apps/worker/src/domain/` en la raíz habría destruido la primera — y `ARCHITECTURE.md:208` dice
de ella, textualmente, «**Este patrón no se toca: ya es el correcto**».

### 2. Regla de dependencia

```
domain    →  no importa nada de fuera del módulo
application →  importa domain y ports
ports     →  solo interfaces; pueden importar tipos de domain
adapters  →  importa ports y domain; es el único que toca viem, ioredis, ws, next, express, Date.now, process.env
```

### 3. El test de imports es la definición de "hecho"

`ARCHITECTURE.md:279` lo exige y este ADR lo convierte en puerta: **ningún archivo bajo `domain/`
importa `viem`, `ioredis`, `ws`, `next`, `express`, `node:fs`, `node:child_process`, lee el reloj
(`Date.now()`, `new Date()` sin argumentos, `performance.now()`) ni lee `process.env`**.
Se verifica con un test que recorre los archivos de `domain/` y falla listando las rutas infractoras.
La implementación (`scripts/check-layer-imports.mjs`) aplica tres reglas: `infrastructure-import`
sobre siete especificadores, `clock-read` y `environment-read`. Las tres son comprobaciones
separadas: `process.env` no es un especificador y el reloj tampoco.
Ese test se escribe **antes** que la primera capa (tarea T2), con un detector puro acompañado de
fixtures: un fixture con `from ('viem')` debe ser rechazado y uno limpio debe pasar, de modo que el
test demuestre que puede fallar sin bloquear CI mientras no exista todavía ninguna carpeta `domain/`.

Un módulo sin ese test verde no está migrado, diga lo que diga su estructura de carpetas.

### 3-bis. Qué es una regla (criterio de admisión en `domain/`)

El gate comprueba **imports**, no **propósito**, y esa diferencia se cobró una corrección: la
primera versión de la ola T5 metió cinco archivos en `matchmaking/domain/` y solo uno era una
regla. Para que no vuelva a pasar, el criterio es explícito. Un archivo pertenece a `domain/` si y
solo si:

1. **Decide** algo —«¿es válido?», «¿qué corresponde?»— y no solo **hace** algo.
2. Es **determinista**: mismas entradas, misma salida. Sin reloj, sin aleatoriedad, sin estado.
3. No **deserializa** ni serializa formatos de almacenamiento o de cable: eso es el borde.
4. No **orquesta**: no guarda colecciones mutables, no espera, no loguea decisiones ajenas.

Lo que NO es una regla, aunque no importe infraestructura: un `withTimeout` (mecanismo), un
`parseXxx(raw)` (formato de almacenamiento), un `XxxController` con estado (servicio de
aplicación), un selector que llama a `crypto.randomInt` (política con aleatoriedad). Los cuatro
vivieron un rato en `domain/` de `matchmaking/` y volvieron a su sitio.
**Alcance deliberado del gate**: hoy solo vigila `domain/`. Las demás capas se incorporan cuando
cada módulo tenga su capa `application/` (olas T5-T6); hasta entonces, agregar `application/` al
gate obligaría a inventar una carpeta para satisfacerlo.

### 3-ter. Mapa de módulos: quién tiene reglas y quién no

El orden de migración (§5) recorre módulos, pero no todos tienen algo que promover. Este mapa
evita que la próxima ola fabrique una carpeta `domain/` para cumplir la lista:

| Módulo | Capa `domain/` | Qué hay dentro | Por qué |
|---|---|---|---|
| `duels/` | sí (2) | máquina de estados, clasificación habilidad/azar | deciden y no esperan a nadie |
| `matchmaking/` | sí (1) | `bot-network-gate` | decide si el bot puede jugar |
| `chess/` | sí (2) | `engine-metrics`, `engine-side-attribution` | el veredicto anti-cheat es una decisión pura |
| `events/` | **no** | — | ver abajo |

**`events/` no tiene regla que promover, y eso es un hallazgo, no una deuda.** Su contenido es:
`listener.ts` y `listener-recovery-strategy.ts` (hablan con el RPC), `processor.ts` (enruta y
mantiene el estado de deduplicación), `*-handlers.ts` (producen efectos: notifican, resuelven),
`processed-events.ts` (una clase con un `Set` acotado: estado, no regla), `block-sweeper.ts`
(troceado de rangos con callback), `event-replay.ts` (Effect + logger). Lo único puro y con forma de
decisión es `pong-reason.ts`, que **no pertenece a este módulo**: es una regla de `games/pong/` que
vive aquí por historia. Moverla toca el dueño de `games/pong/` y es una decisión aparte, no una
tarea de esta migración.

Consecuencia práctica: `check:layers` cuenta hoy 3 archivos y contará 5 cuando entre
`chess/domain`; siempre serán pocos, y ese número bajo es el resultado correcto, no una migración
incompleta.

### 4. Puertos: nombres y alcance

Se usan los nombres que fija `ARCHITECTURE.md:222` (`VaultPort`, `RandomnessPort`, `ClockPort`,
`QueuePort`, `NotifierPort`), sin prefijo `I`. Las tres interfaces que ya existen
(`IMatchmakingQueue`, `ISessionManager`, `ICheckpointStore`) **no se renombran**: renombrarlas no
cambia comportamiento y tocaría decenas de imports sin comprar nada. Cada una se renombra solo si su
módulo se migra y el cambio entra en ese PR.

`ClockPort` no es ceremonia: hoy la lógica de duración y los tiempos de espera leen el reloj del
sistema, y eso es la causa de media docena de tests con temporizadores falsos. Un reloj inyectable
convierte esos tests en deterministas.

### 5. Orden y tamaño de cada paso

El orden es el de `ARCHITECTURE.md:265`: **`duels/` → `matchmaking/` → `chess/` → `events/` →
frontend**. Un módulo por PR, con la suite completa en verde y `pnpm ci:local` ejecutado en local
antes de abrir el PR — obligatorio, porque desde el 2026-11-01 la suite completa solo corre en el
sweep de cada 4 días (`docs/runbooks/ci-runners.md`) y GitHub **no** va a verificar el refactor en el
PR.

Un PR que toque más de un módulo se rechaza, aunque el cambio sea trivial.

### 6. No cambia el comportamiento, y eso se puede comprobar

`ARCHITECTURE.md:262`: «Si una migración cambia el comportamiento, es un bug de la migración, no un
efecto deseado». En la práctica: **ninguna expectativa de test existente se reescribe para que pase**.
Si un test necesita cambiar su aserción, el PR se detiene y se explica por qué. Cambiar el mock por un
puerto no cambia la aserción: cambia de dónde viene el dato.

### 7. El criterio de valor es el número de mocks

Un módulo migrado debe reducir los `vi.mock('viem')`/`vi.mock('ioredis')` **de su propio módulo**. Si
tras migrarlo siguen ahí, la migración produjo carpetas y ningún beneficio: se revierte el PR.

## Trade-offs aceptados

| Coste | Cuantía | Por qué se paga |
|---|---|---|
| Más archivos y una indirección por llamada | ~4-8 archivos nuevos por módulo | Es el precio de que la regla sea uniforme; el director ya lo declaró el 2026-10-26 |
| Revisión más lenta | ~400 líneas por PR, varias semanas | La alternativa (big-bang) rompe 5 900 tests a la vez |
| Módulos con dominio pobre acaban con `domain/` de un archivo | `operator/`, `vrf/` | Uniformidad declarada como decisión, no como descuido |
| Riesgo de ceremonia | real | Lo corta el punto 7: si no baja el número de mocks, se revierte |

## Alternativas descartadas

**Migración big-bang en un solo PR.** Rompe el 100 % de los imports de golpe: la suite del worker
depende de las rutas actuales y hay ~5 900 tests. Es además lo que `ARCHITECTURE.md:257` advierte
explícitamente que no se haga («se hace por módulos, con la suite verde en cada paso»).

**Carpetas de capa en la raíz del worker.** `apps/worker/src/domain/`, `ports/`, `adapters/` como
hermanas de `duels/`. Destruye la arquitectura que ya funciona y que el propio documento manda no
tocar.

**Migrar solo los módulos con dominio rico.** Descartada por el director el 2026-10-26, con la razón
escrita: «una regla que se aplica a medias deja de ser una regla y se convierte en una preferencia».

**Contenedor de inyección (awilix u otro).** Descartado: el cableado ya vive en un único punto
(`bootstrap.ts`) con selección polimórfica por configuración, y funciona. Un contenedor añade una
dependencia y una forma nueva de leer el mismo grafo.

**Effect `Layer`/`Context` como mecanismo de inyección.** Prohibido por ADR-0009: Effect se usa para
resiliencia de RPC, no como DI.

**Barrels `index.ts` para agrupar los puertos.** Prohibidos por `clean-code` y `clean-architecture`:
matan el tree-shaking y esconden dependencias circulares. Cada puerto se importa por su archivo.

## Consecuencias

- El gate de 400 líneas por archivo se aplica también a `domain/`: si una regla no cabe, se parte por
  responsabilidad, no por tamaño.
- El gate de duplicación (`jscpd`) vigila la migración: mover código tiende a clonar bloques. Un clon
  nuevo es un defecto del PR, no una tolerancia.
- `CODE-STATE.md` §2 se actualiza al cerrar cada módulo, con los comandos reproducibles que ya tiene
  escritos. La cifra no se copia a `ARCHITECTURE.md`, por decisión expresa de su versión 2.1.
- **Fuera de alcance, declarado:** `contracts/` (Solidity con UUPS; hexagonal no aplica) y
  `packages/shared` como destino de lógica de dominio (`AGENTS.md`).
- El mecanismo de verificación es un test ejecutable, no una convención de revisión: una arquitectura
  sin test que la compruebe es una intención.
