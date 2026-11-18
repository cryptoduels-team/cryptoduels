# Configurator mode (Serwist) — material de referencia

> Extraído de SKILL.md §4.2. La regla de política (modo clásico = webpack-only, sin SW en
> producción hoy) vive en SKILL.md §4.1; aquí los comandos y la configuración completos.

Configurator mode es la integración recomendada desde Serwist 9.4: saca el build del ciclo de webpack, corre **después** de que Next haya prerenderizado (precache exacto de rutas SSG) y es agnóstico de bundler — *"it works with Turbopack as well, eliminating the need for a separate implementation like `@serwist/turbopack`"*. Fuente: https://serwist.pages.dev/docs/next/config

`@serwist/turbopack` existe (9.5.12) pero no hace falta en configurator mode; no añadirlo.

## Instalación

```bash
# set exacto de la guía; @serwist/cli sigue siendo peer dependency en 9.5.15
pnpm add -D @serwist/next @serwist/cli serwist esbuild concurrently
```

## serwist.config.js

Corre DESPUÉS del prerender, agnóstico de bundler. En este repo `swSrc` es `src/sw.ts` (no `app/sw.ts`) y el fallback es `/~offline`:

```js
// serwist.config.js
import { spawnSync } from "node:child_process";
import { serwist } from "@serwist/next/config";

// Optional revision helps version cached pages.
const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout ?? crypto.randomUUID();

export default serwist({
  swSrc: "src/sw.ts",
  swDest: "public/sw.js",
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  // Desactiva el precache automático de rutas prerenderizadas si molesta:
  // precachePrerendered: false,
});
```

## next.config.mjs

```js
// next.config.mjs — sin wrapper de Serwist
const nextConfig = { turbopack: {}, reactCompiler: true }
export default nextConfig
```

## Scripts y prereqs

**Scripts** (los de la guía, sin `npx`): `"dev": "concurrently -p none 'serwist build --watch' 'next dev'"`, `"build": "next build && serwist build"`.

**Prereqs**: `concurrently`, `esbuild`, `@serwist/cli`.

**Gitignore**: `public/sw*` (el SW es artefacto de build, no se commitea).

## Tipos

La guía pide `"types": ["@serwist/next/typings"]` y `"lib": [..., "webworker"]` en tsconfig. El repo prefiere no ensuciar el tsconfig global: `src/sw.ts` hace `self as unknown as WorkerGlobalScope & typeof globalThis`. Las dos opciones valen; no mezcles media guía de cada una.

## Fuente

- https://serwist.pages.dev/docs/next/config
