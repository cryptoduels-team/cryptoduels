# Convenciones de Desarrollo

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

- `tailwind-animations` para animaciones CSS simples (entradas, scroll, fade, slide).
- Framer Motion para animaciones complejas (game results, coin flip, matchmaking transitions).
- No mezclar: si una animación se resuelve con una clase CSS, no usar Framer Motion.
