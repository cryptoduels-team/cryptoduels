# Diagnostic File Tee — Worker Logger

Patrón de seguridad implementado en `apps/worker/src/logger.ts` (engram #1707).

## Propósito

En tests de integración, el `globalSetup` de Playwright **no reenvía de forma
fiable** el stdout del worker child al reporter de tests. El tee escribe cada
línea de log además a un archivo, activado solo en entornos de test.

**Default: OFF en producción.** Solo activo cuando `WORKER_LOG_FILE` está definido
(habitualmente en `.env.integration`).

## Protecciones de seguridad

### 1. Path containment
El path resuelto DEBE estar dentro de `process.cwd()` o `os.tmpdir()`. Cualquier
path fuera de estos roots es rechazado con un `warn` de una sola vez. Previene
ataques de env-injection que redirigirían los appends a archivos del sistema.

### 2. Stat-based probe
Detecta el caso "path es un directorio" — `appendFileSync` hace no-op silencioso
en Windows para directorios. Se combina con write probe para permisos y
filesystems de solo lectura.

### 3. Boot probe + write probe
Si el path es aceptado pero la primera escritura falla (disco lleno, permiso
denegado), el tee se deshabilita y el operador recibe un `warn` único. Silent
never-writing es peor que fallo visible.

### 4. Silent runtime degradation
Errores per-line en `teeToFile` se silencian — el worker nunca crashea por un
archivo de diagnóstico. El probe al arrancar ya validó el path; un fallo en
tiempo de ejecución es transitorio (disco lleno a mitad de la ejecución, etc.).

## Implementación (resumen)

```typescript
// Resolución una sola vez en carga del módulo
const LOG_FILE_PATH = resolveLogFilePath();

function resolveLogFilePath(): string | undefined {
  const raw = process.env.WORKER_LOG_FILE?.trim();
  if (!raw) return undefined;

  const resolved = resolve(raw);
  // 1. Path containment check
  if (!isInsideRoot(resolved, cwd) && !isInsideRoot(resolved, tmp)) {
    // warn + return undefined
  }
  // 2. Stat probe (directorio) + 3. Write probe (permisos)
  try {
    const stats = statSync(resolved, { throwIfNoEntry: false });
    if (stats?.isDirectory()) { /* warn + return undefined */ }
    appendFileSync(resolved, '', 'utf8'); // write probe
  } catch { /* warn + return undefined */ }

  return resolved;
}

function teeToFile(line: string): void {
  if (!LOG_FILE_PATH) return;
  try {
    appendFileSync(LOG_FILE_PATH, `${line}\n`, 'utf8');
  } catch {
    // 4. Silent degradation per-line
  }
}
```

## Invariantes

- Env changes mid-process no retarget el tee (se resuelve una sola vez al cargar el módulo)
- El tee solo añade (append), nunca trunca
- El path se valida con forward slashes en Linux/Railway y backslashes en Windows
