# Utilities v4.2 / v4.3 — qué compila HOY

> Movido desde `SKILL.md` (split por límite de tamaño del gate `check-staged-token-size`). Contenido íntegro.
> Verified: 2026-11-18. Fuente: [blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3).

Proyecto pinneado en `tailwindcss@4.2.4`: solo la columna izquierda genera CSS. Una utilidad 4.3 no rompe
el build, **simplemente no se emite la clase** (fallo silencioso, no error).

| Disponible en 4.2.4 | Requiere 4.3.x |
|---|---|
| `mauve`/`olive`/`mist`/`taupe` (paletas neutras) | `scrollbar-auto`/`scrollbar-thin`/`scrollbar-none`, `scrollbar-thumb-*`, `scrollbar-track-*` |
| Lógicas: `pbs-*`/`pbe-*`, `mbs-*`/`mbe-*`, `block-*`/`inline-*` (+ variantes `min-`/`max-`), `inset-s-*`/`inset-e-*`/`inset-bs-*`/`inset-be-*` | `@container-size` y `@container-size/{name}` (contenedor por block-size, habilita `cqb`/`cqh`) |
| `font-features-*` (`font-features-["tnum"]`) | `zoom-*` (propiedad CSS `zoom`, no `transform: scale()`) |
| `@tailwindcss/webpack` | `tab-*`, `--default(…)` dentro de `--value(…)`/`--modifier(…)`, `@variant` apilado y compound |

- **`start-*`/`end-*` deprecadas desde v4.2** → `inset-s-*`/`inset-e-*` (alinean con `inset-bs-*`/`inset-be-*`).
- No migrar animaciones de juego a `zoom-*`: `zoom` entra en el layout (reflow), `transform` no. Framer Motion sigue sobre `transform`.
- `scrollbar-*` en un proyecto 4.2.4 no hace nada: hasta el bump a 4.3.x, usar `::-webkit-scrollbar` en `@layer base` o `scrollbar-width` por style prop.
- `@tailwindcss/webpack` es de la v4.2 (2.17x más rápido que `@tailwindcss/postcss`: 932ms → 429ms), no de la 4.3.
- `@tailwindcss/turbopack` existe en npm desde **4.3.3** (latest 4.3.5) [verified] https://registry.npmjs.org/@tailwindcss%2Fturbopack
