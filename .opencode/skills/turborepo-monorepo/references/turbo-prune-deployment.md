# `turbo prune` — Deployment Pruning

> Verificado: 2026-08-11. Turborepo `^2.10.9`.

`turbo prune` genera un sub-monorepo con solo los paquetes necesarios para construir un target dado, incluyendo un `pnpm-lock.yaml` filtrado. Útil para crear imágenes Docker optimizadas o deploys aislados sin arrastrar todo el monorepo.

---

## Cuándo usarlo en CryptoDuels

CryptoDuels deploya en split: Vercel (apps/web) y Railway (apps/worker). En ambos casos Turborepo ya maneja el scope via `--filter`, por lo que `turbo prune` **no es obligatorio** en el flujo actual.

Sin embargo, es relevante si en el futuro:
- Se quiere un Docker image para `apps/worker` sin el código de `apps/web` ni `contracts/`.
- Se quiere self-host el worker en un VPS en lugar de Railway (Railpack gestiona esto hoy).
- Se añade un microservicio adicional que solo necesita `packages/shared` + sus deps.

---

## Sintaxis (2.9+)

```bash
# Turborepo 2.9+: argumento posicional (--scope DEPRECATED)
turbo prune worker

# Con flag Docker (recomendado para CI/Docker)
turbo prune worker --docker

# Output directory (default: out/)
turbo prune worker --docker --out-dir=pruned
```

> **`--scope` deprecado en 2.9**: Antes era `turbo prune --scope=worker`. Ahora el paquete es un argumento posicional. El codemod `npx @turbo/codemod migrate` actualiza automáticamente.

---

## Output con `--docker`

```
out/
├── json/                     # Solo package.json files (para capa de instalación)
│   ├── package.json
│   ├── pnpm-workspace.yaml
│   ├── pnpm-lock.yaml        # Lockfile filtrado con solo las deps necesarias
│   ├── apps/worker/package.json
│   └── packages/shared/package.json
└── full/                     # Código fuente completo de los paquetes necesarios
    ├── apps/worker/
    └── packages/shared/
```

El split `json/` + `full/` permite aprovechar Docker layer caching: instalar deps en una capa (que rara vez cambia) y copiar fuentes en otra (que cambia en cada commit).

---

## `pruneIncludesGlobalFiles` (Future Flag — 2.9)

Antes, `globalDependencies` como `tsconfig.json` o `.env.build` no se copiaban al output pruned. Con este future flag activado, sí se copian:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "futureFlags": {
    "pruneIncludesGlobalFiles": true
  },
  "globalDependencies": ["tsconfig.json"]
}
```

**Para CryptoDuels**: si el `tsconfig.json` root es necesario durante el build del worker en Docker, activar este flag. En el flujo actual (Railway Railpack sin Docker explícito), no aplica.

---

## Dockerfile multi-stage para apps/worker (referencia)

```dockerfile
FROM node:22-alpine AS pruner
WORKDIR /app
RUN corepack enable
COPY . .
RUN npx turbo prune worker --docker

FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable
# Copiar solo los manifests (capa de deps — cambia poco)
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/full/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && npm install -g turbo
# Copiar node_modules + sources
COPY --from=deps /app/ .
COPY --from=pruner /app/out/full/ .
RUN turbo run build --filter=worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/worker/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3001
CMD ["node", "dist/index.js"]
```

**Por qué este patrón es eficiente**:
1. Capa `deps`: solo cambia si `pnpm-lock.yaml` cambia (poco frecuente).
2. Capa `builder`: se invalida con cambios de código, pero las deps ya están cacheadas.
3. Imagen final: solo el `dist/` compilado + `node_modules` de producción.

---

## `turbo prune` vs `pnpm deploy`

| | `turbo prune` | `pnpm deploy` |
|---|---|---|
| Output | Sub-monorepo completo (json+full) | Directorio auto-contenido con `node_modules` |
| Lockfile | Filtrado automáticamente | Autogestionado por pnpm |
| Uso típico | Docker multi-stage, CI isolation | Deploys simples a VPS o serverless |
| Deps internas | Incluidas como workspaces | Hard-linked en `node_modules` |
| Turborepo cache | Compatible | No aplica |

**Para CryptoDuels worker en Railway**: hoy Railway usa Railpack con `buildCommand = "pnpm install && pnpm --filter worker build"` (`railway.json` en la raíz del repo) — no se necesita `turbo prune`. Si en el futuro se migra a Docker custom, usar `turbo prune worker --docker`.

---

## Anti-patterns

| Anti-pattern | Problema | Fix |
|---|---|---|
| `turbo prune --scope=worker` | `--scope` deprecado en 2.9 | `turbo prune worker` |
| Prune sin `--docker` en Dockerfile | Un único directorio, no aprovecha layer caching | Añadir `--docker` |
| Copiar `full/` antes de instalar deps | Invalida la capa de deps en cada commit | Copiar `json/` primero, instalar, luego copiar `full/` |
| No usar `pruneIncludesGlobalFiles` con tsconfig en `globalDependencies` | tsconfig root no se copia al output | Activar el future flag si el build lo necesita |
