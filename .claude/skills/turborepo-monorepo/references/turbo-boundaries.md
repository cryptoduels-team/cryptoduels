# `turbo boundaries` — Lint de dependencias entre paquetes

> Verificado: 2026-05-22. Feature experimental. Docs: https://turbo.build/repo/docs/reference/boundaries

`turbo boundaries` valida que los paquetes del monorepo solo importen lo que declaran como dependencia, y permite crear reglas por tags para imponer separación de dominios.

---

## Qué detecta

1. **Cross-boundary file imports** — un paquete accede a archivos fuera de su directorio sin declararlos como dependencia.
2. **Undeclared package imports** — un paquete importa otro que no aparece en su `package.json`.

Ambas violaciones son errores silenciosos hoy: el compilador/bundler los resuelve igual gracias a `node_modules` del monorepo, pero rompen el aislamiento y dificultan el pruning.

---

## Por qué es relevante para CryptoDuels

CryptoDuels tiene reglas en CLAUDE.md que `turbo boundaries` puede **hacer cumplir automáticamente**:

| Regla CLAUDE.md | Boundaries enforces |
|-----------------|---------------------|
| `packages/shared` solo tipos/constantes/validación — sin lógica de negocio | Tag `shared-only` → `denyDependencyFrom` paquetes con lógica runtime |
| Screaming architecture: sin imports cruzados entre dominios | Tags por dominio + reglas `allowDependencyOn` |
| NEVER barrel imports (ya es compile-time check, pero Boundaries añade capa extra) | Detecta imports a index.ts raíz si se configura |

---

## Configuración básica

### Activar en turbo.json root

```json
{
  "$schema": "https://turbo.build/schema.json",
  "boundaries": {
    "implicitDependencies": "error"
  }
}
```

`implicitDependencies: "error"` → cualquier import a un paquete del workspace no declarado en `package.json` es error (no solo warning).

### Añadir tags a paquetes (en `turbo.json` del paquete — NO en root)

```jsonc
// packages/shared/turbo.json
{
  "extends": ["//"],
  "tags": ["shared"]
}

// contracts/turbo.json
{
  "extends": ["//"],
  "tags": ["contracts"]
}

// apps/web/turbo.json
{
  "extends": ["//"],
  "tags": ["frontend"]
}

// apps/worker/turbo.json
{
  "extends": ["//"],
  "tags": ["backend"]
}
```

### Reglas por tag en turbo.json root

```json
{
  "boundaries": {
    "implicitDependencies": "error",
    "rules": [
      {
        "sourceTag": "frontend",
        "allowDependencyOn": ["shared"]
      },
      {
        "sourceTag": "backend",
        "allowDependencyOn": ["shared", "contracts"]
      },
      {
        "sourceTag": "shared",
        "allowDependencyOn": []
      }
    ]
  }
}
```

Con estas reglas:
- `apps/web` (frontend) solo puede depender de `packages/shared`.
- `apps/worker` (backend) puede depender de `shared` y de `contracts` (para ABIs/typechain).
- `packages/shared` no puede depender de nadie — regla enforced.

---

## Ejecutar

```bash
# Check manual
turbo boundaries

# En CI (junto a lint)
turbo run lint boundaries --affected
```

Boundaries NO es una tarea de Turborepo (no va en `tasks` de `turbo.json`) — es un comando independiente como `turbo query`.

---

## Estado experimental — qué esperar

- La configuración puede cambiar antes de estabilizarse (sin semver en la API de config).
- Adopción incremental posible: empieza con `implicitDependencies: "warn"`, después `"error"`.
- RFC activo en github.com/vercel/turborepo — feedback del equipo puede cambiar la sintaxis.

**Para CryptoDuels**: implementar cuando se active CI. Mientras tanto, documentar las reglas deseadas (ver tabla arriba) para tener la configuración lista.

---

## Anti-patterns

| Anti-pattern | Problema | Fix |
|---|---|---|
| `tags` en root `turbo.json` | Solo válido en package configs | Moverlo al `turbo.json` del paquete |
| Boundaries sin `extends: ["//"]` en package configs | El paquete no hereda el root → tags sin contexto | Siempre `extends: ["//"]` |
| Reglas excesivamente restrictivas desde el principio | Muchos warnings → el equipo los ignora | Adopción incremental: warn → error |
