# ODD — pi-web-access-v3

**Estado**: EN CURSO · **Creado**: 2026-09-22 · **Rama**: `cryptoduels-team/worktree1-NOBORRAR` · **Clasificación**: SUSTANCIAL (superficie de seguridad + refactor de extensión)

## Objetivo

Cerrar los tres límites declarados en `pi-web-access-v2`, con la clasificación que resultó de la revisión:

1. **#1 — Vulnerabilidad demostrada**: el tier de navegador no revalida redirects. Un redirect del lado del cliente (meta-refresh/JS) permite leer servicios internos. **Arreglar.**
2. **#3 — Fragilidad barata**: la extensión invoca `bash` asumiendo que está en el PATH. **Arreglar.**
3. **#2 — Límite real, diagnóstico corregido**: no fallan "algunos sitios"; es un error interno de Chrome (`client packet length exceeds 255 buffer`) que Chrome renderiza como documento. **Solo corregir la redacción del documento.**

## Problema y por qué (evidencia de la revisión)

**#1 — Demostrado, no teórico.** Pruebas ejecutadas:

| Vector | Resultado |
|---|---|
| Redirect HTTP público → `127.0.0.1:8888` lanzado por Chrome | Chrome lo sigue: **6.451 bytes** del SearXNG interno |
| Ese mismo redirect a través de `fetch_content` | **Bloqueado** — `fetchDirect` lanza SSRF antes de llegar al navegador |
| **Redirect cliente (meta-refresh) a través de `fetch_content`** | **FUGÓ**: `mode=browser`, contenido interno devuelto |

Causa raíz: el guard valida la URL inicial y `--dump-dom` nunca expone dónde terminó la navegación. Un meta-refresh no es un redirect HTTP, es navegación del navegador, así que la validación por salto no lo ve.

**#2 — Diagnóstico corregido.** `curl` obtiene 200 con 66 KB de la misma URL que Chrome convierte en 216 bytes. Reproducible 3/3 (uniswap) frente a 3/3 correcto (vercel). Se probaron 6 combinaciones de flags (headless antiguo, sin `--virtual-time-budget`, con 15 s, anti-detección, `--window-size`): ninguna lo arregla. No es configurable desde fuera.

## Decisión del director

Arreglar #1 y #3, y corregir la redacción de #2. Rechazado explícitamente atacar #2 con CDP/Playwright (dependencia o ~150 líneas por un sitio concreto).

## Decisión de diseño: proxy validador

Se verifica **antes** de proponerlo (prueba A/B con PoC de ~120 líneas):

| Caso | Resultado |
|---|---|
| URL maliciosa (meta-refresh a interno) por el proxy | 172 bytes, **sin fuga** |
| Página pública por el proxy (control) | 564 bytes, `Example Domain` → **navegación intacta** |

Detalle crítico: Chrome **ignora el proxy para loopback** por defecto. Sin `--proxy-bypass-list="<-loopback>"` la protección es aparente. Es la trampa que hace creer a mucha gente que está cubierta.

Alternativas descartadas:
- Obligar a `mode="browser"` explícito: **no arregla nada** — el navegador sigue siendo vulnerable cuando se usa.
- Desactivar JS en el navegador: mata la razón de tener el tier (renderizar SPAs).
- Validar solo la URL resuelta: inútil, la navegación del cliente ocurre después.

**Fail closed**: si el proxy no arranca, el tier de navegador **no navega**. Un fallo del guard no puede degradar a "sin guard".

## Alcance

**Dentro**: módulo `safe-proxy.ts`; integración `--proxy-server` en el tier de navegador con fail-closed; resolución robusta de `bash`; corrección de la redacción de #2 en `pi-web-access-v2.md`.

**Fuera**: CDP/Playwright para #2; proxy para el modo `direct` (ya valida por salto).

## Tareas

1. Documento de feature — este artefacto.
2. Extraer el módulo `safe-proxy.ts` (proxy validador reutilizando el guard existente).
3. Convertir la extensión a directorio (`web-tools/index.ts`) para aislar el proxy.
4. Integrar el proxy en el tier de navegador con fail-closed.
5. Resolver `bash` desde ubicaciones conocidas con override `PI_BASH_BIN`.
6. Verificar: la fuga queda cerrada, la navegación pública sigue viva, el guard SSRF no se degrada.
7. **Re-verificar el desbloqueo de rutas SDD** (el refactor a directorio podría romperlo).
8. Corregir la redacción de #2 en el documento v2.
9. Cierre: work-unit commit + reporte.

## Restricción de método

**Prohibido abrir ventanas de navegador visibles.** Una prueba anterior con ventana real invalidó su propio resultado al cerrarla el director. Todo headless.

## Evidencia de cierre

**1. La fuga queda cerrada** (banco `verify/harness-v3.mjs`, con SearXNG arriba como objetivo interno real):

| Prueba | v2 | v3 |
|---|---|---|
| meta-refresh → `127.0.0.1:8888` en modo `auto` | **FUGABA** | `FUGA=no` |
| meta-refresh → `127.0.0.1:8888` en modo `browser` | **FUGABA** | `FUGA=no` |

**2. La navegación pública no se rompe** (control): `example.com` → 291 chars con `mode=browser`; `vercel.com` → 1.809 chars con `mode=direct`.

**3. Guard SSRF directo: 5/5** — `169.254.169.254`, `127.0.0.1:8888`, `localhost`, `[fd00::1]`, `file://`.

**4. Cargador real de Pi, verificado con `pi --print`** tras retirar la versión antigua:

```
- documentation: available; tools=["fetch_content"]
- open-web: available; tools=["web_search","source_check","fetch_content","get_search_content"]
```

Las rutas SDD sobreviven al refactor a directorio. `jiti` acepta el `.ts` explícito en el import (necesario para que el módulo también cargue con Node a secas).

**5. Arranque perezoso con bash resuelto**: `web_search` respondió (2 resultados) con SearXNG apagado, levantándolo solo.

## Defecto propio encontrado durante la verificación

Al correr el banco, **el proceso Node no terminaba** (timeout de 600 s).

Primer intento de arreglo: sospeché de los sockets de túnel CONNECT sin cerrar y los rastreé para destruirlos. **No era eso** — el proceso siguió sin terminar. Lo mido con `process.getActiveResourcesInfo()` y aparece la causa real: **dos `PipeWrap` vivos indefinidamente**.

Causa: `execFile` captura stdout/stderr con tuberías, y el script arranca SearXNG con `nohup … &`. Ese **nieto hereda las tuberías**, así que Node nunca recibe el EOF y mantiene el handle. En una sesión larga de Pi eso habría acumulado tuberías y, peor, impedido el cierre limpio del proceso.

Arreglo verificado: `spawn` con `stdio: "ignore"` en las llamadas al script. Confirmado: handles de vuelta a la línea base y **el banco completo termina con exit code 0**.

Registro las dos cosas —el arreglo equivocado y la medición que encontró el correcto— porque el valor está en que no volví a adivinar.

## Estado de los tres límites tras v3

| Límite | Estado |
|---|---|
| #1 redirects del navegador | **RESUELTO** (proxy validador con fail-closed) |
| #2 `--dump-dom` falla en algunos sitios | **ABIERTO** — error interno de Chrome, ninguna combinación de flags lo evita |
| #3 `bash` en el PATH | **RESUELTO** (resolución por ubicaciones conocidas + `PI_BASH_BIN`) |

Residuo declarado del proxy: TOCTOU por DNS rebinding (un host que resuelva público al validar y privado al conectar). Es el mismo residuo que ya tenía el guard de `safeFetch`.

