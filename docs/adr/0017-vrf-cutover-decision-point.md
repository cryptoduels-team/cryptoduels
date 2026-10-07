# Cutover VRF detenido en el punto de decisión

**Estado**: Aceptado
**Fecha**: 2026-10-07
**Supersede**: ningún ADR anterior — el ciclo VRF nunca se había migrado.

## Contexto

El ciclo de vida de una solicitud VRF (se registra el request al crear el duelo, se espera el callback, el reaper cancela si expira, y el callback resuelve y paga) vivía repartido en varios módulos imperativos: el registro en `DuelStateManager`, el callback en `events/commands/resolved.ts` con su doble comprobación en `vrf-double-check.ts`, y el timeout en el reaper basado en bloques.

Existe una máquina XState v5 para esa ventana (`vrf-request-machine.ts`): estados REQUESTED → PENDING_CALLBACK → FULFILLED | TIMED_OUT, guardas `requestIdValid`, `duelStillActive` y `callbackTimedOut`, reloj inyectado, y el estado del duelo inyectado por evento (`STATUS_CHANGED`) para que el actor siga siendo puro: no lee el store, no se suscribe a nada.

El **cutover del callback** ya está hecho detrás de `VRF_USE_XSTATE` (default `false`): la máquina decide si ese callback cumple la solicitud y las mismas funciones de efecto reales hacen el trabajo. La paridad contra el servicio real está verificada escenario por escenario —callback válido, duelo ya resuelto, duelo cancelado, timeout previo, callback duplicado y `requestId` desconocido— con un caso que se observó **fallando** antes de alinear los dos caminos.

## Decisión

El cutover **se detiene en el punto de decisión**. La máquina es la autoridad sobre *si hay que pagar* un callback; el registro de requests, el timeout del reaper y la propagación de estado **siguen siendo imperativos**.

El motivo es concreto: migrar el resto exige mantener **un actor vivo por duelo abierto**, con TTL, limpieza al terminar y una semántica explícita para el reinicio del worker (donde los actores se pierden). Eso es **duplicar estado en la ruta del dinero** a cambio de poco: el registro actual ya hace ese trabajo y está cubierto por tests. El valor de la máquina está en las guardas y en el "exactamente una vez" del pago, y eso ya está capturado.

## Consecuencias

- **Dos mecanismos conviven**: la máquina (decisión de pago) y el registro imperativo (seguimiento y timeout). Cada uno con su test. El ciclo VRF **no** queda con una única fuente de verdad, y eso es una carencia asumida y escrita, no un olvido.
- **El flag está apagado por defecto** y tiene doble red: la variable de entorno y el valor por defecto del constructor. Un sitio de construcción que se olvide de pasarlo mantiene el camino legacy. Con el flag apagado el comportamiento es idéntico al de antes.
- **La paridad es igualar, no mejorar.** Cuando la máquina discrepaba del legacy en un caso (`requestId` desconocido), se alineó la máquina al legacy porque el callback on-chain es autoritativo. Si el comportamiento del legacy es discutible, se arregla **en el legacy**, con su propio cambio y su propia decisión; no escondido detrás de un flag.
- **Se conserva el hueco ya aceptado** al no migrar el ciclo completo del duelo: los caminos de estado imposible que hoy tapa la vigilancia (comprobaciones dispersas) en vez de la construcción siguen así, cada uno con su test.
- **Criterio para revisar esta decisión**: si el registro imperativo pasa a ser fuente de bugs de fondos (por ejemplo, un timeout que cancela un duelo ya resuelto, o un request que se pierde y deja un duelo sin resolver), entonces sí se justifica el cutover completo con su registro de actores, su TTL y su política de reinicio.

## Alternativas consideradas

- **Migrar el ciclo VRF completo** (registro, timeout, propagación de estado a la máquina): rechazada por el estado nuevo que introduce en la ruta del dinero y porque el registro actual ya está probado. Es la opción que este ADR deja explícitamente fuera hasta que exista una razón medida.
- **Descartar la máquina y quedarse con el camino imperativo**: rechazada porque las guardas y la garantía de pago único **sí** aportan en el punto que más importa, y ya están verificadas contra el servicio real.
- **Mantener el cutover apagado indefinidamente**: rechazada porque un flag que nunca se enciende es deuda silenciosa; o se enciende cuando la confianza operativa lo permita, o se retira.
