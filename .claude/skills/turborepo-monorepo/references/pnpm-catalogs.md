# pnpm Catalogs — Versiones centralizadas en el monorepo

> Verificado: 2026-05-22. Disponible desde pnpm 9.5. CryptoDuels usa pnpm@9.15.0. Docs: https://pnpm.io/catalogs

Los **catalogs** permiten definir versiones de dependencias una sola vez en `pnpm-workspace.yaml` y referenciarlas desde cualquier `package.json` con el protocolo `catalog:`. Resultado: un solo lugar para actualizar versiones compartidas, sin conflictos de merge en múltiples `package.json`.

---

## Estado en CryptoDuels

CryptoDuels **NO usa `catalog:` todavía** (verificado en `pnpm-workspace.yaml` — solo tiene `packages:`). Esta guía documenta cómo adoptarlo.

---

## Cómo funciona

### 1. Definir el catálogo en `pnpm-workspace.yaml`

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "contracts"

# Catálogo por defecto
catalog:
  react: ^19.0.0
  react-dom: ^19.0.0
  viem: ^2.x
  wagmi: ^2.x
  typescript: ~6.0.3

# Catálogos con nombre (para variantes)
catalogs:
  testing:
    vitest: ^4.1.0
    "@vitest/coverage-v8": ^4.1.0
```

### 2. Referenciar desde `package.json`

```jsonc
// apps/web/package.json
{
  "dependencies": {
    "react": "catalog:",          // usa el catálogo por defecto
    "react-dom": "catalog:",
    "viem": "catalog:"
  },
  "devDependencies": {
    "vitest": "catalog:testing",  // usa el catálogo nombrado
    "typescript": "catalog:"
  }
}
```

### 3. `pnpm publish` / `pnpm pack`

El protocolo `catalog:` se reemplaza por la versión real al publicar — igual que `workspace:*`. No hay acción manual requerida.

---

## Cuándo adoptar en CryptoDuels

Prioridad alta: dependencias **compartidas entre 2+ paquetes** donde las versiones deben estar sincronizadas:

| Dependencia | Paquetes que la usan | Riesgo sin catalog |
|-------------|---------------------|-------------------|
| `typescript` | todos (web, worker, shared, contracts) | Versiones divergentes → errores de tipos cruzados |
| `viem` | worker + web | Tipos de ABI incompatibles |
| `react` / `react-dom` | web | Solo un consumidor hoy, pero escala |
| `vitest` | web + worker | Cobertura inconsistente si difieren |

---

## Actualización de versiones

Con `catalog:`, actualizar react en el repo entero = editar una línea en `pnpm-workspace.yaml`:

```yaml
# Antes
catalog:
  react: ^19.0.0

# Después (solo esta línea cambia)
catalog:
  react: ^19.1.0
```

Sin `catalog:`, había que editar `apps/web/package.json` y todos los paquetes que lo usen.

---

## `catalogMode` (configuración opcional)

```yaml
# pnpm-workspace.yaml
settings:
  catalogMode: prefer   # prefer | strict | manual (default)
```

| Modo | Comportamiento de `pnpm add` |
|------|-------------------------------|
| `manual` (default) | No toca el catálogo — gestión 100% manual |
| `prefer` | Usa versión del catálogo si existe, sino directo |
| `strict` | Solo permite versiones del catálogo; error si no está |

Para CryptoDuels: `manual` es suficiente en equipos pequeños. `prefer` es útil cuando el catálogo crece.

---

## Migración desde versiones directas

```bash
# Codemod oficial de pnpm (migra package.json → catalog: automáticamente)
pnpm dlx @pnpm/catalog-migrate
```

El codemod detecta versiones repetidas entre paquetes y las mueve al catálogo por defecto.

---

## Lockfile

Los catálogos se persisten en la sección `catalogs` de `pnpm-lock.yaml` v9+. Siempre commitear el lockfile — las versiones resueltas del catálogo viven ahí.

---

## Anti-patterns

| Anti-pattern | Problema | Fix |
|---|---|---|
| `catalog:` en devDep global pero versión directa en un paquete | Puede instalar versiones distintas | Usar `catalog:` consistentemente |
| No commitear `pnpm-lock.yaml` tras cambiar el catálogo | Resolución no determinista | Siempre commitear lockfile |
| Catálogo demasiado grande (se mete cualquier cosa) | Difícil distinguir qué está compartido de verdad | Solo centralizar dependencias realmente compartidas entre 2+ paquetes |
