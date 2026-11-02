# El hexágono es selectivo, y este es su estado medido

La migración hexagonal quedó **completa en su alcance declarado y parcial en su superficie**: once
archivos del worker viven en una capa, de doscientos treinta y seis. Eso no es deuda pendiente. Es el
resultado de aplicar el criterio de admisión de `ADR-0030` §3-bis en lugar de rellenar carpetas. Este
ADR congela el estado real y el criterio con el que se decide si un módulo nuevo gana capas.

No reescribe `ADR-0030`: lo interpreta contra lo que hay en el árbol.

## Contexto

`ADR-0030` se titula «Contrato de capas para la migración hexagonal» y su primera línea dice que la
arquitectura hexagonal «se aplica dentro de cada módulo de dominio, no por encima de ellos». Ese
título y esa frase invitan a leer el resultado como «el worker es hexagonal». No lo es, y la
diferencia importa lo suficiente como para dejarla escrita.

El 2026-11-02, cerrada la ola `T6` y con `main` en `7018c535`, el árbol mide esto:

| Hecho | Número | Comando |
|---|---|---|
| Módulos de primer nivel en el worker | 16 | `ls -d apps/worker/src/*/` |
| Archivos de producción del worker | 236 | `rg -l "export" apps/worker/src` sin tests |
| Archivos dentro de una capa | **11** | 5 `domain` + 3 `ports` + 3 `adapters` |
| Capa `application/` en el worker | **0** | no existe |
| Importadores de `viem` fuera de una capa | 56 | `from 'viem` |
| Importadores de `ioredis` fuera de una capa | 47 | `from 'ioredis'` |
| Archivos de producción en `apps/web/src` | 313 | 3 en `wallet/application` |

Las capas existentes, módulo por módulo:

| Módulo | Capas | Qué contiene |
|---|---|---|
| `duels/` | `domain` · `ports` · `adapters` | máquina de estados y clasificación; `VaultPort`, `RandomnessPort`, `ClockPort`; los tres adaptadores de viem y del reloj |
| `chess/` | `domain` | `engine-metrics`, `engine-side-attribution` |
| `matchmaking/` | `domain` | `bot-network-gate` |
| `wallet/` (web) | `application` | casos de uso de depósito y retiro, más `preflight` |

Y el dato que sostiene el resto: **`apps/worker/src/duels/creator.ts` no importa `viem`**. Importa su
`domain/`, sus tres `ports/`, el logger y la configuración. Ese es el camino del dinero y fue el
objetivo real de la ola `T4`; el resto del hexágono existe para hacerlo posible.

## Decisión

### 1. La arquitectura que grita es la estructura; el hexágono es una técnica local

Las dos conviven, y en este orden de prioridad:

- **Screaming architecture** describe el árbol entero: `duels/`, `matchmaking/`, `chess/`, `events/`,
  `operator/`, `vrf/`, `ws/`. La carpeta dice el dominio, no el framework. Es completa y no admite
  grados.
- **Puertos y adaptadores** es lo que se hace *dentro* de un módulo cuando hay una frontera real que
  cruzar. No es un impuesto que pague cada carpeta.

Un módulo sin `domain/` no está a medio migrar. `ws/`, `operator/`, `games/`, `health/` y `vrf/` son
orquestación y E/S: no contienen una decisión pura que promocionar, y fabricarles una carpeta sería
exactamente lo que `ADR-0030` §3-ter prohíbe.

### 2. Criterio de admisión para el próximo módulo

Un archivo entra en `domain/` solo si cumple las cuatro condiciones de `ADR-0030` §3-bis: **decide**,
es **determinista**, **no serializa** almacenamiento ni formato de cable, y **no orquesta**. Este ADR
añade la prueba operativa que faltaba:

> Si el archivo se puede probar sin sustituir nada —sin Redis, sin RPC, sin reloj— entonces es
> dominio. Si el test necesita un doble para existir, el archivo no es dominio: es el doble el que
> está señalando la frontera.

Un módulo gana `ports/` y `adapters/` cuando **una** de estas dos cosas es cierta:

1. Un test existente mockea `viem` o `ioredis` para poder correr.
2. El módulo necesita dos implementaciones de la misma operación (producción y test, o dos
   proveedores).

Ninguna de las dos se cumple por conveniencia. Un módulo nuevo sin frontera que cruzar no gana capas.

### 3. `infra/` es la capa de adaptadores compartida, y así se declara

`apps/worker/src/infra/` contiene `redis.ts`, `redis-pubsub.ts`, `pubsub.ts`, `checkpoint-store.ts`,
`player-mutex.ts`, `rate-limit-gateway.ts`, `activity-feed.ts` e `interfaces.ts`. Son adaptadores: el
único sitio fuera de `adapters/` donde vive `ioredis` de forma sistemática.

Es una forma hexagonal legítima —un adaptador compartido por varios módulos, con sus puertos en
`interfaces.ts`— y hasta hoy no estaba declarada. Queda declarada aquí: **`infra/` no es una carpeta
de utilidades, es la capa de adaptadores de los módulos que no tienen una propia.**

### 4. Lo que el gate mide, y lo que no

`pnpm check:layers` vigila **solo `domain/`**: hoy informa «5 domain source files checked, 0
violations». Significa una cosa exacta —esos cinco archivos no importan `viem`, `ioredis`, `ws`,
`next`, `express`, `node:fs`, `node:child_process` ni `node:crypto`, ni leen el reloj de pared, ni
`process.env`— y nada más.

**Un gate verde no es una prueba de arquitectura.** La prueba de que el camino del dinero está
desacoplado es que `creator.ts` no importa `viem`, y eso se comprueba leyendo el archivo. El gate
existe para que la regresión sea imposible, no para sustituir la lectura.

## Consecuencias

- **La migración hexagonal no tiene trabajo pendiente por superficie.** Los 225 archivos que no
  están en una capa no están ahí por olvido: están porque no tienen una regla pura ni una frontera
  que cruzar. Quien lea el número «11 de 236» debe leerlo como el resultado del criterio, no como un
  progreso al 4,7 %.
- **El coste de un módulo nuevo baja.** Sin capas obligatorias, añadir `games/pong/` no exige cuatro
  carpetas vacías; exige decidir si hay una frontera.
- **`viem` fuera de `adapters/` sigue siendo el mapa de trabajo futuro.** 56 archivos lo importan.
  Cada uno es candidato a un puerto cuando su test lo pida, y ese es el único disparador aceptado.
- **La proporción del frontend es peor y su criterio es el mismo:** 3 de 313 archivos en una capa.
  `wallet/application` existe porque la ruta del dinero del navegador tenía dos flujos que decidir;
  el resto de la UI no tiene esa necesidad.
- **Riesgo declarado:** el título de `ADR-0030` seguirá invitando a leer «el worker es hexagonal».
  Este ADR lo corrige por referencia, no por edición: un ADR no se reescribe.

## Alternativas

**Convertir los 236 archivos en capas.** Rechazada: produce carpetas `domain/` con orquestación
dentro, que es peor que no tenerlas, porque el nombre miente. Ya ocurrió una vez: un parser de JSON
de Redis estuvo en `domain/` con el gate en verde (`#1592`).

**Un gate que vigile todo el árbol, no solo `domain/`.** Rechazada por ahora: no existe una regla
única que decir sobre los 225 archivos restantes. `events/listener.ts` **debe** hablar con el RPC;
`operator/nonce-queue.ts` **debe** hablar con Redis. Un gate que los marcara obligaría a inventar una
excepción por archivo, que es una lista de permisos disfrazada de arquitectura.

**Renombrar `infra/` a `adapters/`.** Rechazada: tocaría 47 importadores para cambiar un nombre que
este ADR ya declara, y el movimiento no reduce ni un mock.

**Superseder `ADR-0030` con una versión corregida.** Rechazada: `ADR-0030` sigue siendo el contrato
vigente y su §3-bis y §3-ter son las reglas que este documento aplica. Lo que faltaba era el estado
medido, no otra decisión.
