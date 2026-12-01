> Verified: 2026-11 (versions as recorded when the skill was last updated)

# Novedades v4

### v4.1 (2025)

text-shadow, mask, colored drop-shadow. Bug: v4.1.18 `RangeError` con Turbopack ([#88443](https://github.com/vercel/next.js/discussions/88443)) — fix: 4.2.1+.

#### v4.1.x Deprecaciones (CRITICO)

- **`break-words`** → **`wrap-break-word`** (deprecated `break-words` en v4.1.15, [v4.1.15 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.15))
- **`sr-only`**: deprecated `clip` → **`clip-path`** (v4.1.13, [v4.1.13 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.13))
- **`@tailwindcss/vite`**: discard `default` export → usar **`module`** export (v4.1.14, [v4.1.14 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.14))

#### v4.3.x Mejoras

- **CSS nesting** soportado sin Lightning CSS (v4.3.3, [CSS nesting PR](https://github.com/tailwindlabs/tailwindcss/pull/20124))
- **Hex canonicalization** case-insensitive `bg-[#fff]` → `bg-white` (v4.3.3, [PR #20298](https://github.com/tailwindlabs/tailwindcss/pull/20298))
- **`@utility` con parámetros `--value()` / `--modifier()`** (v4.3, **breaking**): toda `@utility` funcional (que acepte valores custom como `tw-rotate-[45deg]`) debe declarar `--value(…)` y/o `--modifier(…)` en el cuerpo. Sin esto, el parser de Oxide rechaza el `@utility` ([PR #20005](https://github.com/tailwindlabs/tailwindcss/pull/20005)). Ejemplo:
  ```css
  /* v4.2 — OK, sin aceptar valores custom */
  @utility tw-rotate {
    --tw-rotate: 45deg;
    transform: rotate(var(--tw-rotate));
  }
  /* v4.3+ — REQUIRED si acepta valores custom */
  @utility tw-rotate {
    --value(--val, <length>);
    --tw-rotate: var(--val);
    transform: rotate(var(--tw-rotate));
  }
  ```
  CryptoDuels: rara vez se necesita `@utility` custom con parámetros (los tokens semanticos + `@theme` cubren el 99% de casos).

### v4.2 → v4.2.4 (Feb–Apr 2026)

- `@tailwindcss/webpack` — **v4.2**, 2.17x más rápido que `@tailwindcss/postcss` (932ms → 429ms en los docs de tailwindcss.com con Next.js + Turbopack) ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- Nuevas paletas: `mauve`, `olive`, `mist`, `taupe` — el blog v4.3 las anuncia pero confirma que entraron en v4.2 ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- Logical properties: `pbs-*`/`pbe-*`, `mbs-*`/`mbe-*`, sizing `block-*`/`inline-*` (+ `min-`/`max-`), inset `inset-s-*`/`inset-e-*`/`inset-bs-*`/`inset-be-*` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- `font-features-*`, `aspect-*` múltiples
- **Deprecadas en v4.2**: `start-*`/`end-*` → `inset-s-*`/`inset-e-*` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- v4.2.4: Vite alias fix ([#19947](https://github.com/tailwindlabs/tailwindcss/pull/19947))
- **Bug v4.2.x**: recursion depth error con Turbopack ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)) — mitigado en 4.3.x

> CryptoDuels: 4.3.1 en PR #395 (May 15 2026).

### v4.3 (May 8 2026)

- **`scrollbar-*`**: `scrollbar-thin`, `scrollbar-none`, `scrollbar-auto`, `scrollbar-thumb-*`, `scrollbar-track-*` — estiliza la scrollbar nativa ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@container-size`** (+ `@container-size/{name}`): crea un *size container* en vez de inline-size, necesario para que `cqb`/`cqh` tengan block-size ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`zoom-*`**: expone la propiedad CSS `zoom` (entra en el layout; no equivale a `transform: scale()`) ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`tab-*`**: controla `tab-size` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@variant` apilado**: `@variant hover:focus { ... }` compila a ambas variantes separadas, no anidadas ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`--default()` dentro de `--value()`/`--modifier()`**: `@utility tab-* { tab-size: --value(integer, --default(4)); }` — la utilidad funciona con y sin valor ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **Variant `in-[...]` e `in-data-*`**: selecciona por contexto del ancestro ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@tailwindcss/turbopack`**: loader oficial para Turbopack/Next.js, publicado en npm desde 4.3.3 (2026-07-31), latest 4.3.5 ([npm](https://registry.npmjs.org/@tailwindcss%2Fturbopack)); alternativa: `@tailwindcss/vite` (solo `module` export desde v4.1.14)
- **Paletas nuevas**: `mauve`, `olive`, `mist`, `taupe` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@tailwindcss/webpack`** 2x+ más rápido (`#19726` mitigado)

### v4.3.1 (June 12 2026)

- **`--silent`** `@tailwindcss/cli`: output silent (sin logs stdout/stderr) ([#20293](https://github.com/tailwindlabs/tailwindcss/pull/20293))
- **Espaciado simplificado**: `m-0` → `0`, `m-1` → `var(--spacing)`
- **`@apply` con CSS mixins** (#19427), **`not-*`** container negation (#20059)
- **`drop-shadow-*`** con `calc()` (#20080)
- **`@source`** globs con symlinks, **Rspack** compat

### v4.3.2 (July 2026) ✅

- Bug fixes menores (engine oxide) — sin breaking/no-break changes. Compatible con `@tailwindcss/postcss@^4.3.x`. CryptoDuels puede bump a 4.3.2 sin cambios de codigo.

### v4.3.3 (July 16 2026) ✅

- **`--watch --poll`** `@tailwindcss/cli`: funcional cuando filesystem events son no confiables ([#20297](https://github.com/tailwindlabs/tailwindcss/pull/20297))
- **Canonicalizacion hex**: match case-insensitive `bg-[#fff]` → `bg-white` ([#20298](https://github.com/tailwindlabs/tailwindcss/pull/20298))
- **Firefox `iframe:focus-visible`**: no override de outline nativo ([#20292](https://github.com/tailwindlabs/tailwindcss/pull/20292))
- **`@tailwindcss/postcss` rebuild** cuando preprocessor (Sass) cambia CSS sin cambiar archivo en disco ([#20310](https://github.com/tailwindlabs/tailwindcss/pull/20310))
- **`--spacing(0)`** optimizado a `0px` vs `0` (necesario en `calc()`) ([#20319](https://github.com/tailwindlabs/tailwindcss/pull/20319))
- **CJK fonts en Windows**: fonts explicitos en vez de `system-ui` ([#20318](https://github.com/tailwindlabs/tailwindcss/pull/20318))
- **CSS nesting** soportado sin Lightning CSS ([#20124](https://github.com/tailwindlabs/tailwindcss/pull/20124))
- **`@tailwindcss/vite`**: no full page reload en scanned files processed by Vite ([#20336](https://github.com/tailwindlabs/tailwindcss/pull/20336))
- **achromatic OKLCH**: no hue shift al mezclar en polar color space ([#20314](https://github.com/tailwindlabs/tailwindcss/pull/20314))
- Bugfixes menores: `theme('colors.foo')` resolver, `@parcel/watcher`加载, `@source` nested dirs, `@upgrade` ignore subdirs. Compatible con `@tailwindcss/postcss@^4.3.x`.

### v4.3.4 (Oct 2026) ✅

- **Variant canonicalization fix**: regresion de compilacion de variantes (8s → 17min para projects grandes) [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20663. Compatible con `@tailwindcss/postcss@^4.3.x`.

### v4.3.5 (Nov 7 2026) ✅

- **`color-mix()` crash**: crash cuando se usa un solo color [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20658. Compatible con `@tailwindcss/postcss@^4.3.x`.
- **WASM hang en Node 24**: `@tailwindcss/oxide-wasm32-wasi` se colgaba en Node 24 [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20667. Compatible con `@tailwindcss/postcss@^4.3.x`.
- **Variant canonicalization**: misma regresion de 4.3.4 (ya fix en 4.3.4, este es confirmacion de fix) [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20663. Compatible con `@tailwindcss/postcss@^4.3.x`.

---

### OKLCH Color Space

v4 usa OKLCH (perceptualmente uniforme). Fallbacks sRGB automaticos.

```css
@theme { --color-brand: oklch(0.7 0.15 250); }
```

### Built-in (sin plugin)

Container Queries (`@container`, `@md:`, `@lg:`) y Line Clamp (`line-clamp-3`) son built-in.

### Plugins v4

```css
@import "tailwindcss";
@plugin "@tailwindcss/typography";
@plugin "@tailwindcss/forms";
```

---
