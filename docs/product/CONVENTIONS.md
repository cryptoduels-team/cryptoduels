# Convenciones de Desarrollo

> Currency: verified against codebase 2026-08-31.

Archivo vivo. Cuando se introduce una nueva restricción ("nunca X", "siempre Y"), documentarla aquí.

## Imports

- Importación explícita de iconos y componentes. NEVER barrel imports (`import { X } from './index'`). Importar desde el archivo fuente directo — barrels matan tree-shaking.

## Rendimiento

- No adivinar rendimiento, tamaño de bundle o tiempos de carga: medir primero.
- Si algo parece lento, añadir instrumentación antes de optimizar.
- Validar en pequeño antes de escalar cambios a todo el proyecto.

## Accesibilidad

- HTML semántico obligatorio (`<nav>`, `<main>`, `<section>`, `<button>`, no `<div onClick>`).
- Roles ARIA cuando el HTML semántico no es suficiente.
- Focus management en modales, drawers y flujos multi-paso.
- Contraste mínimo WCAG AA (4.5:1 texto normal, 3:1 texto grande).

## UI & Estilos

### Design Tokens (obligatorio)
- Todo color, shadow, radio y font DEBE salir de un token CSS variable (`globals.css`).
- PROHIBIDO: hex literals en `className` o `style` — `bg-[#131316]`, `text-[#71717a]`, `border-[#27272a]`.
- SIEMPRE: usar clases de token — `bg-background-subtle`, `text-text-muted`, `border-border`.
- Shadows con `var(--shadow-inner)`, no `rgba(...)` inline.
- Excepción: accent colors con opacity modifier (`bg-accent/20`) — los accents no cambian entre temas.
- Si necesitas un color que no tiene token, PRIMERO créalo en `globals.css` (`:root` + `.light`), luego úsalo.
- Los tokens están mapeados a Tailwind via `@theme inline` en `globals.css`. No necesitas `style={}` para usarlos.
- Esto permite theme switching (dark/light) y futuros cambios de paleta sin tocar componentes.

### Tipografía
- **Títulos/Display**: Outfit (ya definido en STACK.md). Fallback: Geist.
- **Cuerpo**: Geist Sans. Fallback: system sans-serif.
- **Monospace** (datos, stats, addresses): Geist Mono o JetBrains Mono.
- **PROHIBIDO**: Inter, Roboto, Arial, Open Sans, Helvetica — demasiado genéricos.
- Tracking negativo (`tracking-tighter`) en headlines grandes. `leading-none` o `leading-tight`.
- Body text max `max-w-[65ch]` con `leading-relaxed`.

### Iconos
- **Librería**: `@phosphor-icons/react` (Light weight por defecto).
- Standardize `strokeWidth` globalmente (usar 1.5 consistentemente).
- PROHIBIDO: Lucide, FontAwesome, Material Icons — "AI default" look.

### Colores
- Max 1 color accent. Saturación < 80%.
- PROHIBIDO: gradientes "AI purple/blue", neon glows, `#000000` puro.
- Usar off-black (`zinc-950`, `#0a0a0a`) y neutrals (Zinc/Slate).
- Shadows tintados al hue del background, nunca `rgba(0,0,0,0.3)`.

### Layout
- PROHIBIDO: `h-screen` para secciones full-height. SIEMPRE `min-h-[100dvh]` (fix iOS Safari).
- PROHIBIDO: flexbox percentage math (`w-[calc(33%-1rem)]`). Usar CSS Grid.
- Container: `max-w-[1400px] mx-auto` o `max-w-7xl`.
- Cards solo cuando la elevación comunica jerarquía — no "card para todo".

### Componentes shadcn/ui
- NUNCA usar en estado default genérico. Customizar radii, colors, shadows al proyecto.
- Preferir composición de primitivos Radix sobre componentes pre-hechos cuando sea más limpio.
- **Toasts**: usamos **Sileo** (`sileo` npm), NO sonner. Ver skill `sileo-toast-notifications`. No instalar `sonner` aunque shadcn lo recomiende.

### Imágenes y Placeholders
- PROHIBIDO: Unsplash links (se rompen). Usar `https://picsum.photos/seed/{name}/W/H`.
- PROHIBIDO: emojis en UI, código, alt text. Usar iconos Phosphor o SVG.

### Contenido y Copy
- PROHIBIDO: "John Doe", "Jane Smith", "Acme Corp" — nombres genéricos de IA.
- PROHIBIDO: "Elevate", "Seamless", "Unleash", "Next-Gen" — copywriting cliché de IA.
- Datos falsos deben ser orgánicos: `47.2%`, no `99.99%`. `+1 (312) 847-1928`, no `1234567`.
- Sentence case en headers (no Title Case En Cada Palabra).

## Pull Requests

- PRs pequeños y enfocados. Un PR = un cambio lógico.
- Antes de crear PR: lint + tests deben pasar.
- Título: `type(scope): descripción` (Conventional Commits).
- Descripción: qué cambió, por qué, cómo se verificó.

## Auto-documentación

- Si se introduce una restricción nueva ("nunca X", "siempre Y"), agregarla a este archivo.
- Si se descubre un gotcha o edge case, documentar en la sección correspondiente o crear una nueva.
- Las convenciones no se pierden en el chat — se persisten aquí.

## TypeScript

- `any` prohibido. Usar tipos específicos o `unknown` con type guards.
- Preferir inferencia de tipos cuando es clara. Anotar explícitamente cuando no lo es.
- `unknown` es aceptable para datos externos (API responses, catch clauses) con narrowing.

## Animaciones

- `tw-animate-css` (importado en `globals.css`) para animaciones CSS simples (entradas, scroll, fade, slide).
- Motion (`motion` npm, antes Framer Motion; imports desde `motion/react`) para animaciones complejas (game results, coin flip, matchmaking transitions).
- No mezclar: si una animación se resuelve con una clase CSS, no usar Motion.
