# Turborepo 3.0 — Deprecaciones y migración

> Verificado: 2026-05-29. Turborepo 3.0 en **canary** (sin release estable). Stable actual: 2.9.15. Todos los deprecated de 2.9 se eliminan en 3.0. CryptoDuels ya está limpio de todas las rutas deprecadas.

---

## Estado de 3.0 (Mayo 2026)

Turborepo 3.0 está en canary activo. Novedades previstas:

- **`turbo docs`**: indexa todo el monorepo (READMEs, comentarios, dependency graph) en un vector store local. Los AI agents pueden consultar el repo para obtener respuestas sintetizadas basadas en el código real.
- **Soporte nativo Bun workspaces**: detecta `bun.lockb` / `bun.lock` y optimiza la estrategia de caché para Bun. CryptoDuels usa pnpm — sin impacto.
- **Eliminación de todos los deprecated de 2.9** (ver tabla abajo).

Migración prevista: adoptar los future flags en 2.9, luego bumping a 3.0 es solo borrar los flags y cambiar la versión.

---

## Tabla de deprecaciones 2.9 → 3.0

| Feature deprecada | Estado | Reemplazo |
|---|---|---|
| `--parallel` flag | Deprecated 2.9, eliminado en 3.0 | `persistent: true` en la task + `concurrency` en `turbo.json` |
| `--daemon` / `--no-daemon` / `TURBO_DAEMON` | Deprecated 2.9, eliminado en 3.0 | Daemon ya no se usa en `turbo run`; sigue activo en `turbo watch` y LSP |
| `TURBO_REMOTE_ONLY` / `--remote-only` | Deprecated 2.9, eliminado en 3.0 | `--cache=remote:rw` |
| `--remote-cache-read-only` | Deprecated 2.9, eliminado en 3.0 | `--cache=local:rw,remote:r` |
| `--no-cache` | Deprecated 2.9, eliminado en 3.0 | `--cache=` (vacío) o `"cache": false` en la task |
| `turbo-ignore` | Deprecated 2.9, eliminado en 3.0 | `turbo query affected` — más preciso y sin dependencia externa |
| `--graph` con `.png`/`.jpg`/`.pdf`/`.json` | Deprecated 2.9, eliminado en 3.0 | Usar `.svg`, `.html`, `.mermaid`, `.dot`; o `turbo query` para acceso programático |
| `--scope` en `turbo prune` | Deprecated 2.9, eliminado en 3.0 | Argumento posicional: `turbo prune web` |
| `globalDependencies` / `globalEnv` / `globalPassThroughEnv` en root | Deprecated 2.9, eliminado en 3.0 | `globalConfiguration` future flag → `global.inputs` / `global.env` / `global.passThroughEnv` |

---

## Future Flags disponibles en 2.9

Habilitar un future flag cambia el global hash — todos los tasks pierden caché en la siguiente ejecución. Adoptar de forma incremental.

```jsonc
// turbo.json — futureFlags actuales (2.9.15)
{
  "$schema": "https://turbo.build/schema.json",
  "futureFlags": {
    // Mueve globalEnv / globalDependencies bajo la clave "global"
    // Usar top-level keys con este flag activo = hard error
    "globalConfiguration": true,

    // En errores de task, solo muestra el hash en lugar del log completo
    // Reduce ruido en outputs de CI
    "errorsOnlyShowHash": true,

    // Métricas OpenTelemetry (requiere también "experimentalObservability" config)
    "experimentalObservability": true
  }
}
```

### Migración con `globalConfiguration`

Antes (deprecated):
```jsonc
{
  "$schema": "https://turbo.build/schema.json",
  "globalEnv": ["NODE_ENV", "CI"],
  "globalDependencies": ["tsconfig.json"],
  "tasks": { ... }
}
```

Después (con `globalConfiguration` future flag):
```jsonc
{
  "$schema": "https://turbo.build/schema.json",
  "futureFlags": { "globalConfiguration": true },
  "global": {
    "env": ["NODE_ENV", "CI"],
    "inputs": ["tsconfig.json"]
  },
  "tasks": { ... }
}
```

> **CryptoDuels**: el `turbo.json` real no usa `globalEnv` ni `globalDependencies` — ya gestiona dependencias de tsconfig mediante `$TURBO_ROOT$` en `inputs` de tasks concretas. No hay migración pendiente.

---

## OpenTelemetry con OTLP (experimental)

```jsonc
{
  "futureFlags": { "experimentalObservability": true },
  "experimentalObservability": {
    "otel": {
      "enabled": true,
      "endpoint": "http://otel-collector.example.com:4317",
      "protocol": "grpc"
    }
  }
}
```

Compatible con Grafana, Datadog, Honeycomb, y cualquier backend OTLP. Envía métricas de duración de tasks, cache hits/misses, y errores.

---

## Checklist pre-3.0 para CryptoDuels

- [x] `"tasks"` key (no `"pipeline"`) — ya correcto
- [x] `turbo prune web` (no `--scope`) — ya correcto
- [x] Sin `globalDependencies` ni `globalEnv` en root — ya correcto
- [x] Sin `--parallel` en scripts — ya correcto
- [x] Sin `--daemon` en scripts — ya correcto
- [ ] Considerar `globalConfiguration` future flag antes de 3.0 (bajo riesgo, no urgente)
- [ ] Considerar `errorsOnlyShowHash` para reducir ruido en CI cuando se reactive
