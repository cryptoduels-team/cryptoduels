# Turbopack CSS Tree-Shaking: Matriz Completa de Supervivencia (Dev Only)

> **Evidencia:** matriz medida localmente en CryptoDuels (Next.js 16 + Turbopack dev + `@tailwindcss/postcss`
> sobre `tailwindcss@4.2.4`). **No hay doc upstream que respalde estas filas** — tratalas como observacion
> empírica, no como garantia. Re-medir tras cada bump de `tailwindcss` o de Next.js: si una fila deja de
> reproducirse, borrarla en vez de ajustar el relato.

Turbopack (Next.js 16 dev) + `@tailwindcss/postcss` aplica **tree-shaking agresivo** a globals.css. Probado exhaustivamente en 6 sesiones — solo produccion (webpack) NO esta afectado.

## Lo que Turbopack ELIMINA de globals.css

| Mecanismo CSS | Estado | Razon |
|---|---|---|
| `.class-name` en root level | STRIPPED | No esta en dependency graph de Tailwind |
| `@layer base { .class-name }` | STRIPPED | Misma razon — selectores custom eliminados |
| `@utility name { }` | NOT GENERATED | JIT scanner no escanea componentes page-specific |
| CSS Modules (`.module.css`) | Tree-shaken | Eliminados si el componente no los importa activamente |
| `:root` vars NO en `@theme` graph | STRIPPED | **Property-level tree-shaking** dentro de `:root` |
| `@media` con `[data-attr]` selector | STRIPPED | Selectores de atributo = custom CSS, eliminados |
| `@source` / `@source inline(...)` | IGNORADOS | Turbopack no los procesa |

## Lo que SOBREVIVE

| Mecanismo CSS | Estado | Razon |
|---|---|---|
| `:root` vars referenciadas por `@theme` | SURVIVES | Estan en el dependency graph |
| Selectores de elemento (`body`, `*`) | SURVIVES | CSS base no eliminado |
| `.dark` via `@custom-variant` | SURVIVES | Registrado en Tailwind internamente |
| React `style` prop (valores literales) | SURVIVES | No pasa por CSS processing |
| `<style dangerouslySetInnerHTML>` inline | SURVIVES | Renderizado directo en HTML response |

## Property-level tree-shaking (Critico)

Turbopack no solo elimina selectores custom, tambien **elimina propiedades individuales dentro de `:root`** que no estan mapeadas via `@theme`. Ejemplo: `--background` sobrevive porque `@theme { --color-background: hsl(var(--background)); }` la referencia. Pero `--brand-gradient` custom se elimina silenciosamente.

## Solucion enterprise: Design tokens como constante TypeScript + style prop

Patron usado por Material UI, Chakra UI y Radix para tokens page-specific:

```tsx
import type { CSSProperties } from 'react'

const brandStyles = {
  panel: {
    backgroundImage: 'linear-gradient(to bottom right, #0B84F0, #0065CC, #0055CC)',
    padding: '3rem',
    color: '#ffffff',
  },
  frosted: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
  },
} satisfies Record<string, CSSProperties>

// Uso: <div style={brandStyles.panel}>
```

**Regla**: combinar Tailwind utilities (layout, spacing, typography) con `style` prop (colores custom, gradientes, efectos). NO es un workaround — es el patron idomiatico cuando los valores no estan en `@theme`.

## Para CSS responsive que no puede ir en style prop (media queries)

```tsx
const RESPONSIVE_CSS = `@media(min-width:1024px){[data-mobile-only]{display:none}}`

export function MyComponent() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: RESPONSIVE_CSS }} />
      <div data-mobile-only>Solo visible en mobile</div>
    </>
  )
}
```

Inline `<style>` en server components se renderiza directo en el HTML response — NO procesado por `@tailwindcss/postcss`.
