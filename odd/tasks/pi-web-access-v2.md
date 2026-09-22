# ODD — pi-web-access-v2

**Estado**: EN CURSO · **Creado**: 2026-09-22 · **Rama**: `cryptoduels-team/worktree1-NOBORRAR` · **Clasificación**: SUSTANCIAL (extensión + script + ciclo de vida)

## Objetivo

Dos frentes autorizados por el director:

1. **Cambiar el orden de preferencia de `fetch_content`**: el navegador real pasa a ser el fallback preferido y el proxy `r.jina.ai` queda como último recurso.
2. **Automatizar y securizar el ciclo de vida de SearXNG**: eliminar el arranque/parada manual, con las mejores prácticas de 2026.

## Problema y por qué

**Sobre el orden.** El modo `auto` prefería `r.jina.ai`. En las pruebas e2e el proxy devolvió 403 sobre `github.com` por abuso de terceros:

```
{"name":"AbuseAlleviationError","status":40305,
 "message":"Anonymous access to domain github.com blocked ... DDoS attack suspected"}
```

Un proxy compartido cuya disponibilidad depende del comportamiento de otros usuarios no puede ser el fallback preferido. Y filtra a un tercero cada URL consultada.

**Sobre el ciclo de vida.** El script es manual (`start`/`stop`). Además contiene un defecto de seguridad real: `chmod 600` sobre la clave **no hace nada en Windows**. Verificado con `icacls`: la ACL muestra herencia completa para SYSTEM, Administradores y el usuario. El script ofrecía una falsa sensación de seguridad.

## Investigación: estándares 2026

**Ciclo de vida (documentación oficial de Pi, `extensions.md`):**

> "Extension factories may run in invocations that never start a session. **Do not start background resources such as processes, sockets, file watchers, or timers from the factory.** Defer background resource startup until `session_start` or the command/tool/event that needs the resource. Register an **idempotent `session_shutdown` handler** to close any session-scoped resources you start."

Esto fija la arquitectura: arranque **perezoso** desde la herramienta que lo necesita, parada en `session_shutdown`, y ningún recurso de fondo desde la factoría.

**SearXNG autoalojado (guía de operación de `mcp-searxng`, 2026):**

- Mantener el overlay pequeño e **heredar los defaults mantenidos** (`use_default_settings: true`) — ya se cumple.
- `server.secret_key` único y generado; **nunca** el placeholder `ultrasecretkey` — ya se cumple.
- `server.limiter: true` + Valkey + proxy inverso son los controles **de una instancia expuesta a Internet**. Para una instancia privada el control correcto es no exponerla y atarla a localhost.
- Interpretar fallos conservadoramente: 401 = credenciales; 403 = capacidad denegada en algún punto; **429 = parar y retroceder**; 5xx = SearXNG, proxy o dependencia.

**Instalación nativa vs Docker (guía 2026):** el camino nativo se justifica solo *"if Docker is unavailable on your machine"* — exactamente este caso (sin Docker y sin WSL). La misma guía advierte que lo nativo exige *"writing your own process manager config (a systemd unit or equivalent)"*, que es lo que este documento resuelve.

## Decisión del director

- Orden de preferencia: **navegador antes que proxy**.
- Ciclo de vida automatizado; no debe depender de que el humano lo apague a mano.

## Decisiones de diseño (propias, con justificación)

**1. Tier de navegador vía `chrome --dump-dom --virtual-time-budget`, no CDP ni Playwright.**

Medido, no supuesto:

| Objetivo | Resultado con `--dump-dom` |
|---|---|
| `github.com/earendil-works/pi` | 386 KB DOM → **13.019 chars** (el proxy da 403) |
| `docs.roninchain.com/.../guidelines` | 61 KB DOM → 5.407 chars |
| `vercel.com` (SPA) | 636 KB DOM → texto útil |
| `app.uniswap.org` (SPA) | **falla** (página de error de 216 bytes) |

Un solo proceso, sin WebSocket, sin tramas JSON-RPC y sin dependencias, frente a ~150 líneas de CDP o añadir Playwright. Se acepta la limitación de uniswap y se documenta la escalada.

**2. Ciclo de vida: perezoso + inactividad + shutdown + reaper.**

- Arranque **en la primera búsqueda**, no al abrir Orca: más eficiente que arrancar en cada apertura.
- Parada por **inactividad** (10 min) para sesiones largas sin búsquedas.
- Parada en **`session_shutdown`** (idempotente) — cubre el cierre de Orca.
- **Reaper** al arrancar: limpia huérfanos de sesiones muertas a golpe de kill.
- **Vigilante por PID del propietario**: si el proceso dueño (Pi) desaparece, SearXNG se apaga solo. Cubre el kill duro, donde `session_shutdown` nunca llega.

**3. Narrowcast de secretos en Windows:** `chmod` se sustituye por `icacls` (`/inheritance:r` + permiso solo al propietario).

## Alcance

**Dentro**: orden direct → navegador → proxy; ciclo de vida perezoso con vigilante; `icacls`; tope de tamaño del log; reaper de huérfanos.

**Fuera**: CDP propio; añadir Playwright como dependencia; limiter + Valkey (solo aplican a instancias expuestas); registro como servicio de Windows (contradice el arranque perezoso).

## Tareas

1. Documento de feature — este artefacto.
2. Endurecer `searxng.sh`: `icacls`, tope de log, reaper, vigilante por PID.
3. Verificar el endurecimiento: ACL real, reaper, vigilante.
4. Añadir el tier de navegador a `web-tools.ts` con guard SSRF y revalidación de URL final.
5. Reordenar a direct → navegador → proxy.
6. Añadir el ciclo de vida perezoso a la extensión.
7. Re-ejecutar el banco de pruebas y verificar el orden nuevo.
8. Cierre: work-unit commit + reporte de checks fallidos/omitidos.

## Evidencia de cierre

**1. Orden nuevo verificado** (banco `~/.pi/services/verify/harness-v2.mjs`):

| URL | directo | resultado `auto` |
|---|---|---|
| `example.com` | 288 chars | `direct` (suficiente) |
| `www.reddit.com/r/rust/` | flojo | **`proxy`** (navegador 469 < umbral, proxy 654) |
| `app.uniswap.org` | flojo | **`proxy`** (navegador 151, proxy 193) |
| `github.com/earendil-works/pi` | 7.226 chars | `direct` (>umbral tras aislar `<main>`) |

El navegador se elige cuando el directo es flojo; el proxy solo se consulta si **ni** directo **ni** navegador rinden. Medido con `mode=browser` explícito: 1.624 ms.

**2. Guard SSRF: 6/6 bloqueados** — `169.254.169.254`, `127.0.0.1`, `localhost`, `[fd00::1]`, `file://`, `foo.internal`.

**3. Ciclo de vida verificado en ambas direcciones:**

| Escenario | Resultado |
|---|---|
| Propietario **muerto** (kill duro simulado) | SearXNG se apagó solo a los **16 s** (log: "dueno 999999 desaparecido") |
| Propietario **vivo** tras 25 s | Siguió corriendo, sin falso positivo; búsqueda OK (42 resultados) |
| `session_shutdown` | Handler registrado (confirmado en el banco) |
| Arranque perezoso | SearXNG **apagado** + `web_search` → arrancó solo y respondió en **572 ms** |

**4. Endurecimiento de la clave** — `doctor` reporta `CHRISTIAN-W11\chris:(R)` y "OK: herencia removida, permiso solo al propietario".

## Defectos propios encontrados y corregidos durante la verificación

Declarados porque las pruebas los cazaron, no el diseño:

1. **`restrict_key_file` solo se llamaba al crear la clave.** Si ya existía, el endurecimiento no se aplicaba. Corregido llamándolo desde `preflight` (idempotente en cada arranque).
2. **`doctor` daba falso positivo**: su `grep` buscaba "Users" y lo encontraba en la propia ruta `C:/Users/...`. Corregido descartando la ruta de la primera línea.
3. **El vigilante nunca arrancaba**: embebía funciones con `declare -f` dentro de `bash -c`, frágil y fallaba en silencio. Reescrito autocontenido, con log propio en `watchdog.log`.
4. **El vigilante parecía muerto en `doctor`**: verificaba su vida con `tasklist`, pero `$!` de un proceso bash de MSYS no es el PID que reporta Windows. Corregido usando `kill -0`.
5. **Calidad de extracción**: GitHub devolvía 13k chars de menús que superaban el umbral y desactivaban el navegador. Corregido aislando `<main>`/`<article>` y limpiando caracteres de ancho cero (rompían el colapso de líneas vacías en Docusaurus).
6. **Error de mi prueba**, no del código: usé `tasklist` filtrando `explorer.exe`, que no estaba corriendo, así que el PID salió vacío.

## Límites declarados

> **Actualización (v3).** Los límites 1 y 3 de esta lista **quedaron resueltos** en `pi-web-access-v3`. Se conservan abajo con su estado real para que nadie lea este documento y crea que una vulnerabilidad ya cerrada sigue abierta.

- ~~**El tier de navegador no revalida redirects.**~~ **RESUELTO en v3 — y era peor de lo que decía aquí.** No era una limitación teórica: se demostró explotable. Un redirect del lado del cliente (`<meta http-equiv="refresh">`) hacia `http://127.0.0.1:PUERTO/` **fugaba contenido de servicios internos** al resultado de `fetch_content`, porque la validación por salto no ve la navegación del navegador. Cerrado con un proxy local validador que inspecciona cada destino.
- **Diagnóstico corregido.** No fallan "algunos sitios": es un **error interno de Chrome** (`client packet length exceeds 255 buffer`) que Chrome *renderiza como si fuera el documento*. `curl` obtiene 200 con 66 KB de la misma URL. Reproducible 3/3 (`app.uniswap.org`) frente a 3/3 correcto (`vercel.com`). Se probaron 6 combinaciones de flags: **ninguna lo evita**. Sigue siendo límite abierto; el proxy es el último recurso.
- ~~**La extensión invoca `bash`**~~ **RESUELTO en v3.** Ahora se resuelve desde ubicaciones conocidas (`C:\Program Files\Git\bin\bash.exe`) con override `PI_BASH_BIN`, y si no aparece da un error accionable en vez de un fallo críptico.
- El código HTTP del tier de navegador es **desconocido** (0): `--dump-dom` no lo expone, así que el encabezado lo omite en vez de inventar un 200. *Sigue vigente.*

