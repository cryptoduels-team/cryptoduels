# `<Toaster>` props (sileo 0.1.6)

Tipos publicados en `dist/index.d.mts`: solo `children`, `position`, `offset`, `options` y `theme`.
Fuente: [sileo aaryan.design/docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster)

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `position` | `SileoPosition` | `"top-right"` | Default toast position |
| `offset` | `number \| string \| { top?, right?, bottom?, left? }` | — | Distance from viewport edges |
| `options` | `Partial<SileoOptions>` | — | Defaults merged into every toast |
| `children` | `ReactNode` | — | App content to render alongside toasts |
| `theme` | `"light" \| "dark" \| "system"` | `"system"` | Sets text color contrast relative to fill. `"light"` produces light text, `"dark"` produces dark text. CryptoDuels uses `theme="light"` because toasts use dark fill (dark backgrounds with light text). |

> `roundness` **no es prop de `<Toaster>`**. Los tipos publicados en `dist/index.d.mts` declaran
> solo `children`, `position`, `offset`, `options` y `theme`; `roundness` va dentro de `options`
> (o por toast). Igual pasa con `aria-live`: el `<section data-sileo-viewport>` lo fija a `polite`
> en el código de la librería — no hay prop para cambiarlo (ver §7 de `SKILL.md`).
