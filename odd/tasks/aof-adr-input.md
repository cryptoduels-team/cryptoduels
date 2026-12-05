# ADR-input al director — AOF del Redis gestionado (hallazgo de traspaso T3)

> 2026-12-05 · Generado por la conversación del traspaso T3 (fase AOF). NO es
> una decisión: la regla 5 del repo prohíbe producto/operación desde fuera.

## La contradicción de evidencia (medida, no especulada)

| Fuente | Qué dice | Fecha |
|---|---|---|
| `docs/runbooks/redis-loss.md` §4.1 | `CONFIG GET appendonly` → **`no`**, ventana de pérdida 60 s, drill medido en entorno aislado | 2026-11-08 |
| `railway config plan --json` → `currentGraph.resources[database.Redis].deploy.startCommand` | `... --appendfsync everysec --appendonly yes ...` embebido en el comando de arranque LIVE de producción | 2026-12-05 |

Las dos lecturas pueden convivir si el entorno aislado del drill (un servicio
Redis provisionado aparte) quedó en `appendonly no`, mientras que la instancia
de producción lleva el flag activo desde su despliegue. También pueden
convivir si alguien tocó el dashboard sin el procedimiento del §4.2 (el
incidente del 2026-11-08 demostró que arrancar `--appendonly yes` sobre un
volumen con solo un RDB **descarta el RDB** y fuerza un replay de ~860k
bloques).

## Lo que depende de la respuesta

- **Si el `CONFIG GET appendonly` real en producción es `yes`**: la ventana de
  pérdida es ~1 s (cada `operator:inflight:{nonce}` vive ≤ 1 s sin persistir),
  el riesgo AOF de §4.2 ya se pagó, y el runbook §4.1 debe actualizarse (la
  tabla quedó desactualizada respecto al flag).
- **Si es `no`** (startCommand lo declara pero el Redis está en otra build u
  otra config): el procedimiento §4.2 aplica tal cual — `CONFIG SET appendonly
  yes` en caliente, verify, y solo entonces persistir el flag.

## Cómo resolverlo (30 s, sin WSL)

El Redis de Railway solo es accesible desde la red privada — el worker es el
puente. La vía más corta es que el worker exponga una línea de diagnóstico
que haga `CONFIG GET appendonly` en su boot (log `redis:persistence_probe`,
fail-open si el usuario no tiene permiso de CONFIG) — permite leer la
realidad de producción en Axiom sin abrir shell. Alternativa sin código:
entrar al shell del contenedor Redis desde el dashboard de Railway y correr
`redis-cli -a $REDIS_PASSWORD CONFIG GET appendonly`.

## Recomendación

Activar AOF everysec (lo elegiste en la conversación): la ventana de 60 s ya
tiene su compensación por reconciliación on-chain (§4), pero ~1 s es
objetivamente mejor y el costo es el paso dual documentado. Lo único que
falta es saber si ya está activo para no re-ejecutar el procedimiento sin
necesidad.

PER: la ruta «reinicio abrupto pierde 60 s de writes op» se restringe a ~1 s;
la ruta «arranque con flag mal aplicado descarta el RDB» queda monitorizada
por la verificación §4.2 paso 2 (log `DB loaded from disk` visible).
