---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
trigger: "cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines"
scope: frontend
auto_invoke:
  - "revisar UI/UX"
  - "auditar accesibilidad"
  - "verificar best practices de diseno"
  - "revisar compliance web guidelines"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  author: vercel
  argument-hint: <file-or-pattern>
---

> Verificado: 2026-03-18

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/component-architecture.md` — load only when reviewing or designing component architecture patterns
> - `references/design-tokens.md` — load only when working with design tokens or theming
> - `references/theming-architecture.md` — load only when designing or auditing the theming system
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Web Interface Guidelines

Review files for compliance with Web Interface Guidelines. Las 10 reglas core estan inlineadas abajo; para el set completo, hacer WebFetch del source URL.

## 10 Reglas Core

### 1. Anchors vs Buttons
- `<a>` navega a otra pagina/URL. `<button>` ejecuta una accion.
- Nunca usar `<div onClick>` como sustituto de ninguno de los dos.

### 2. Feedback inmediato
- Toda interaccion (click, submit, toggle) debe producir feedback visible en <100ms.
- Si la operacion tarda, mostrar spinner/skeleton inmediatamente, no despues.

### 3. Transiciones para cambios de estado
- Usar CSS transitions de 150-300ms para cambios de layout, visibilidad y color.
- Evitar transiciones >500ms (se sienten lentas) y <100ms (imperceptibles).

### 4. Respetar prefers-reduced-motion
- Envolver animaciones en `@media (prefers-reduced-motion: no-preference)`.
- Transiciones de opacidad y color son aceptables incluso con motion reducido.

### 5. Hover no es descubrimiento
- No esconder funcionalidad detras de hover — los usuarios moviles no tienen hover.
- Tooltips y menus contextuales deben tener alternativa accesible (focus, long-press).

### 6. Focus visible en todo elemento interactivo
- Usar `focus-visible` (no `focus`) para el outline de enfoque.
- Nunca `outline: none` sin reemplazo visible. Contraste minimo 3:1 para el indicador.

### 7. Truncar texto con ellipsis
- Texto largo → `text-overflow: ellipsis` + `overflow: hidden` + `white-space: nowrap`.
- Para multi-linea: `-webkit-line-clamp`. Nunca cortar texto a medio caracter.

### 8. Scroll containers con indicadores
- Si el contenido se desborda, mostrar sombra/gradiente o scrollbar visible.
- El usuario debe saber que hay mas contenido sin necesidad de intentar scroll.

### 9. Touch targets minimo 44x44px
- Botones, links e inputs: minimo 44x44px de area tactil (WCAG 2.5.8).
- Se puede lograr con padding aunque el elemento visual sea mas pequeno.

### 10. Contraste minimo 4.5:1 para texto
- Texto normal (<24px): ratio 4.5:1 minimo (WCAG AA).
- Texto grande (>=24px o >=19px bold): ratio 3:1 minimo.
- Elementos interactivos y graficos: ratio 3:1 minimo.

## Guidelines Source (set completo)

Para el set completo de reglas con mas detalle, fetch antes de cada review:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

Use WebFetch to retrieve the latest rules. The fetched content contains all the rules and output format instructions.

## How It Works

1. Aplicar las 10 reglas core de arriba como checklist rapido
2. Opcionalmente, fetch del source URL para reglas adicionales
3. Read the specified files (or prompt user for files/pattern)
4. Check against all rules
5. Output findings in the terse `file:line` format

## Usage

When a user provides a file or pattern argument:
1. Read the specified files
2. Apply the 10 core rules above + fetched guidelines if available
3. Output findings using terse `file:line` format

If no files specified, ask the user which files to review.

## CryptoDuels Convention Checklist

Adicionalmente a las 10 reglas core, verificar en cada review:

| Convencion | Correcto | Incorrecto |
|------------|----------|------------|
| Icons | `@phosphor-icons/react` (Light) | `lucide-react`, FontAwesome, Material |
| Toasts | `sileo` / Sileo | `sonner`, `react-toastify`, `react-hot-toast` |
| Layout height | `min-h-[100dvh]` | `h-screen` (iOS Safari bug) |
| Fonts | `font-outfit` (headings), `font-geist-sans` (body), `font-geist-mono` (code) | Otros fonts sin justificacion |
| Imports | Importar desde archivo fuente directo | Barrel imports (`from '@/components'`) |
| USDC | `BigInt`, `formatUnits`/`parseUnits` de viem, 6 decimales | `parseFloat`, `toFixed`, `Number()` |
| Lenguaje P2P | "duel/challenge/entry fee/prize pool" | "bet/gamble/wager/casino" |

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `tailwind-v4-shadcn` | Design tokens, variantes CVA, componentes shadcn | Implementar los fixes del review |
| `framer-motion-game-animations` | Animaciones — verificar `prefers-reduced-motion` | Review de componentes animados |
| `sileo-toast-notifications` | Toast correcto para CryptoDuels | Reemplazar Sonner/otros toasts |
| `landing-page-patterns` | Patrones visuales especificos de la landing | Review de marketing pages |
| `frontend-web3` | Componentes Web3: wallet, USDC, aprobaciones | Review de componentes de wallet/duel |
