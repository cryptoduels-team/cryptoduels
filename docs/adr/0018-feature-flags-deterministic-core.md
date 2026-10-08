# Feature flags: núcleo determinista propio, sin infraestructura externa

**Estado**: Aceptado
**Fecha**: 2026-10-08
**Supersede**: ningún ADR anterior — no existía ninguna capa de flags.

## Contexto

La plataforma tiene **dos servicios**: la web (Vercel) y el worker (Railway).
Los interruptores de funciones hoy son **variables de entorno leídas al arrancar**:
para encender o apagar algo hay que **reiniciar el servicio**, y no existe forma
de encender una función **para una fracción de los jugadores** ni un apagado
**selectivo**.

Eso importa para una plataforma con dinero real: cuando activemos la detección de
trampas o un cambio en la resolución de duelos, queremos hacerlo **poco a poco**
(por ejemplo, 5 % primero) y poder **apagarlo rápido** si algo sale mal, sin
esperar a un despliegue completo.

La regla de la skill (`deployment-strategies/config-feature-flags`) esperaba
`@vercel/flags`. Ese paquete **solo funciona en Vercel**: el worker no puede leer
Edge Config, así que la decisión quedaría partida en dos sistemas distintos y
podrían **discrepar** entre lo que ve el jugador y lo que hace el servidor.

## Decisión

Se implementa un **núcleo de flags puro y determinista** en
`packages/shared/src/lib/flags.ts`, compartido por web y worker:

- El valor llega por variable de entorno: `on` / `off` (interruptor total) o
  `<0-100>%` (despliegue gradual). Un número sin `%` se **rechaza** a propósito
  (no se adivina en una ruta de dinero).
- El porcentaje se reparte con **MurmurHash3 x86_32** sobre `flag + jugador`, de
  forma que **el mismo jugador cae siempre en el mismo lado**, en ambos
  servicios y sin estado compartido.
- Si un flag de porcentaje se evalúa **sin jugador**, **falla cerrado**
  (apagado): no se puede repartir sin una identidad estable.

El núcleo tiene la forma exacta de un *provider* de OpenFeature, así que el día
que haga falta configuración remota se envuelve en un provider y no se reescribe.

## Consecuencias

- **Una sola fuente de verdad**: web y worker resuelven el mismo flag con la
  misma entrada, sin infraestructura intermedia.
- **El apagado de emergencia no es instantáneo**: cambiar el `%` exige cambiar la
  variable de entorno y reiniciar (segundos en Vercel/Railway, pero no un botón
  remoto). Es una carencia **asumida y escrita**.
- **Sin overrides por usuario desde remoto todavía**: la lista blanca se hace por
  variable de entorno. El paso a configuración remota es el envoltorio
  OpenFeature, con su propio ADR.
- **El hash no se cambia nunca**: cambiar el algoritmo re-repartiría a todos los
  jugadores a mitad de un despliegue. Queda fijado en el código y en los tests.

## Alternativas consideradas

- **`@vercel/flags`**: rechazada. No funciona en el worker (Railway), partiría la
  decisión en dos servicios y podría mostrar al jugador algo distinto de lo que
  ejecuta el servidor.
- **OpenFeature + un backend de configuración remota (p. ej. flagd)**: pospuesta,
  no rechazada. Aporta apagado instantáneo y overrides remotos, pero añade una
  pieza de infraestructura más que operar. El núcleo actual ya encaja como
  provider, así que el coste de adoptarla después es bajo.
- **GrowthBook (servicio externo)**: rechazada por ahora. Suma un proveedor
  externo y sus credenciales a un sistema que mueve fondos, a cambio de features
  que todavía no necesitamos.
