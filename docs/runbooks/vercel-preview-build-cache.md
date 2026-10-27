# Runbook: caché de compilación de Vercel envenenada (stub pnpm .tools)

> **Clase: R (recetario)**

Severidad: SEV3 por defecto; SEV2 si bloquea la vista previa de un despliegue urgente.
Audiencia: quien reciba la alerta. Ejecutable a las 3am: cada paso tiene un
resultado esperado.

## Impacto

Los despliegues de preview de Vercel fallan durante `pnpm install` (compilaciones de ~11s).
Sin impacto en producción — la línea de caché de compilación de producción es
separada y nunca se envenenó en el incidente del 2026-08-31. Las vistas previas
(revisiones de PR, verificación post-merge) no están disponibles hasta que se
mitigue.

## Detección

- Despliegues de Vercel atascados en `● Error` con
  `errorMessage = Command "pnpm install" exited with 2` y duración de compilación
  ≈ 11–14s (fallan antes del paso de verificación del lockfile).
- El log de compilación muestra la prueba clave:
  `/vercel/.local/share/pnpm/.tools/pnpm/12.1.0/bin/pnpm: line 4: syntax
  error near unexpected token ')'` seguido de un fragmento del propio texto de
  ayuda de pnpm (`pnpm's build under pnpm or Bun, or drop --ignore-scripts`).
- Secundaria: dos fracasos consecutivos de preview para ramas distintas mientras
  los despliegues de producción permanecen en `● Ready`.

## Diagnóstico (ordenado)

1. Confirmar que el paso fallido es install (no build): verificar
   `errorMessage` mediante `GET /v13/deployments/<id>?teamId=<team>` (CLI auth en
   `%APPDATA%\com.vercel.cli\Data\auth.json`) o `vercel inspect <url> --logs`.
2. ¿Está production en `● Ready` mientras las previews fallan? Si también falla
   production, escalar: la línea de caché de prod está envenenada y cada despliegue
   está en riesgo.
3. ¿Se cambió recientemente la versión `packageManager` en el `package.json` raíz?
   El artifact envenenado es la instalación de pnpm gestionada por Vercel en
   `.tools/pnpm/<version>/bin/pnpm` — un stub dejado porque Vercel instala las
   herramientas con `--ignore-scripts` y pnpm 12 necesita un postinstall para
   compilar su binario real.
4. Descartar causas del repositorio: `vercel.json` presente y JSON estricto válido
   (sin comentarios JSON5 — el builder los rechaza con
   `Invalid vercel.json file provided`), `installCommand` ≤ 256 caracteres.

## Mitigación

**Caso A — previews fallidas, producción sana (este incidente):**

1. Verificar que `apps/web/vercel.json` existe con el `installCommand` de bootstrap
   de corepack (añadido por la corrección del 2026-08-31). Si está presente, el
   fallo es distinto: ir al Paso 1 de Diagnóstico con el nuevo log.
2. Si falta, restaurarlo. El comando hace tres cosas: instala pnpm vía `corepack
   pnpm` (binario real, omite `.tools`), sobrescribe el stub envenenado con un
   shim que ejecuta `exec corepack pnpm "$@"`, y verifica con `pnpm --version`.
   Mantenerlo debajo del límite de 256 caracteres del esquema.
3. Hacer push y observar la compilación de preview. Esperado: install completa
   (~30s, log muestra `Downloading the pnpm <version> binary`), luego compilación
   turbo normal (~2-3min), despliegue en `● Ready`.

**Caso B — tentación de borrar el donor de caché (NO hacer esto):**

Borrar los despliegues Error NO elimina la instantánea del caché de compilación:
Vercel restaura la caché desde una instantánea almacenada (id como `5Ba8wtMU...`
en el log de compilación), no desde tus despliegues visibles. Verificado en el
incidente: eliminar 6 donors Error no cambió nada. La sobrescritura del shim del
lado del repositorio es la corrección; el botón "Clear Build Cache" del dashboard
es el respaldo si no puedes hacer push del fix de `vercel.json`.

**Caso C — `vercel redeploy` devuelve 400:**

Defecto conocido del CLI (a 2026-08-31): `Error: Invalid request: build should
NOT have additional property command`. No reintentar; disparar una compilación
fresca mediante un git push (commit vacío es válido: `git commit --allow-empty`).

## Verificación tras la corrección

- Preview más reciente en `● Ready` y `HTTP 200` en su URL.
- El log de compilación contiene `Done in <n>s using pnpm v<version>` tras la
  descarga de corepack, y NO líneas de error de sintaxis `.tools`.
- Diagnóstico opcional de una sola vez (solo mientras se aplica el fix por primera
  vez): una compilación con `vercel.json` temporalmente eliminado sigue fallando —
  confirma que el shim de bootstrap está haciendo el trabajo. Restaurar el archivo
  de inmediato después.

## Escalación

No se requiere escalación al propietario — esto es tooling, no fondos. Si los
despliegues de producción también comienzan a fallar (Paso 2 del Caso A), tratar
como SEV2 y considerar la vía "Clear Build Cache" del dashboard además de la
corrección del repositorio.

- Última prueba: 2026-09-01 (incidente en vivo — la cadena de preview de Vercel
  se recuperó por completo).