# Turborepo 2.9 — Features aplicables a CryptoDuels

> Verificado: 2026-05-29. Turborepo 2.9 (Mar 2026), latest stable: 2.9.15. Proyecto en `^2.9.14` (caret → resuelve a 2.9.15).

Esta es la referencia detallada de las novedades 2.9 que afectan la configuracion de CryptoDuels. La SKILL.md principal solo enumera; aqui van los ejemplos completos.

---

## 1. `description` field en tasks (AI-friendly)

Añade contexto a cada task — Turborepo lo expone a herramientas AI (Claude, Cursor) y a `turbo run --help`. **Recomendado** en proyecto vibe-coded:

```jsonc
{
  "tasks": {
    "build": {
      "description": "Builds Next.js (web) y compila worker TS a dist/. Depende de packages/shared.",
      "dependsOn": ["^build"],
      "outputs": [".next/**", "!.next/cache/**", "dist/**"]
    },
    "compile": {
      "description": "Hardhat compile contracts/ + typechain gen. Pre-requisito de tests.",
      "outputs": ["artifacts/**", "typechain-types/**"]
    },
    "test": {
      "description": "Vitest (web/worker) + Hardhat tests (contracts).",
      "dependsOn": ["compile"]
    },
    "lint": {
      "description": "Biome lint en todo el repo (excepto contracts/ que usa solhint)."
    },
    "type-check": {
      "description": "tsc --noEmit en cada workspace. NO project references (decision Turborepo).",
      "dependsOn": ["^build"]
    }
  }
}
```

**Por que importa**: el director es vibe-coder y delega implementacion a la AI. Las descripciones reducen errores de la AI cuando tiene que decidir que task correr.

---

## 2. `$TURBO_ROOT$` para tsconfig compartido

CryptoDuels tiene `tsconfig.json` en root (declarado en `globalDependencies`). Para una task en `packages/shared` que solo depende del tsconfig root pero no del resto:

```jsonc
// packages/shared/turbo.json
{
  "extends": ["//"],
  "tasks": {
    "type-check": {
      "inputs": ["$TURBO_ROOT$/tsconfig.json", "src/**/*.ts"]
    }
  }
}
```

**Trade-off vs `globalDependencies`**:

| Approach | Cuando usar |
|----------|-------------|
| `globalDependencies: ["tsconfig.json"]` | Cambio de tsconfig invalida cache de TODAS las tasks (build, test, lint, etc.) |
| `$TURBO_ROOT$/tsconfig.json` en `inputs` de task especifica | Solo invalida cache de esa task. **Mas preciso, mas eficiente.** |

CryptoDuels tiene tsconfig en root + tsconfig por workspace, asi que la mayoria de tasks no necesitan invalidar por root tsconfig. **Recomendado**: quitar `tsconfig.json` de `globalDependencies` y añadirlo solo a `type-check` via `$TURBO_ROOT$`.

---

## 3. `$TURBO_EXTENDS$` en package configs

Si `apps/web/turbo.json` extiende el root, antes los arrays se reemplazaban completamente. Ahora puedes appendear:

```jsonc
// apps/web/turbo.json
{
  "extends": ["//"],
  "tasks": {
    "build": {
      "outputs": ["$TURBO_EXTENDS$", "public/sw.js", "public/workbox-*.js"]
    }
  }
}
```

**Use case CryptoDuels**: Serwist (PWA) genera `sw.js` y `workbox-*.js` en `public/` durante el build. Sin `$TURBO_EXTENDS$` tendrias que duplicar todos los outputs del root (`.next/**`, `!.next/cache/**`, `dist/**`).

---

## 4. `turbo query affected` (debugging CI)

`turbo query` paso de experimental a estable en 2.9. Util cuando `--affected` no detecta los paquetes esperados:

```bash
# Ver que paquetes considera "affected" vs main
turbo query "query { affectedPackages(base: \"origin/main\", head: \"HEAD\") { items { name reason { __typename } } } }"

# Output esperado:
# { "data": { "affectedPackages": { "items": [
#     { "name": "web", "reason": { "__typename": "FileChanged" } },
#     { "name": "@cryptoduels/shared", "reason": { "__typename": "DependencyChanged" } }
# ] } } }

# Listar tasks definidas en cada paquete
turbo query "query { packages { items { name tasks { items { name } } } } }"

# Filtrar paquetes que tienen una task especifica
turbo query "query { packages(filter: { has: { field: TASK_NAME, value: \"test\" } }) { items { name } } }"
```

Reemplaza al viejo `turbo run X --dry-run` para diagnostico de cache, filtros y dependencias.

---

## 5. Graceful Shutdown (Railway worker)

Desde 2.9.7, `turbo run dev` (y tasks `persistent: true`) propagan SIGTERM correctamente a child processes. **Relevante para `apps/worker` en Railway durante redeploys**: el WS server recibe la señal y puede ejecutar `drainingSeconds = 30` antes de cerrar conexiones.

Antes de 2.9.7, Turbo mataba child processes con SIGKILL → 30s drain no se ejecutaba → conexiones WS cortadas abruptamente.

**Verificacion en CryptoDuels worker** (`apps/worker/src/index.ts`):
```typescript
process.on("SIGTERM", async () => {
  console.log("SIGTERM received, draining connections...");
  await drainConnections({ timeoutMs: 30_000 });
  process.exit(0);
});
```

Con Turbo 2.9.7+, este handler se ejecuta correctamente cuando Railway hace redeploy.

---

## 6. TypeScript Project References — NO usar (reafirmado 2026)

**Decision oficial Turborepo 2026**: NO usar `references` ni `composite: true` en tsconfig. Razones:

1. **Doble capa de cache**: TypeScript `tsbuildinfo` + Turborepo cache → conflictos de invalidacion.
2. **Mantenimiento manual**: cada vez que se añade/quita un workspace, hay que actualizar `references`.
3. **DX issue**: `tsserver` en VSCode no entiende `references` cuando Turborepo no las usa, "Go to References" rompe.

**CryptoDuels esta alineado**:
- `packages/shared` exporta `.ts` raw via `main: "./src/index.ts"`.
- `apps/web/next.config.ts` usa `transpilePackages: ["@cryptoduels/shared"]`.
- `apps/worker` usa `tsc` o `ts-node` directo, sin `tsc -b`.

**NO añadir** `tsc -b`, `composite: true`, ni `references` al pipeline. Si en el futuro necesitas builds incrementales, considera primero:
- Aumentar `TURBO_REMOTE_CACHE` hit rate
- `turbo run --filter=...` para builds parciales

---

## 7. Future Flags y prep para 3.0

Turborepo 2.9 introdujo `futureFlags` para activar comportamientos de 3.0 antes del release:

```jsonc
{
  "futureFlags": {
    "experimentalObservability": true   // OpenTelemetry export
  },
  "experimentalObservability": {
    "otel": {
      "enabled": true,
      "protocol": "grpc"
    }
  }
}
```

**Para CryptoDuels**: NO activar todavia. El proyecto ya usa Sentry para observabilidad de runtime. OTel para build metrics seria bonito-to-have, no critico.

**Antes del 3.0 release** (TBD 2026-Q3?), revisa `futureFlags` disponibles y migra incremental.

---

## 8. Schema URL canonica

```jsonc
// Canonica actual (confirmada en turbo.json del repo):
"$schema": "https://turbo.build/schema.json"

// Alternativas que redirigen pero NO son canónicas:
// "https://turborepo.dev/schema.json"
// "https://turborepo.com/schema.json"
```

CryptoDuels ya usa la URL canónica en `turbo.json`. Sin acción requerida.

---

## 9. `turbo watch` + `interruptible` (alternativa a `dev --parallel`)

`turbo watch` es dependency-aware: re-ejecuta tasks en el orden del grafo cuando cambian fuentes. Disponible desde 2.x.

```bash
# Re-ejecutar build + type-check al cambiar cualquier fuente
turbo watch build type-check
```

**Diferencia con `turbo run dev`**:

| Modo | Cuándo usar |
|------|-------------|
| `persistent: true` + watcher propio (ej. `next dev`) | La herramienta detecta cambios internamente y tiene hot-reload |
| `turbo watch` + `interruptible: true` | La herramienta NO detecta cambios en dependencias del workspace |

**Para CryptoDuels worker** — si `ts-node --watch` no detecta cambios en `packages/shared`:

```json
// apps/worker/turbo.json (o en root si aplica solo al worker)
{
  "extends": ["//"],
  "tasks": {
    "dev": {
      "persistent": true,
      "interruptible": true,
      "cache": false
    }
  }
}
```

Con `interruptible: true`, `turbo watch dev` reiniciará el proceso del worker cuando `packages/shared` cambie.

**Restricción**: `persistent: true` sin `interruptible` es ignorado por `turbo watch` (el task no se reinicia). `cache: false` sigue siendo obligatorio en `dev`.
