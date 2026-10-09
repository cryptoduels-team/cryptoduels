# Logs como flujo de eventos: stdout + agregador, nunca carpetas en el repo

**Estado**: Aceptado
**Fecha**: 2026-10-08
**Supersede**: ningún ADR anterior — el logger (ADR-0012) fija el motor (pino), no el destino.

## Contexto

Se propuso organizar los logs en una carpeta versionada con subcarpetas por día, fecha y hora, para "poder ver todo lo que ocurre". Es una idea razonable desde la intuición, pero choca con el estándar de la industria y con cómo funcionan las plataformas donde corre este proyecto:

- **12-Factor, Factor XI ("Treat logs as event streams")**: *"A twelve-factor app never concerns itself with routing or storage of its output stream. It should not attempt to write to or manage logfiles. Instead, each running process writes its event stream, unbuffered, to stdout."* El destino lo decide el **entorno**, no la app.
- El worker corre en **Railway** y la web en **Vercel**, ambos con **contenedores efímeros**: cualquier fichero que escriba el proceso **desaparece** al reiniciar/escalar. El worker además escala horizontalmente (varias instancias), así que no existe "un" fichero de logs.
- Escribir ficheros en producción trae problemas conocidos: **rotación** que hay que programar, **disco** que se llena si falla, **concurrencia** entre instancias, y **secretos** que terminan en un fichero (y en git si se versiona).
- El repo ya **ignora `*.log`** y el logger ya soporta un *tee* a fichero opcional (`WORKER_LOG_FILE`), pensado para desarrollo y tests.

## Decisión

1. **Producción**: la app escribe **una línea JSON por evento a stdout** y **no gestiona ficheros**. Railway/Vercel capturan el stream; la retención, la búsqueda y las alertas las da un **agregador** conectado por un *log drain*.
2. **Nada de carpetas de logs en el repo**: ni `logs/`, ni commits de logs. Sería una carpeta por *categoría* (lo contrario de Screaming Architecture, que agrupa por **capacidad**), y metería datos efímeros, ruidosos y con posibles secretos en el control de versiones.
3. **Local (desarrollo/tests) sí hay fichero**: `WORKER_LOG_FILE` apunta a `.tmp/` (ignorado por git). Es la única excepción, y es una comodidad del desarrollador, no un mecanismo de producción.
4. **Una sola forma de log** en toda la plataforma: `{ action, level, timestamp, ...campos }`. El worker (pino) y los scripts de deploy (`deployLog`) la comparten para que **un mismo filtro** los lea a ambos.
5. **El stack de consulta es el estándar**: `railway logs` / Vercel para lo reciente, `jq` para filtrar, y un **drain** (Axiom, Better Stack, Datadog…) para histórico y alertas.

## Consecuencias

- **Positiva**: cero gestión de ficheros en la app; los logs sobreviven a reinicios y escalado; una sola forma de log para todo; nada de secretos en git.
- **Negativa / trabajo pendiente**: **Railway no tiene log drain nativo** y **Vercel retiene 1 hora**, así que hoy la búsqueda histórica es limitada. Para "ver todo lo que ocurre" en el pasado hace falta **contratar/montar un drain**: es el paso que cierra de verdad la necesidad que motivó la propuesta.
- **Riesgo aceptado**: sin drain, un incidente de hace días puede no ser investigable más allá de lo que retenga cada proveedor.

## Alternativas consideradas

- **Carpetas de ficheros por día/hora dentro del repo** (la propuesta): rechazada. No funciona con contenedores efímeros ni con múltiples instancias, exige rotación y limpieza propias, y contamina git. El objetivo (ver todo ordenado por tiempo y por evento) lo cumple el agregador **virtualmente**, sin que la app escriba nada.
- **Pino con transport a fichero en producción**: rechazada por lo mismo; añade E/S y rotación sin resolver la búsqueda multi-instancia.
- **SDK de proveedor dentro de pino** (`pino-axiom`, `pino-datadog`): aceptable más adelante, pero acopla el worker a un proveedor; un **drain** externo mantiene la app ignorante del destino (Factor XI).
