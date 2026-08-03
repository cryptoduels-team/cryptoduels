# Fix: Migrar pnpm.overrides deprecated a ubicación correcta

## Contexto

pnpm 11 ya no lee el campo `pnpm.overrides` de `package.json`. El proyecto mostraba este warning en cada `pnpm install`:

```
[WARN] The "pnpm" field in package.json is no longer read by pnpm.
The following keys were ignored: "pnpm.overrides".
See https://pnpm.io/settings for the new home of each setting.
```

Los overrides ya habían sido migrados a `pnpm-workspace.yaml` (líneas 22-47), pero el bloque legacy en `package.json` no se eliminó.

## Cómo se abordó

1. Investigación via Context7 → pnpm docs confirman: `overrides` va en la raíz del workspace, no bajo `pnpm`
2. Verificación: `pnpm-workspace.yaml` ya tiene `@babel/core: ">=7.29.1"` (superset de `~7.29.0`)
3. Fix: eliminar el bloque `pnpm` completo de `package.json` (5 líneas)
4. Validación: `pnpm install --frozen-lockfile` sin warning

## Qué soluciona

- Warning eliminado de la consola
- `package.json` consistente con `pnpm-workspace.yaml` (fuente única de overrides)
- Eliminación de redundancia que causaba confusión

## Cómo se verificó

- `pnpm install --frozen-lockfile` → sin warning, 2.4s
- `grep "pnpm"\s*:\s*\{` en workspace → solo `.deepsec/` (workspace separado, pnpm 9)
- JSON válido, sin trailing commas

## Fuentes

- Context7: pnpm docs (`/websites/pnpm_io`) — "Use the overrides field at the project root"
- pnpm-workspace.yaml líneas 17-21: comentario documenta la migración previa
